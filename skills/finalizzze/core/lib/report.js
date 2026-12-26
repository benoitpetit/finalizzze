// Machine-readable final report, in addition to the human FINALIZZZE-REPORT.md.
// It aggregates the evidence already recorded in .finalizzze/: verdict, check
// comparison, secret scan and quarantine runs. It never regenerates the
// Markdown report: --md-append only appends a Verification section.
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.js';
import { compareRecords, baselineFreshness } from './checks.js';
import { computeVerdict } from './verdict.js';
import { hasSymlinkParent, validateManifest } from './quarantine.js';
import { PROFILES, loadConfigStrict, resolveProfile } from './config.js';

const RUN_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

// The repo is the parent of the evidence directory (--from is .finalizzze),
// never the directory the command happens to be invoked from.
function gitInfo(dir) {
  const target = resolve(dir, '..');
  const branch = spawnSync('git', ['-C', target, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
  const head = spawnSync('git', ['-C', target, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (branch.status !== 0 || head.status !== 0) return { branch: null, head: null, dirty: null };
  const status = spawnSync('git', ['-C', target, 'status', '--porcelain'], { encoding: 'utf8' });
  return { branch: branch.stdout.trim(), head: head.stdout.trim(), dirty: status.status === 0 ? status.stdout.trim().length > 0 : null };
}

function quarantineSummary(dir) {
  const qdir = join(dir, 'quarantine');
  if (!existsSync(qdir)) return [];
  const root = resolve(dir, '..');
  const runs = [];
  for (const id of readdirSync(qdir)) {
    if (!RUN_ID_RE.test(id)) continue;
    let st;
    try {
      st = lstatSync(join(qdir, id));
    } catch {
      runs.push({ runId: id, entries: 0, error: 'invalid manifest: unreadable run directory' });
      continue;
    }
    if (st.isSymbolicLink()) {
      runs.push({ runId: id, entries: 0, error: 'invalid manifest: symlinked run directory' });
      continue;
    }
    if (!st.isDirectory()) continue;
    const mpath = join(qdir, id, 'manifest.json');
    if (hasSymlinkParent(mpath, root)) {
      runs.push({ runId: id, entries: 0, error: 'invalid manifest: symlink in manifest path' });
      continue;
    }
    const m = readJson(mpath);
    if (!m) {
      runs.push({ runId: id, entries: 0, error: 'manifest unreadable' });
      continue;
    }
    const v = validateManifest(m, { repoRoot: root, runId: id });
    if (!v.ok) {
      runs.push({ runId: id, entries: 0, error: `invalid manifest: ${v.errors.join('; ')}` });
      continue;
    }
    const count = (disposition) => m.entries.filter((e) => e.disposition === disposition).length;
    runs.push({ runId: id, entries: m.entries.length, kept: count('kept'), restored: count('restored'), purged: count('purged') });
  }
  return runs.sort((a, b) => a.runId.localeCompare(b.runId));
}

export function buildReport({ dir = '.finalizzze', profile, config = null } = {}) {
  let cfg = config;
  if (profile === undefined) {
    const loaded = loadConfigStrict(join(resolve(dir, '..'), 'finalizzze.config.json'));
    if (loaded.error) throw new Error(loaded.error);
    cfg = loaded.config;
  }
  const effectiveProfile = resolveProfile(profile, cfg);
  const verdict = computeVerdict({ dir, profile: effectiveProfile, config: cfg });

  const baseline = readJson(join(dir, 'checks-baseline.json'));
  const current = readJson(join(dir, 'checks-current.json'));
  const checks = baseline && current ? { status: compareRecords(baseline, current).status } : { status: 'missing' };
  const repo = gitInfo(dir);
  const baselineFreshnessResult = baseline ? baselineFreshness(baseline, repo) : null;

  const secrets = readJson(join(dir, 'secrets.json'));
  const secretsSummary = secrets
    ? {
        tree: { findings: (secrets.findings ?? []).length, scanned: secrets.scanned ?? null, coverage: secrets.coverage ?? null },
        history: secrets.history
          ? {
              findings: (secrets.history.findings ?? []).length,
              truncated: Boolean(secrets.history.truncated),
              shallow: Boolean(secrets.history.shallow),
              coverage: secrets.history.coverage ?? null,
            }
          : null,
      }
    : null;

  return {
    schema: 1,
    generatedAt: new Date().toISOString(),
    config: {
      profile: effectiveProfile,
      ignorePaths: cfg?.ignorePaths ?? [],
      protectedPaths: cfg?.protectedPaths ?? [],
    },
    repo,
    verdict,
    checks,
    baseline: baselineFreshnessResult
      ? { status: baselineFreshnessResult.fresh ? 'fresh' : 'stale', reasons: baselineFreshnessResult.reasons }
      : null,
    componentSummary: (cfg?.components ?? []).map((comp) => {
      const cmds = (current?.commands ?? []).filter((c) => c.component === comp.path);
      return { path: comp.path, commands: cmds.length, failing: cmds.filter((c) => c.exitCode !== 0).length };
    }),
    secrets: secretsSummary,
    quarantine: { runs: quarantineSummary(dir) },
  };
}

function renderSection(rep) {
  const v = rep.verdict;
  const entries = rep.quarantine.runs.reduce((n, r) => n + r.entries, 0);
  return [
    '## Verification (machine)',
    '',
    `- generated: ${rep.generatedAt}`,
    `- verdict: ${v.status}${v.reasons.length ? ` - ${v.reasons.join('; ')}` : ''}`,
    `- checks: ${rep.checks.status}`,
    `- baseline: ${rep.baseline ? `${rep.baseline.status} (${rep.baseline.reasons.join('; ') || 'consistent'})` : 'not recorded'}`,
    `- secrets: ${rep.secrets ? `tree ${rep.secrets.tree.findings} finding(s) (coverage ${rep.secrets.tree.coverage ?? 'unknown'}), history ${rep.secrets.history ? `${rep.secrets.history.findings} finding(s) (coverage ${rep.secrets.history.coverage ?? 'unknown'}${rep.secrets.history.shallow ? ', shallow' : ''})` : 'not scanned'}` : 'not scanned'}`,
    `- quarantine: ${rep.quarantine.runs.length} run(s), ${entries} entr${entries === 1 ? 'y' : 'ies'}`,
    `- repo: ${rep.repo.branch ?? 'n/a'} @ ${rep.repo.head ? rep.repo.head.slice(0, 7) : 'n/a'}`,
    '',
  ].join('\n');
}

function skeleton(rep) {
  const v = rep.verdict;
  const secrets = rep.secrets
    ? `tree ${rep.secrets.tree.findings} finding(s) (coverage ${rep.secrets.tree.coverage ?? 'unknown'}); history ${rep.secrets.history ? `${rep.secrets.history.findings} finding(s) (coverage ${rep.secrets.history.coverage ?? 'unknown'}${rep.secrets.history.shallow ? ', shallow' : ''})` : 'not scanned'}`
    : 'not scanned';
  const baseline = rep.baseline ? `${rep.baseline.status} (${rep.baseline.reasons.join('; ') || 'consistent'})` : 'not recorded';
  const components = rep.componentSummary.length
    ? rep.componentSummary.map((c) => `${c.path}: ${c.commands} command(s), ${c.failing} failing`).join('; ')
    : 'none configured';
  return [
    '# Finalization report',
    '',
    `Generated by finalizzze core on ${rep.generatedAt}. This skeleton is created only when the report file does not exist; fill the sections below and keep the machine verification at the end.`,
    '',
    `- mode: <full | read-only | CI>`,
    `- profile: ${rep.config.profile}`,
    `- branch: ${rep.repo.branch ?? 'n/a'} @ ${rep.repo.head ? rep.repo.head.slice(0, 7) : 'n/a'}${rep.repo.dirty === true ? ' (dirty)' : rep.repo.dirty === false ? ' (clean)' : ''}`,
    `- verdict: ${v.status}${v.reasons.length ? ` - ${v.reasons.join('; ')}` : ''}`,
    `- checks: ${rep.checks.status}`,
    `- baseline: ${baseline}`,
    `- secrets: ${secrets}`,
    `- quarantine: ${rep.quarantine.runs.length} run(s), ${rep.quarantine.runs.reduce((n, r) => n + r.entries, 0)} entr${rep.quarantine.runs.reduce((n, r) => n + r.entries, 0) === 1 ? 'y' : 'ies'}`,
    `- components: ${components}`,
    '',
    '## Plan vs done',
    '',
    '| Phase | Planned | Done | Owner |',
    '|---|---|---|---|',
    '| setup | | | |',
    '| audit | | | |',
    '| clean | | | |',
    '| code | | | |',
    '| docs | | | |',
    '| git | | | |',
    '| report | | | |',
    '',
    '## Final A-Z re-audit',
    '',
    'Record the re-audit result, the inventory areas checked, and any remaining finding with its owner.',
    '',
    '## Quarantine disposition',
    '',
    'Purge / restore / keep, or `n/a (read-only)`. Point to the manifest and the decision.',
    '',
    '## Functional fixes',
    '',
    '- commit: <sha> - what: <what> - test: <command and result>',
    '',
    '## Remaining',
    '',
    '- [ ] <item> (owner, reason, next action)',
    '',
    renderSection(rep),
  ].join('\n');
}

export function run(argv, io) {
  const args = argv[0] === 'init' ? argv.slice(1) : argv;
  let parsed;
  try {
    parsed = parseArgs(args, { boolean: ['json', 'init'], value: ['from', 'json-out', 'md-append', 'md', 'profile'] });
  } catch (e) {
    io.err(`report: ${e.message}`);
    return 2;
  }
  if (argv[0] === 'init') parsed.flags.init = true;
  const dir = parsed.flags.from ?? '.finalizzze';
  const repoRoot = resolve(dir, '..');
  const { config, error } = loadConfigStrict(join(repoRoot, 'finalizzze.config.json'));
  if (error) {
    io.err(`report: ${error}`);
    return 2;
  }
  const profile = resolveProfile(parsed.flags.profile, config);
  if (!PROFILES.includes(profile)) {
    io.err(`report: unknown profile: ${profile} (expected ${PROFILES.join(', ')})`);
    return 2;
  }
  const rep = buildReport({ dir, profile, config });

  if (parsed.flags.init) {
    const target = resolve(process.cwd(), parsed.flags.md ?? 'FINALIZZZE-REPORT.md');
    if (existsSync(target)) {
      io.err(`report init: ${target} already exists; use --md-append instead`);
      return 2;
    }
    writeFileSync(target, `${skeleton(rep)}\n`);
    io.out(`report skeleton written to ${target}`);
    return 0;
  }

  if (parsed.flags['json-out']) {
    const target = parsed.flags['json-out'];
    mkdirSync(dirname(target), { recursive: true });
    const tmp = `${target}.tmp-${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify(rep, null, 2)}\n`);
    renameSync(tmp, target);
  }
  if (parsed.flags['md-append']) appendFileSync(parsed.flags['md-append'], `\n${renderSection(rep)}`);

  if (parsed.flags.json) {
    io.json(rep);
  } else if (!parsed.flags['json-out'] && !parsed.flags['md-append']) {
    io.out(`verdict: ${rep.verdict.status}`);
    io.out(`checks: ${rep.checks.status}`);
  } else {
    io.out(`report written${parsed.flags['json-out'] ? ` to ${parsed.flags['json-out']}` : ''}${parsed.flags['md-append'] ? ` (appended to ${parsed.flags['md-append']})` : ''}`);
  }
  return 0;
}
