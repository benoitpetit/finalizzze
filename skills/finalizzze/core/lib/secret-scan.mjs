// Deterministic secret scanning: working tree and git history.
// Zero dependencies. High-confidence patterns only (see secret-patterns.mjs):
// a heuristic hit must never BLOCK a verdict, so heuristics stay a judgment
// call for the auditing agent.
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { PATTERNS } from './secret-patterns.mjs';
import { parseArgs } from './args.mjs';
import { readConfigFile } from './config.mjs';
import { globToRegExp } from './glob.mjs';

// Tool scratch directories and vendored trees are never scanned.
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.venv', 'dist', 'build', 'target', '.git', '.finalizzze', '.superpowers']);
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const BINARY_SNIFF = 8192;
const HISTORY_MAX_BUFFER = 64 * 1024 * 1024;

function truncate(value) {
  return value.length > 6 ? `${value.slice(0, 6)}…` : value;
}

function git(root, args) {
  return spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
}

function isGitRepo(root) {
  const r = git(root, ['rev-parse', '--is-inside-work-tree']);
  return r.status === 0 && r.stdout.trim() === 'true';
}

function* walk(root, rel = '') {
  let entries;
  try {
    entries = readdirSync(join(root, rel), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      yield* walk(root, r);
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

  for (const rel of walk(root)) {
    if (ignored.has(rel) && !isEnvFile(rel)) continue;
    if (excludeRes.some((re) => re.test(rel))) continue;
    const abs = join(root, rel);
    let size;
    try {
      size = statSync(abs).size;
    } catch {
      skipped++;
      continue;
    }
    if (size > MAX_FILE_SIZE) {
      skipped++;
      continue;
    }
    let buf;
    try {
      buf = readFileSync(abs);
    } catch {
      skipped++;
      continue;
    }
    if (buf.subarray(0, BINARY_SNIFF).includes(0)) {
      skipped++;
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
  return { scanned, skipped, findings };
}

function commandAvailable(cmd) {
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
  return !r.error;
}

// gitleaks is the specialized tool when installed; its JSON report is
// normalized into the same finding shape as the builtin scan.
function scanGitleaks(root, max) {
  const out = join(tmpdir(), `finalizzze-gitleaks-${process.pid}-${Date.now()}.json`);
  const r = spawnSync('gitleaks', ['detect', '--no-banner', '-f', 'json', '-r', out], { cwd: root, encoding: 'utf8' });
  if (r.error) return { error: r.error.message };
  if (r.status !== 0 && r.status !== 1) return { error: `exit ${r.status}: ${(r.stderr ?? '').trim().slice(0, 200)}` };
  let raw = [];
  try {
    raw = JSON.parse(readFileSync(out, 'utf8'));
  } catch {
    // no report written: treat as no findings, the status already said so
  }
  try {
    unlinkSync(out);
  } catch {
    // nothing to remove
  }
  const findings = raw.slice(0, max).map((f) => ({
    commit: f.Commit ?? null,
    file: f.File,
    line: f.StartLine ?? null,
    pattern: f.RuleID,
    preview: truncate(String(f.Secret ?? '')),
  }));
  return { findings, truncated: raw.length > max };
}

function scanGitLog(root, max) {
  const r = spawnSync('git', ['-C', root, 'log', '--all', '-p', '--no-color', '--unified=0'], {
    encoding: 'utf8',
    maxBuffer: HISTORY_MAX_BUFFER,
  });
  if (r.error && r.error.code !== 'ENOBUFS') return { error: `git log failed: ${r.error.message}` };
  if (r.status !== 0 && !r.stdout) return { error: `git log failed: ${(r.stderr ?? '').trim()}` };
  const truncated = Boolean(r.error && r.error.code === 'ENOBUFS');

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
        if (findings.length >= max) return { findings, truncated: true };
      }
    }
    newLine++;
  }
  return { findings, truncated };
}

export function scanHistory(root, { max = 50 } = {}) {
  if (!isGitRepo(root)) return { error: 'not a git repository' };
  if (commandAvailable('gitleaks')) {
    const tool = scanGitleaks(root, max);
    if (!tool.error) return { tool: 'gitleaks', findings: tool.findings, truncated: tool.truncated };
    return { tool: 'builtin', note: `gitleaks failed (${tool.error}); builtin scan used`, ...scanGitLog(root, max) };
  }
  return { tool: 'builtin', ...scanGitLog(root, max) };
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
  if (!existsSync(root)) {
    io.err(`secret-scan: no such path: ${root}`);
    return 2;
  }

  const tree = scanTree(root, {
    exclude: [...(parsed.flags.exclude ?? []), ...(readConfigFile(join(root, 'finalizzze.config.json')).config?.ignorePaths ?? [])],
  });
  let history = null;
  if (parsed.flags.history) {
    history = scanHistory(root);
    if (history.error) {
      io.err(`secret-scan: ${history.error}`);
      return 2;
    }
  }

  const total = tree.findings.length + (history?.findings.length ?? 0);
  const ok = total === 0;
  if (parsed.flags.json) {
    io.json({
      schema: 1,
      ok,
      scanned: tree.scanned,
      skipped: tree.skipped,
      findings: tree.findings,
      history: history
        ? { tool: history.tool, truncated: history.truncated, findings: history.findings, ...(history.note ? { note: history.note } : {}) }
        : null,
    });
  } else {
    for (const f of tree.findings) io.out(`${f.file}:${f.line}  ${f.pattern}${f.preview ? `  ${f.preview}` : ''}`);
    if (history) {
      for (const f of history.findings) io.out(`${f.commit.slice(0, 7)} ${f.file}:${f.line}  ${f.pattern}  ${f.preview}`);
    }
    io.out(`${tree.scanned} file(s) scanned, ${tree.skipped} skipped, ${total} finding(s)${history?.truncated ? ' (history truncated)' : ''}`);
  }
  return ok ? 0 : 1;
}
