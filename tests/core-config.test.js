import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildReport } from '../skills/finalizzze/core/lib/report.js';
import { loadChecklist } from '../skills/finalizzze/core/lib/audit-az.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-config-'));
const write = (dir, name, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value));
};
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });
const cmd = (o = {}) => ({ command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o });

test('config show merges the file with the defaults', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'quick', checks: ['npm test'] });
  const r = cli(d, 'config', 'show', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.config.profile, 'quick');
  assert.deepEqual(out.config.checks, ['npm test']);
  assert.equal(out.config.docsLanguage, null);
  assert.deepEqual(out.config.protectedPaths, []);
});

test('config validate rejects an unknown profile and warns on unknown keys', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'fast', nope: true });
  const r = cli(d, 'config', 'validate', '--json');
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.match(out.errors[0], /profile/);
  assert.match(out.warnings[0], /unknown key/);
});

test('config validate accepts a full valid config', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', {
    profile: 'strict',
    checks: ['npm test', { command: 'go test ./...', cwd: 'api' }],
    protectedPaths: ['docs/adr/**'],
    ignorePaths: [],
    docsLanguage: 'en',
  });
  const r = cli(d, 'config', 'validate');
  assert.equal(r.status, 0, r.stderr);
});

test('config validate rejects a component check with a non-string cwd', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', {
    components: [{ path: 'packages/web', checks: [{ command: 'node -e ""', cwd: 5 }] }],
  });
  const r = cli(d, 'config', 'validate', '--json');
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.match(out.errors.join('\n'), /components\[0\]\.checks\[0\]\.cwd must be a string/);
});

test('verdict reads the profile from the config when --profile is absent', () => {
  const d = tmp();
  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });

  let r = cli(d, 'verdict', '--from', '.finalizzze', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).status, 'READY');

  write(d, 'finalizzze.config.json', { profile: 'quick' });
  r = cli(d, 'verdict', '--from', '.finalizzze', '--json');
  assert.equal(JSON.parse(r.stdout).status, 'NO_REGRESSION', 'quick caps the verdict');
});

test('config: license is validated and a CLI flag beats the config profile', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'quick', license: 'MIT' });
  let r = cli(d, 'config', 'validate');
  assert.equal(r.status, 0, r.stderr);

  write(d, 'finalizzze.config.json', { license: 42 });
  r = cli(d, 'config', 'validate', '--json');
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).errors[0], /license/);

  write(d, 'finalizzze.config.json', { profile: 'quick' });
  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });
  r = cli(d, 'verdict', '--from', '.finalizzze', '--profile', 'standard', '--json');
  assert.equal(JSON.parse(r.stdout).status, 'READY', 'the CLI profile beats the config one');
});

test('config show surfaces an unreadable config file', () => {
  const d = tmp();
  writeFileSync(join(d, 'finalizzze.config.json'), '{not json');
  const r = cli(d, 'config', 'show', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid JSON/);
});

const greenEvidence = (d) => {
  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, coverage: 'complete', findings: [], history: { truncated: false, findings: [], coverage: 'complete' } });
  return ev;
};
const azEvidence = (finalStatus = 'pass', initialStatus = 'pass') => {
  const items = (status) => loadChecklist().map((i) => ({ name: i.name, area: i.area, requirement: i.requirement, status }));
  return {
    schema: 1,
    initial: { at: '2026-12-23T00:00:00Z', items: items(initialStatus) },
    final: { at: '2026-12-23T01:00:00Z', items: items(finalStatus) },
  };
};
const releaseEvidence = (status = 'pass') => ({ schema: 1, at: '2026-12-23T01:00:00Z', items: [{ name: 'npm pack', status }] });

