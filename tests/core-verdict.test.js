import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { computeVerdict } from '../skills/finalizzze/core/lib/verdict.js';
import { loadChecklist } from '../skills/finalizzze/core/lib/audit-az.js';

const completeAz = () => {
  const items = loadChecklist().map((i) => ({ name: i.name, area: i.area, requirement: i.requirement, status: 'pass' }));
  return {
    schema: 1,
    initial: { at: 't', items: items.map((i) => ({ ...i, status: 'pass' })) },
    final: { at: 't', items },
  };
};

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-verdict-'));
const write = (dir, name, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value));
};

const cmd = (o = {}) => ({ command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o });
const checks = (commands) => ({ schema: 1, commands });
const secrets = (o = {}) => ({ schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: null, ...o });
const hist = (o = {}) => ({ truncated: false, findings: [], coverage: 'complete', ...o });
const cleanGreen = (d, { history = null } = {}) => {
  write(d, 'checks-current.json', checks([cmd()]));
  write(d, 'checks-baseline.json', checks([cmd()]));
  write(d, 'secrets.json', secrets({ history }));
};
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, 'verdict', '--from', dir, ...args], { encoding: 'utf8' });

test('no artifacts: UNVERIFIED with every evidence missing', () => {
  const v = computeVerdict({ dir: tmp() });
  assert.equal(v.status, 'UNVERIFIED');
  assert.equal(v.evidence.checks, 'missing');
  assert.equal(v.evidence.secretsTree, 'missing');
});

test('a green run with clean secrets and history is READY in the standard profile', () => {
  const d = tmp();
  cleanGreen(d, { history: hist() });
  const v = computeVerdict({ dir: d });
  assert.equal(v.status, 'READY');
  assert.equal(v.evidence.checks, 'green');
  assert.equal(v.evidence.secretsTree, 'clean');
  assert.equal(v.evidence.secretsHistory, 'clean');
});

test('READY requires the history scan in every profile', () => {
  const d = tmp();
  cleanGreen(d);
  assert.equal(computeVerdict({ dir: d }).status, 'UNVERIFIED');
  assert.equal(computeVerdict({ dir: d, profile: 'strict' }).status, 'UNVERIFIED');

  write(d, 'secrets.json', secrets({ history: hist() }));
  assert.equal(computeVerdict({ dir: d }).status, 'READY');
  assert.equal(computeVerdict({ dir: d, profile: 'strict' }).status, 'UNVERIFIED', 'strict needs its own evidence');

  write(d, 'audit-az.json', completeAz());
  write(d, 'release.json', { schema: 1, at: 't', items: [{ name: 'pack', status: 'pass' }] });
  assert.equal(computeVerdict({ dir: d, profile: 'strict' }).status, 'READY');
});

test('quick can never exceed NO_REGRESSION', () => {
  const d = tmp();
  cleanGreen(d, { history: hist() });
  assert.equal(computeVerdict({ dir: d, profile: 'quick' }).status, 'NO_REGRESSION');
});

test('pre-existing failures keep NO_REGRESSION, a new failure is BLOCKED', () => {
  const d = tmp();
  write(d, 'checks-baseline.json', checks([cmd({ exitCode: 1, failing: ['boom'] })]));
  write(d, 'checks-current.json', checks([cmd({ exitCode: 1, failing: ['boom'], outputSha256: 'b' })]));
  write(d, 'secrets.json', secrets({ history: hist() }));
  assert.equal(computeVerdict({ dir: d }).status, 'NO_REGRESSION');

  write(d, 'checks-current.json', checks([cmd({ exitCode: 1, failing: ['boom', 'bang'], outputSha256: 'c' })]));
  assert.equal(computeVerdict({ dir: d }).status, 'BLOCKED');
});

test('red checks without a Baseline cannot be called pre-existing', () => {
  const d = tmp();
  write(d, 'checks-current.json', checks([cmd({ exitCode: 1 })]));
  write(d, 'secrets.json', secrets());
  assert.equal(computeVerdict({ dir: d }).status, 'UNVERIFIED');
});

test('a check record with no command is UNVERIFIED, never READY', () => {
  const d = tmp();
  write(d, 'checks-current.json', checks([]));
  write(d, 'secrets.json', secrets());
  assert.equal(computeVerdict({ dir: d }).status, 'UNVERIFIED');
});

test('a Baseline check that was not rerun is UNVERIFIED, never READY', () => {
  const d = tmp();
  write(d, 'checks-baseline.json', checks([cmd({ command: 'npm test', component: 'packages/web', cwd: 'packages/web' })]));
  write(d, 'checks-current.json', checks([cmd({ command: 'npm run lint' })]));
  write(d, 'secrets.json', secrets());
  const v = computeVerdict({ dir: d });
  assert.equal(v.status, 'UNVERIFIED');
  assert.equal(v.evidence.checks, 'missing');
  assert.match(v.reasons.join('; '), /packages\/web/);
});

