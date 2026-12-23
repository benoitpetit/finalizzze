// Deterministic secret scanning: working tree and git history.
// Zero dependencies. High-confidence patterns only (see secret-patterns.js):
// a heuristic hit must never BLOCK a verdict, so heuristics stay a judgment
// call for the auditing agent.
//
// Builtin scanner scope (documented in
// skills/finalizzze-audit/references/secrets-patterns.md):
// - tree: regular files reachable under the scanned directory, except
//   SKIP_DIRS (node_modules, vendor, .venv, dist, build, target, .git,
//   .finalizzze, .superpowers), gitignored paths, and configured/--exclude
//   paths. Binary files (NUL in the first 8192 bytes) are skipped and
//   counted, not scanned. Files over 10 MiB, symlinks and unreadable
//   entries are NOT scanned and make the coverage partial.
// - history: added lines of every commit from `git log --all -p`. A shallow
//   clone or a truncated output makes the coverage partial.
// - gitleaks, when installed, is delegated to with the supported `dir`
//   (tree) and `git` (history) commands. An unreadable, missing or invalid
//   report is a failed proof, never an empty list; the builtin fallback is
//   qualified with its own coverage and keeps the overall coverage partial.
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PATTERNS } from './secret-patterns.js';
import { parseArgs } from './args.js';
import { loadConfigStrict } from './config.js';
import { globToRegExp } from './glob.js';

// Tool scratch directories and vendored trees are never scanned.
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.venv', 'dist', 'build', 'target', '.git', '.finalizzze', '.superpowers']);
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const BINARY_SNIFF = 8192;
const HISTORY_MAX_BUFFER = 64 * 1024 * 1024;
const GITLEAKS_REPORT_MAX = 64 * 1024 * 1024;
const GITLEAKS_MAX = 200;

function truncate(value) {
  return value.length > 6 ? `${value.slice(0, 6)}…` : value;
}

function toPosix(p) {
  return p.split(sep).join('/');
}

function git(root, args) {
  return spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
}

function isGitRepo(root) {
  const r = git(root, ['rev-parse', '--is-inside-work-tree']);
  return r.status === 0 && r.stdout.trim() === 'true';
}

function isShallowRepo(root) {
  const r = git(root, ['rev-parse', '--is-shallow-repository']);
  return r.status === 0 && r.stdout.trim() === 'true';
}

function* walk(root, rel, state) {
  let entries;
  try {
    entries = readdirSync(join(root, rel), { withFileTypes: true });
  } catch {
    state.partial = true;
    state.reasons.push(`unreadable-dir:${rel || '.'}`);
    return;
  }
  for (const entry of entries) {
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) {
      state.skipped++;
      state.partial = true;
      state.reasons.push(`symlink:${r}`);
      continue;
    }
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(root, r, state);
    } else if (entry.isFile()) {
      yield r;
    }
  }
}

function isEnvFile(rel) {
  return /^\.env(\.|$)/.test(basename(rel));
}

// Ignored paths (untracked or tracked) are handled by the ignore rules, never
// scanned - except .env files, which keep their own tracked/unignored rule.
function ignoredPaths(root) {
  const set = new Set();
  for (const args of [['ls-files', '-z', '-o', '-i', '--exclude-standard'], ['ls-files', '-z', '-c', '-i', '--exclude-standard']]) {
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    for (const p of (r.stdout ?? '').split('\0')) if (p) set.add(p);
  }
  return set;
}

// A tracked .env is always a finding; an ignored one is handled by the ignore
// rules; an untracked, unignored one would be committed. Without git we cannot
// prove it is ignored, so it is reported.
function envFileIsFinding(root, rel, gitRepo) {
  if (!gitRepo) return true;
  if (git(root, ['ls-files', '--error-unmatch', '--', rel]).status === 0) return true;
  if (git(root, ['check-ignore', '-q', '--', rel]).status === 0) return false;
  return true;
}

