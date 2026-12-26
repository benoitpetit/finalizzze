// Deterministic verdict from the machine evidence in .finalizzze/.
// Rules (mirrored in skills/finalizzze-report/references/report-template.md):
//   BLOCKED > UNVERIFIED > NO_REGRESSION > READY
//   a project with no runnable checks is never READY
//   quick can never exceed NO_REGRESSION; strict needs the history scan
// Missing evidence is never assumed green.
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from './args.js';
import { compareRecords } from './checks.js';
import { hashPath, hasSymlinkParent, validateManifest } from './quarantine.js';
import { PROFILES, loadConfigStrict, resolveProfile } from './config.js';
import { validateSkeleton } from './audit-az.js';

const RUN_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;
const RANK = { BLOCKED: 0, UNVERIFIED: 1, NO_REGRESSION: 2, READY: 3 };
const BY_RANK = ['BLOCKED', 'UNVERIFIED', 'NO_REGRESSION', 'READY'];

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function quarantineEvidence(dir) {
  const qdir = join(dir, 'quarantine');
  if (!existsSync(qdir)) return { status: 'none', hard: [], reasons: [] };
  const root = resolve(dir, '..');
  let runs = 0;
  let pending = 0;
  let issues = 0;
  for (const id of readdirSync(qdir)) {
    if (!RUN_ID_RE.test(id)) continue;
    let st;
    try {
      st = lstatSync(join(qdir, id));
    } catch {
      runs++;
      issues++;
      continue;
    }
    if (st.isSymbolicLink()) {
      runs++;
      issues++;
      continue;
    }
    if (!st.isDirectory()) continue;
    runs++;
    const mpath = join(qdir, id, 'manifest.json');
    if (hasSymlinkParent(mpath, root)) {
      issues++;
      continue;
    }
    const m = readJson(mpath);
    if (!m || !validateManifest(m, { repoRoot: root, runId: id }).ok) {
      issues++;
      continue;
    }
    for (const e of m.entries) {
      if (e.state === 'pending') pending++;
      if (e.state === 'restored' || e.state === 'purged') continue;
      const abs = join(root, e.quarantinedPath);
      if (hasSymlinkParent(abs, root) || !existsSync(abs)) {
        issues++;
        continue;
      }
      try {
        if (hashPath(abs).sha256 !== e.sha256) issues++;
      } catch {
        issues++;
      }
    }
  }
  if (!runs) return { status: 'none', hard: [], reasons: [] };
  if (issues) return { status: 'issues', hard: ['BLOCKED'], reasons: [`${issues} quarantine integrity issue(s)`] };
  if (pending) return { status: 'issues', hard: ['UNVERIFIED'], reasons: [`${pending} pending quarantine entr${pending === 1 ? 'y' : 'ies'}`] };
  return { status: 'verified', hard: [], reasons: [] };
}

const AZ_STATUSES = new Set(['pass', 'fail', 'missing', 'ignored', 'unverified']);

function validEvidenceItems(items) {
  return Array.isArray(items) && items.length > 0 && items.every((it) => it && typeof it.name === 'string' && AZ_STATUSES.has(it.status));
}

// Strict profile: the A-Z audit (initial and final) and the release checks are
// structured evidence, not a claim. Anything missing, malformed or not "pass"
// keeps the verdict at UNVERIFIED.
function strictEvidenceIssues(dir) {
  const issues = [];
  const stamp = (o) => o && typeof o.at === 'string' && o.at.trim().length > 0;
  const az = readJson(join(dir, 'audit-az.json'));
  if (!az || az.schema !== 1 || !az.initial || !az.final || !stamp(az.initial) || !stamp(az.final) || !validEvidenceItems(az.initial.items) || !validEvidenceItems(az.final.items)) {
    issues.push('A-Z audit evidence missing or invalid (audit-az.json)');
  } else {
    // Reuse the audit-az gate so the verdict cannot accept extras, a shrunk
    // inventory with stale names, duplicate/non-canonical names, a stale
    // fingerprint, or a final item without its requirement text.
    const result = validateSkeleton(az, { requirePass: true });
    if (!result.ok) {
      const parts = [];
      if (result.missing.length) parts.push(`${result.missing.length} required item(s) missing`);
      if (result.added.length) parts.push(`${result.added.length} extra final item(s)`);
      if (result.changed.length) parts.push(`${result.changed.length} changed requirement(s)`);
      if (result.notPass.length) parts.push(`${result.notPass.length} not pass`);
      issues.push(`A-Z final audit: ${parts.join(', ')} — ${result.problems.slice(0, 3).join('; ')}`);
    }
  }
  const release = readJson(join(dir, 'release.json'));
  if (!release || release.schema !== 1 || !stamp(release) || !validEvidenceItems(release.items)) {
    issues.push('release check evidence missing or invalid (release.json)');
  } else {
    const notPass = release.items.filter((it) => it.status !== 'pass');
    if (notPass.length) issues.push(`release checks: ${notPass.map((it) => `${it.name}=${it.status}`).join(', ')}`);
  }
  return issues;
}

const BROAD_EXCLUSIONS = new Set(['**', '*', '**/*', '.', '', '/', './']);