test('an empty Baseline is UNVERIFIED, never READY', () => {
  const d = tmp();
  write(d, 'checks-baseline.json', checks([]));
  write(d, 'checks-current.json', checks([cmd()]));
  write(d, 'secrets.json', secrets());
  const v = computeVerdict({ dir: d });
  assert.equal(v.status, 'UNVERIFIED');
  assert.match(v.reasons.join('; '), /no checks|cannot be certified/i);
});

test('green checks without a Baseline record are UNVERIFIED', () => {
  const d = tmp();
  write(d, 'checks-current.json', checks([cmd()]));
  write(d, 'secrets.json', secrets());
  assert.equal(computeVerdict({ dir: d }).status, 'UNVERIFIED');
});

test('a secret in the tree or in history is BLOCKED', () => {
  const d = tmp();
  cleanGreen(d);
  const finding = { file: 'a.js', line: 1, pattern: 'github-token', preview: 'ghp_ab…' };
  write(d, 'secrets.json', secrets({ findings: [finding] }));
  assert.equal(computeVerdict({ dir: d }).status, 'BLOCKED');

  write(d, 'secrets.json', secrets({ history: hist({ findings: [finding] }) }));
  assert.equal(computeVerdict({ dir: d }).status, 'BLOCKED');
});

test('an incomplete secret scan is UNVERIFIED, never READY', () => {
  const d = tmp();
  cleanGreen(d, { history: hist() });
  assert.equal(computeVerdict({ dir: d }).status, 'READY');

  write(d, 'secrets.json', secrets({ coverage: 'partial', coverageReasons: ['oversized:big.txt'], history: hist() }));
  const partial = computeVerdict({ dir: d });
  assert.equal(partial.status, 'UNVERIFIED');
  assert.equal(partial.evidence.secretsTree, 'incomplete');

  write(d, 'secrets.json', secrets({ history: hist({ coverage: 'partial', shallow: true }) }));
  const shallow = computeVerdict({ dir: d });
  assert.equal(shallow.status, 'UNVERIFIED');
  assert.match(shallow.reasons.join('; '), /shallow/);

  // Evidence without a coverage field (older records) cannot be certified.
  write(d, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], history: { truncated: false, findings: [] } });
  assert.equal(computeVerdict({ dir: d }).status, 'UNVERIFIED');
});

test('a tampered quarantine blocks the verdict', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const q = spawnSync(process.execPath, [CLI, 'quarantine', 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(q.status, 0, q.stderr);
  const moved = JSON.parse(q.stdout);
  appendFileSync(join(d, moved.entries[0].quarantinedPath), 'x');
  cleanGreen(join(d, '.finalizzze'));
  const v = computeVerdict({ dir: join(d, '.finalizzze') });
  assert.equal(v.status, 'BLOCKED');
  assert.equal(v.evidence.quarantine, 'issues');
});

test('a forged quarantine manifest blocks the verdict', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const q = spawnSync(process.execPath, [CLI, 'quarantine', 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(q.status, 0, q.stderr);
  const moved = JSON.parse(q.stdout);
  const mpath = join(d, moved.manifestPath);
  const m = JSON.parse(readFileSync(mpath, 'utf8'));
  m.entries[0].originalPath = '../outside.txt';
  writeFileSync(mpath, JSON.stringify(m, null, 2));
  cleanGreen(join(d, '.finalizzze'));
  const v = computeVerdict({ dir: join(d, '.finalizzze') });
  assert.equal(v.status, 'BLOCKED');
  assert.equal(v.evidence.quarantine, 'issues');
});

test('CLI: --strict maps the verdict to an exit code, the default always exits 0', () => {
  const ready = tmp();
  cleanGreen(ready, { history: hist() });
  assert.equal(cli(ready, '--strict', '--json').status, 0);

  const blocked = tmp();
  cleanGreen(blocked);
  write(blocked, 'secrets.json', secrets({ findings: [{ file: 'a.js', line: 1, pattern: 'p', preview: 'x…' }] }));
  assert.equal(cli(blocked, '--strict', '--json').status, 1);
  assert.equal(cli(blocked, '--json').status, 0);

  const unverified = tmp();
  assert.equal(cli(unverified, '--strict', '--json').status, 3);
});

test('a dangling symlink in the quarantine directory never crashes the verdict', () => {
  const d = tmp();
  cleanGreen(d, { history: hist() });
  const q = join(d, 'quarantine');
  mkdirSync(q, { recursive: true });
  symlinkSync(join(d, 'missing-target'), join(q, '2026-01-01T00-00-00-abcd'));
  let v;
  assert.doesNotThrow(() => { v = computeVerdict({ dir: d }); });
  assert.equal(v.status, 'BLOCKED');
  assert.equal(v.evidence.quarantine, 'issues');
});