export function scanTree(root, { exclude = [] } = {}) {
  const excludeRes = exclude.map(globToRegExp);
  const gitRepo = isGitRepo(root);
  const ignored = gitRepo ? ignoredPaths(root) : new Set();
  const findings = [];
  let scanned = 0;
  let skipped = 0;
  let skippedBinary = 0;
  const state = { skipped: 0, reasons: [], partial: false };

  let isDir = false;
  try {
    isDir = statSync(root).isDirectory();
  } catch {
    isDir = false;
  }
  if (!isDir) {
    return { scanned: 0, skipped: 0, skippedBinary: 0, findings: [], coverage: 'failed', coverageReasons: ['not-a-directory'] };
  }

  for (const rel of walk(root, '', state)) {
    if (ignored.has(rel) && !isEnvFile(rel)) continue;
    if (excludeRes.some((re) => re.test(rel))) continue;
    const abs = join(root, rel);
    let size;
    try {
      size = statSync(abs).size;
    } catch {
      skipped++;
      state.partial = true;
      state.reasons.push(`stat-failed:${rel}`);
      continue;
    }
    if (size > MAX_FILE_SIZE) {
      skipped++;
      state.partial = true;
      state.reasons.push(`oversized:${rel}`);
      continue;
    }
    let buf;
    try {
      buf = readFileSync(abs);
    } catch {
      skipped++;
      state.partial = true;
      state.reasons.push(`unreadable:${rel}`);
      continue;
    }
    if (buf.subarray(0, BINARY_SNIFF).includes(0)) {
      skipped++;
      skippedBinary++;
      continue;
    }
    scanned++;

    if (isEnvFile(rel)) {
      if (envFileIsFinding(root, rel, gitRepo)) findings.push({ file: rel, line: 0, pattern: 'env-file', preview: '' });
      continue;
    }

    const lines = buf.toString('utf8').split('\n');
    for (let i = 0; i < lines.length; i++) {
      for (const p of PATTERNS) {
        for (const m of lines[i].matchAll(new RegExp(p.source, 'g'))) {
          findings.push({ file: rel, line: i + 1, pattern: p.name, preview: truncate(m[0]) });
        }
      }
    }
  }
  skipped += state.skipped;
  const failed = state.reasons.includes('unreadable-dir:.');
  const coverage = state.partial ? (failed ? 'failed' : 'partial') : 'complete';
  return { scanned, skipped, skippedBinary, findings, coverage, coverageReasons: state.reasons };
}

function commandAvailable(cmd) {
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
  return !r.error;
}