export function computeVerdict({ dir = '.finalizzze', profile = 'standard', config = null } = {}) {
  const reasons = [];
  const statuses = [];
  const evidence = { checks: 'missing', secretsTree: 'missing', secretsHistory: 'missing', quarantine: 'none' };

  const baseline = readJson(join(dir, 'checks-baseline.json'));
  const current = readJson(join(dir, 'checks-current.json'));
  if (!current || !Array.isArray(current.commands)) {
    statuses.push('UNVERIFIED');
    reasons.push('no check record (checks-current.json missing)');
  } else if (current.commands.length === 0) {
    statuses.push('UNVERIFIED');
    reasons.push('no runnable checks recorded');
  } else if (baseline) {
    const cmp = compareRecords(baseline, current);
    if (cmp.emptyBaseline) {
      evidence.checks = 'missing';
      statuses.push('UNVERIFIED');
      reasons.push('Baseline has no checks: a green run cannot be certified');
    } else if (cmp.status === 'new-failure') {
      evidence.checks = 'new-failure';
      statuses.push('BLOCKED');
      reasons.push(`new failing check: ${cmp.newFailures.map((f) => `${f.command}${f.component ? ` [${f.component}]` : ''} - ${f.name}`).join('; ')}`);
    } else if (cmp.status === 'no-regression') {
      evidence.checks = 'no-regression';
      statuses.push('NO_REGRESSION');
      reasons.push('pre-existing failures remain (same as the Baseline)');
    } else {
      evidence.checks = 'green';
    }
    if (cmp.missing?.length) {
      if (evidence.checks !== 'new-failure') evidence.checks = 'missing';
      statuses.push('UNVERIFIED');
      const missingLabel = (m) => `${m.command}${m.component ? ` [${m.component}${m.cwd && m.cwd !== '.' ? ` (${m.cwd})` : ''}]` : m.cwd && m.cwd !== '.' ? ` (${m.cwd})` : ''}`;
      reasons.push(`Baseline check(s) not rerun: ${cmp.missing.map(missingLabel).join(', ')}`);
    }
  } else {
    statuses.push('UNVERIFIED');
    reasons.push(
      current.commands.some((c) => c.exitCode !== 0)
        ? 'checks are red and there is no Baseline to prove they were already red'
        : 'no Baseline record: a green run cannot be certified',
    );
  }

  const secrets = readJson(join(dir, 'secrets.json'));
  if (!secrets) {
    statuses.push('UNVERIFIED');
    reasons.push('no secret scan record (secrets.json missing)');
  } else {
    const treeFindings = secrets.findings ?? [];
    const treeClean = secrets.coverage === 'complete';
    evidence.secretsTree = treeFindings.length ? 'found' : treeClean ? 'clean' : 'incomplete';
    if (treeFindings.length) {
      statuses.push('BLOCKED');
      reasons.push(`${treeFindings.length} secret(s) in the working tree`);
    }
    if (!treeClean) {
      const why = (secrets.coverageReasons ?? []).slice(0, 3).join(', ');
      statuses.push('UNVERIFIED');
      reasons.push(`secret tree scan incomplete${why ? ` (${why})` : ''}`);
    }
    if (secrets.history) {
      const history = secrets.history;
      const historyFindings = history.findings ?? [];
      const historyClean = history.coverage === 'complete' && !history.truncated && !history.shallow;
      evidence.secretsHistory = historyFindings.length ? 'found' : historyClean ? 'clean' : 'incomplete';
      if (historyFindings.length) {
        statuses.push('BLOCKED');
        reasons.push(`${historyFindings.length} secret(s) in git history`);
      }
      if (history.shallow) {
        statuses.push('UNVERIFIED');
        reasons.push('shallow clone: git history was not fully scanned');
      }
      if (history.truncated) {
        statuses.push('UNVERIFIED');
        reasons.push('history scan truncated: not every commit was checked');
      }
      if (!historyClean && !history.shallow && !history.truncated) {
        statuses.push('UNVERIFIED');
        const why = (history.incompleteReasons ?? []).slice(0, 3).join(', ');
        reasons.push(`history scan incomplete${why ? ` (${why})` : ''}`);
      }
    } else {
      evidence.secretsHistory = 'not-scanned';
      statuses.push('UNVERIFIED');
      reasons.push('history not scanned: READY requires it (secret-scan --history)');
    }
  }

  const q = quarantineEvidence(dir);
  evidence.quarantine = q.status;
  statuses.push(...q.hard);
  reasons.push(...q.reasons);

  if (config && Array.isArray(config.ignorePaths) && config.ignorePaths.some((p) => BROAD_EXCLUSIONS.has(String(p).trim()))) {
    statuses.push('UNVERIFIED');
    reasons.push('ignorePaths is too broad to certify: an audit exclusion hides required checks');
  }
  if (profile === 'strict') {
    const issues = strictEvidenceIssues(dir);
    if (issues.length) {
      statuses.push('UNVERIFIED');
      reasons.push(...issues);
    }
  }

  let rank = statuses.length ? Math.min(...statuses.map((s) => RANK[s])) : RANK.READY;
  if (profile === 'quick') rank = Math.min(rank, RANK.NO_REGRESSION);

  return { schema: 1, status: BY_RANK[rank], reasons, evidence };
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json', 'strict'], value: ['from', 'profile'] });
  } catch (e) {
    io.err(`verdict: ${e.message}`);
    return 2;
  }
  const dir = parsed.flags.from ?? '.finalizzze';
  const repoRoot = resolve(dir, '..');
  const { config, error } = loadConfigStrict(join(repoRoot, 'finalizzze.config.json'));
  if (error) {
    io.err(`verdict: ${error}`);
    return 2;
  }
  const profile = resolveProfile(parsed.flags.profile, config);
  if (!PROFILES.includes(profile)) {
    io.err(`verdict: unknown profile: ${profile} (expected ${PROFILES.join(', ')})`);
    return 2;
  }
  const result = computeVerdict({ dir, profile, config });
  if (parsed.flags.json) {
    io.json(result);
  } else {
    io.out(`verdict: ${result.status}`);
    for (const r of result.reasons) io.out(`  - ${r}`);
  }
  if (!parsed.flags.strict) return 0;
  return result.status === 'READY' ? 0 : result.status === 'BLOCKED' ? 1 : 3;
}