test('verdict and report resolve the config profile identically (quick)', () => {
  const d = tmp();
  greenEvidence(d);
  write(d, 'finalizzze.config.json', { profile: 'quick' });
  const v = cli(d, 'verdict', '--from', '.finalizzze', '--json');
  const rep = cli(d, 'report', '--from', '.finalizzze', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(rep.status, 0, rep.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'NO_REGRESSION');
  assert.equal(JSON.parse(rep.stdout).verdict.status, 'NO_REGRESSION');

  const v2 = cli(d, 'verdict', '--from', '.finalizzze', '--profile', 'standard', '--json');
  assert.equal(JSON.parse(v2.stdout).status, 'READY');
});

test('strict requires structured A-Z and release evidence, standard ignores them', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'strict' });
  greenEvidence(d);
  let v = cli(d, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  assert.equal(JSON.parse(cli(d, 'report', '--json').stdout).verdict.status, 'UNVERIFIED');

  const ev = join(d, '.finalizzze');
  write(ev, 'audit-az.json', azEvidence());
  write(ev, 'release.json', releaseEvidence());
  v = cli(d, 'verdict', '--json');
  assert.equal(JSON.parse(v.stdout).status, 'READY');
  assert.equal(JSON.parse(cli(d, 'report', '--json').stdout).verdict.status, 'READY');

  write(ev, 'audit-az.json', azEvidence('ignored'));
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'UNVERIFIED');
  write(ev, 'audit-az.json', azEvidence('pass'));
  write(ev, 'release.json', releaseEvidence('unverified'));
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'UNVERIFIED');

  write(d, 'finalizzze.config.json', { profile: 'standard' });
  write(ev, 'release.json', releaseEvidence('unverified'));
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'READY');
});

test('a structurally invalid config is rejected by verdict, report, secret-scan and quarantine move', () => {
  const d = tmp();
  greenEvidence(d);
  write(d, 'finalizzze.config.json', { ignorePaths: 'src/**' });
  let r = cli(d, 'verdict', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid config/);
  r = cli(d, 'report', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid config/);
  r = cli(d, 'secret-scan', '--path', d, '--json');
  assert.equal(r.status, 2);
  assert.equal(r.stdout, '');

  writeFileSync(join(d, 'junk.log'), 'junk');
  write(d, 'finalizzze.config.json', { protectedPaths: 'keep/**' });
  r = cli(d, 'quarantine', 'move', 'junk.log', '--reason', 'r', '--phase', 'clean', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid config/);
  assert.ok(existsSync(join(d, 'junk.log')), 'the file was not moved');
  assert.ok(!existsSync(join(d, '.finalizzze', 'quarantine')), 'no quarantine was written');
});

test('broad ignorePaths lower the verdict and config exclusions are reported', () => {
  const d = tmp();
  greenEvidence(d);
  write(d, 'finalizzze.config.json', { ignorePaths: ['**'] });
  const v = cli(d, 'verdict', '--json');
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  const rep = JSON.parse(cli(d, 'report', '--json').stdout);
  assert.equal(rep.verdict.status, 'UNVERIFIED');
  assert.deepEqual(rep.config, { profile: 'standard', ignorePaths: ['**'], protectedPaths: [] });

  write(d, 'finalizzze.config.json', { ignorePaths: ['fixtures/**'], protectedPaths: ['docs/adr/**'] });
  const rep2 = JSON.parse(cli(d, 'report', '--json').stdout);
  assert.equal(rep2.verdict.status, 'READY');
  assert.deepEqual(rep2.config.ignorePaths, ['fixtures/**']);
  assert.deepEqual(rep2.config.protectedPaths, ['docs/adr/**']);
});

test('buildReport reads the repo config when no profile is given', () => {
  const d = tmp();
  greenEvidence(d);
  write(d, 'finalizzze.config.json', { profile: 'quick' });
  const rep = buildReport({ dir: join(d, '.finalizzze') });
  assert.equal(rep.config.profile, 'quick');
  assert.equal(rep.verdict.status, 'NO_REGRESSION');
});

test('strict evidence without its mandatory timestamps stays UNVERIFIED', () => {
  const d = tmp();
  greenEvidence(d);
  write(d, 'finalizzze.config.json', { profile: 'strict' });
  const ev = join(d, '.finalizzze');
  write(ev, 'release.json', releaseEvidence());
  write(ev, 'audit-az.json', azEvidence());
  delete (JSON.parse(readFileSync(join(ev, 'audit-az.json'), 'utf8'))).final;
  let az = JSON.parse(readFileSync(join(ev, 'audit-az.json'), 'utf8'));
  az.final = { at: null, items: loadChecklist().map((i) => ({ name: i.name, area: i.area, requirement: i.requirement, status: 'pass' })) };
  write(ev, 'audit-az.json', az);
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'UNVERIFIED', 'missing final.at');

  az.final.at = '2026-12-23T01:00:00Z';
  write(ev, 'audit-az.json', az);
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'READY');

  delete JSON.parse(readFileSync(join(ev, 'release.json'), 'utf8')).at;
  const rel = JSON.parse(readFileSync(join(ev, 'release.json'), 'utf8'));
  delete rel.at;
  write(ev, 'release.json', rel);
  assert.equal(JSON.parse(cli(d, 'verdict', '--json').stdout).status, 'UNVERIFIED', 'missing release.at');
});