// gitleaks is the specialized tool when installed. Its report is written in a
// private (0700) temporary directory, size-bounded, and removed in a finally
// block. A missing, unreadable, invalid or incomplete report is a failed proof.
function runGitleaks(root, mode, max) {
  let dir;
  try {
    dir = mkdtempSync(join(tmpdir(), 'finalizzze-gitleaks-'));
  } catch (e) {
    return { error: `cannot create private report directory: ${e.message}` };
  }
  const report = join(dir, 'report.json');
  try {
    const r = spawnSync('gitleaks', [mode, '--no-banner', '-f', 'json', '-r', report, '.'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    if (r.error) return { error: r.error.message };
    if (r.status !== 0 && r.status !== 1) return { error: `exit ${r.status}: ${(r.stderr ?? '').trim().slice(0, 200)}` };
    let size;
    try {
      const st = lstatSync(report);
      if (st.isSymbolicLink() || !st.isFile()) return { error: 'report is not a regular file' };
      size = st.size;
    } catch {
      return { error: `exit ${r.status} without a report` };
    }
    if (size > GITLEAKS_REPORT_MAX) return { error: `report exceeds ${GITLEAKS_REPORT_MAX} bytes` };
    let raw;
    try {
      raw = JSON.parse(readFileSync(report, 'utf8'));
    } catch (e) {
      return { error: `invalid report: ${e.message.slice(0, 160)}` };
    }
    if (!Array.isArray(raw)) return { error: 'report is not a JSON array' };
    for (let i = 0; i < raw.length; i++) {
      const f = raw[i];
      if (!f || typeof f !== 'object' || typeof f.RuleID !== 'string' || typeof f.File !== 'string') {
        return { error: `report entry ${i} is incomplete` };
      }
    }
    if (r.status === 1 && raw.length === 0) return { error: 'exit 1 without findings in the report' };
    const withCommit = mode === 'git';
    const findings = raw.slice(0, max).map((f) => {
      let file = f.File;
      if (isAbsolute(file)) file = relative(root, file);
      file = toPosix(file).replace(/^\.\//, '');
      return {
        ...(withCommit && typeof f.Commit === 'string' ? { commit: f.Commit } : {}),
        file,
        line: f.StartLine ?? null,
        pattern: f.RuleID,
        preview: truncate(String(f.Secret ?? '')),
      };
    });
    return { findings, truncated: raw.length > max };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function scanTreeWithTools(root, { exclude = [] } = {}) {
  const builtin = scanTree(root, { exclude });
  if (!commandAvailable('gitleaks')) return { ...builtin, tool: 'builtin' };
  const tool = runGitleaks(root, 'dir', GITLEAKS_MAX);
  if (tool.error) {
    return {
      ...builtin,
      tool: 'builtin',
      coverage: 'partial',
      coverageReasons: [...builtin.coverageReasons, `gitleaks-dir-failed: ${tool.error}`],
    };
  }
  const excludeRes = exclude.map(globToRegExp);
  const gitRepo = isGitRepo(root);
  const ignored = gitRepo ? ignoredPaths(root) : new Set();
  const accepted = tool.findings.filter((f) => {
    if (!f.file) return false;
    if (f.file.split('/').some((seg) => SKIP_DIRS.has(seg))) return false;
    if (excludeRes.some((re) => re.test(f.file))) return false;
    if (ignored.has(f.file) && !(isEnvFile(f.file) && envFileIsFinding(root, f.file, gitRepo))) return false;
    return true;
  });
  const seen = new Set(builtin.findings.map((f) => `${f.file}:${f.line}`));
  const merged = [...builtin.findings];
  for (const f of accepted) {
    const key = `${f.file}:${f.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push({ file: f.file, line: f.line, pattern: f.pattern, preview: f.preview });
  }
  return { ...builtin, tool: 'builtin+gitleaks', findings: merged };
}

function scanGitLog(root, max, shallow) {
  const r = spawnSync('git', ['-C', root, 'log', '--all', '-p', '--no-color', '--unified=0'], {
    encoding: 'utf8',
    maxBuffer: HISTORY_MAX_BUFFER,
  });
  if (r.error && r.error.code !== 'ENOBUFS') return { error: `git log failed: ${r.error.message}` };
  if (r.status !== 0 && !r.stdout) return { error: `git log failed: ${(r.stderr ?? '').trim()}` };
  let truncated = Boolean(r.error && r.error.code === 'ENOBUFS');
  const reasons = [];
  if (shallow) reasons.push('shallow-history');
  if (truncated) reasons.push('history-output-truncated');

  const findings = [];
  let commit = null;
  let file = null;
  let newLine = 0;
  for (const line of r.stdout.split('\n')) {
    const cm = line.match(/^commit ([0-9a-f]{40})/);
    if (cm) {
      commit = cm[1];
      file = null;
      continue;
    }
    if (line.startsWith('+++ b/')) {
      file = line.slice(6);
      continue;
    }
    if (line.startsWith('--- a/')) {
      if (!file) file = line.slice(6);
      continue;
    }
    const hm = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hm) {
      newLine = Number(hm[1]);
      continue;
    }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    const content = line.slice(1);
    if (!file || !commit) continue;
    for (const p of PATTERNS) {
      for (const m of content.matchAll(new RegExp(p.source, 'g'))) {
        findings.push({ commit, file, line: newLine, pattern: p.name, preview: truncate(m[0]) });
        if (findings.length >= max) {
          truncated = true;
          if (!reasons.includes('findings-truncated')) reasons.push('findings-truncated');
          return { findings, truncated, shallow, coverage: 'partial', incompleteReasons: reasons };
        }
      }
    }
    newLine++;
  }
  return { findings, truncated, shallow, coverage: reasons.length ? 'partial' : 'complete', incompleteReasons: reasons };
}

export function scanHistory(root, { max = 50 } = {}) {
  if (!isGitRepo(root)) return { error: 'not a git repository' };
  const shallow = isShallowRepo(root);
  const finish = (tool, result, note) => {
    const reasons = [...new Set(result.incompleteReasons ?? [])];
    if (result.truncated && !reasons.includes('findings-truncated') && !reasons.includes('history-output-truncated')) reasons.push('history-truncated');
    const coverage = reasons.length ? 'partial' : 'complete';
    return { tool, findings: result.findings, truncated: Boolean(result.truncated), coverage, shallow, incompleteReasons: reasons, ...(note ? { note } : {}) };
  };
  if (commandAvailable('gitleaks')) {
    const tool = runGitleaks(root, 'git', max);
    if (!tool.error) {
      return finish('gitleaks', { findings: tool.findings, truncated: tool.truncated, incompleteReasons: shallow ? ['shallow-history'] : [] });
    }
    const builtin = scanGitLog(root, max, shallow);
    if (builtin.error) return builtin;
    // The builtin fallback is qualified and keeps the coverage partial: a
    // broken installed gitleaks leaves the proof incomplete (fail-closed).
    return finish('builtin', { ...builtin, truncated: builtin.truncated, incompleteReasons: [...(builtin.incompleteReasons ?? []), 'gitleaks-failed'] }, `gitleaks failed (${tool.error}); builtin scan used`);
  }
  const builtin = scanGitLog(root, max, shallow);
  if (builtin.error) return builtin;
  return finish('builtin', builtin);
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json', 'history'], value: ['path'], multi: ['exclude'] });
  } catch (e) {
    io.err(`secret-scan: ${e.message}`);
    return 2;
  }
  const root = parsed.flags.path ?? process.cwd();
  let rootStat;
  try {
    rootStat = statSync(root);
  } catch {
    io.err(`secret-scan: no such path: ${root}`);
    return 2;
  }
  if (!rootStat.isDirectory()) {
    io.err(`secret-scan: --path must be a directory: ${root}`);
    return 2;
  }

  const { config, error: configError } = loadConfigStrict(join(root, 'finalizzze.config.json'));
  if (configError) {
    io.err(`secret-scan: ${configError}`);
    return 2;
  }
  const tree = scanTreeWithTools(root, {
    exclude: [...(parsed.flags.exclude ?? []), ...(config?.ignorePaths ?? [])],
  });
  let history = null;
  if (parsed.flags.history) {
    history = scanHistory(root);
    if (history.error) {
      io.err(`secret-scan: ${history.error}`);
      return 2;
    }
  }

  const coverageReasons = [...(tree.coverageReasons ?? [])];
  let coverage = tree.coverage;
  if (history) {
    for (const r of history.incompleteReasons ?? []) if (!coverageReasons.includes(r)) coverageReasons.push(r);
    if (coverage === 'failed' || history.coverage === 'failed') coverage = 'failed';
    else if (coverage !== 'complete' || history.coverage !== 'complete') coverage = 'partial';
  }
  const total = tree.findings.length + (history?.findings.length ?? 0);
  const ok = total === 0 && coverage === 'complete';
  if (parsed.flags.json) {
    io.json({
      schema: 1,
      ok,
      tool: tree.tool,
      scanned: tree.scanned,
      skipped: tree.skipped,
      skippedBinary: tree.skippedBinary,
      coverage,
      coverageReasons,
      findings: tree.findings,
      history: history
        ? {
            tool: history.tool,
            truncated: Boolean(history.truncated),
            shallow: Boolean(history.shallow),
            coverage: history.coverage,
            incompleteReasons: history.incompleteReasons ?? [],
            findings: history.findings,
            ...(history.note ? { note: history.note } : {}),
          }
        : null,
    });
  } else {
    for (const f of tree.findings) io.out(`${f.file}:${f.line}  ${f.pattern}${f.preview ? `  ${f.preview}` : ''}`);
    if (history) {
      for (const f of history.findings) io.out(`${String(f.commit ?? '').slice(0, 7)} ${f.file}:${f.line}  ${f.pattern}  ${f.preview}`);
    }
    io.out(`${tree.scanned} file(s) scanned, ${tree.skipped} skipped, ${total} finding(s); coverage: ${coverage}${coverageReasons.length ? ` (${coverageReasons.join(', ')})` : ''}`);
  }
  return ok ? 0 : 1;
}
