import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractFailing } from '../skills/finalizzze/core/lib/checks.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const run = (...args) => spawnSync(process.execPath, [CLI, 'checks', ...args], { encoding: 'utf8' });
const runIn = (cwd, ...args) => spawnSync(process.execPath, [CLI, 'checks', ...args], { cwd, encoding: 'utf8' });
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-checks-'));

const cmd = (o = {}) => ({
  command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o,
});
const writeRecord = (commands) => {
  const p = join(tmp(), 'record.json');
  writeFileSync(p, JSON.stringify({ schema: 1, commands }));
  return p;
};

test('checks run records the exit code, duration and fingerprint of a command', () => {
  const out = join(tmp(), 'run.json');
  const r = run('run', '--out', out, '--json', '--', 'node', '-e', 'console.log("not ok 1 - boom"); process.exit(3)');
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rec.schema, 1);
  assert.equal(rec.commands.length, 1);
  const c = rec.commands[0];
  assert.equal(c.exitCode, 3);
  assert.match(c.outputSha256, /^[0-9a-f]{64}$/);
  assert.ok(typeof c.durationMs === 'number' && c.durationMs >= 0);
  assert.deepEqual(c.failing, ['boom']);
  assert.equal(c.cwd, '.');
});

test('checks run --config runs every command in its cwd', () => {
  const dir = tmp();
  const cfg = join(dir, 'finalizzze.config.json');
  writeFileSync(cfg, JSON.stringify({ checks: ['node -e "process.exit(0)"', { command: 'node -e "process.exit(2)"', cwd: dir }] }));
  const r = run('run', '--config', cfg, '--json');
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(r.stdout);
  assert.equal(rec.commands.length, 2);
  assert.equal(rec.commands[0].cwd, '.');
  assert.equal(rec.commands[1].cwd, dir);
  assert.equal(rec.commands[1].exitCode, 2);
});

test('checks compare: a green baseline turning red is a new failure (exit 1)', () => {
  const baseline = writeRecord([cmd()]);
  const current = writeRecord([cmd({ exitCode: 1, failing: ['boom'], outputSha256: 'b' })]);
  const r = run('compare', '--baseline', baseline, '--current', current, '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.status, 'new-failure');
  assert.deepEqual(out.newFailures, [{ command: 'npm test', name: 'boom' }]);
});

test('checks compare: the same pre-existing failures are no regression (exit 0)', () => {
  const baseline = writeRecord([cmd({ exitCode: 1, failing: ['boom'] })]);
  const current = writeRecord([cmd({ exitCode: 1, failing: ['boom'], outputSha256: 'b' })]);
  const r = run('compare', '--baseline', baseline, '--current', current, '--json');
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).status, 'no-regression');
});

test('checks compare: a new failing test on top of pre-existing ones is a new failure', () => {
  const baseline = writeRecord([cmd({ exitCode: 1, failing: ['boom'] })]);
  const current = writeRecord([cmd({ exitCode: 1, failing: ['boom', 'bang'] })]);
  const out = JSON.parse(run('compare', '--baseline', baseline, '--current', current, '--json').stdout);
  assert.equal(out.status, 'new-failure');
  assert.deepEqual(out.newFailures, [{ command: 'npm test', name: 'bang' }]);
});

test('checks compare: a repaired command is fixed and identical runs are same', () => {
  const red = writeRecord([cmd({ exitCode: 1, failing: ['boom'] })]);
  const green = writeRecord([cmd()]);
  assert.equal(JSON.parse(run('compare', '--baseline', red, '--current', green, '--json').stdout).status, 'fixed');

  const same = writeRecord([cmd()]);
  assert.equal(JSON.parse(run('compare', '--baseline', same, '--current', same, '--json').stdout).status, 'same');
});

test('checks compare: a changed output without new failing names is only "changed"', () => {
  const baseline = writeRecord([cmd({ exitCode: 1, failing: ['boom'] })]);
  const current = writeRecord([cmd({ exitCode: 1, failing: ['boom'], outputSha256: 'different' })]);
  const out = JSON.parse(run('compare', '--baseline', baseline, '--current', current, '--json').stdout);
  assert.equal(out.status, 'no-regression');
  assert.equal(out.changed.length, 1);
});

test('checks compare: an unreadable record is a usage error', () => {
  const bad = join(tmp(), 'bad.json');
  writeFileSync(bad, '{not json');
  assert.equal(run('compare', '--baseline', bad, '--current', bad, '--json').status, 2);
});

test('checks compare: a Baseline command that was not rerun is missing, a current-only red one is a new failure', () => {
  const baseline = writeRecord([cmd()]);
  const current = writeRecord([cmd({ command: 'npm run build', exitCode: 2, failing: [] })]);
  const out = JSON.parse(run('compare', '--baseline', baseline, '--current', current, '--json').stdout);
  assert.equal(out.status, 'new-failure');
  assert.deepEqual(out.missing, [{ command: 'npm test', cwd: '.' }]);
  assert.deepEqual(out.newFailures, [{ command: 'npm run build', name: '(exit code)' }]);

  const greenOnly = writeRecord([cmd({ command: 'npm run lint' })]);
  const r2 = run('compare', '--baseline', baseline, '--current', greenOnly, '--json');
  assert.equal(r2.status, 1);
  const out2 = JSON.parse(r2.stdout);
  assert.equal(out2.status, 'missing');
  assert.ok(out2.missing.some((m) => m.command === 'npm test'));
  assert.equal(out2.changed.length, 1);
});

test('checks compare names the component in human output for missing and new failures', () => {
  const baseline = writeRecord([
    cmd({ command: 'npm test', cwd: 'packages/web', component: 'packages/web' }),
    cmd({ command: 'npm run lint', cwd: 'services/api', component: 'services/api' }),
  ]);
  const current = writeRecord([
    cmd({ command: 'npm test', cwd: 'packages/web', component: 'packages/web', exitCode: 1, failing: ['boom'] }),
    cmd({ command: 'npm run build', cwd: 'services/api', component: 'services/api' }),
  ]);
  const r = run('compare', '--baseline', baseline, '--current', current);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /new: \[packages\/web\] npm test - boom/);
  assert.match(r.stdout, /missing: \[services\/api[^\n]*npm run lint/);
});

test('checks compare refuses an empty baseline instead of reporting same', () => {
  const base = writeRecord([]);
  const cur = writeRecord([cmd()]);
  const r = run('compare', '--baseline', base, '--current', cur, '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.status, 'missing');
  assert.equal(out.emptyBaseline, true);
  assert.match(out.message, /no checks/i);
});

test('checks compare ignores output differences between two green runs', () => {
  const base = writeRecord([cmd({ outputSha256: 'a' })]);
  const cur = writeRecord([cmd({ outputSha256: 'b' })]);
  const out = JSON.parse(run('compare', '--baseline', base, '--current', cur, '--json').stdout);
  assert.equal(out.status, 'same');
  assert.deepEqual(out.changed, []);
});

test('checks compare tolerates records without a failing array', () => {
  const bare = (o) => ({ command: 'npm test', cwd: '.', exitCode: 1, durationMs: 1, outputSha256: 'a', outputTail: '', ...o });
  const base = writeRecord([bare()]);
  const cur = writeRecord([bare({ outputSha256: 'b' })]);
  const r = run('compare', '--baseline', base, '--current', cur, '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).status, 'no-regression');
});

test('extractFailing reads the node spec reporter as well as TAP', () => {
  const spec = '✖ addition (1.3ms)\n\n✖ failing tests:\n\n✖ addition (1.3ms)\n';
  assert.deepEqual(extractFailing(spec), ['addition']);
  assert.deepEqual(extractFailing('not ok 1 - boom\n'), ['boom']);
});

test('checks compare names the component on a monorepo new failure', () => {
  const baseline = writeRecord([cmd({ command: 'npm test', cwd: 'packages/web', component: 'packages/web' })]);
  const current = writeRecord([cmd({ command: 'npm test', cwd: 'packages/web', component: 'packages/web', exitCode: 1, failing: ['boom'] })]);
  const out = JSON.parse(run('compare', '--baseline', baseline, '--current', current, '--json').stdout);
  assert.equal(out.status, 'new-failure');
  assert.deepEqual(out.newFailures, [{ command: 'npm test', name: 'boom', component: 'packages/web' }]);
});

test('checks run --config runs root checks and component checks', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'packages/web'), { recursive: true });
  const cfg = join(dir, 'finalizzze.config.json');
  writeFileSync(cfg, JSON.stringify({
    checks: ['node -e "process.exit(0)"', 'node -e "process.exit(11)"'],
    components: [{ path: 'packages/web', checks: ['node -e "process.exit(20)"'] }],
  }));
  const r = runIn(dir, 'run', '--config', cfg, '--json');
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(r.stdout);
  assert.equal(rec.commands.length, 3);
  const rootOnly = rec.commands.find((c) => c.command.includes('process.exit(11)'));
  assert.ok(rootOnly, 'root-only check disappeared');
  assert.equal(rootOnly.cwd, '.');
  assert.ok(rec.commands.some((c) => c.component === 'packages/web' && c.exitCode === 20));
});

test('checks run --config refuses a non-array checks instead of recording zero', () => {
  const dir = tmp();
  const cfg = join(dir, 'finalizzze.config.json');
  writeFileSync(cfg, JSON.stringify({ checks: 'npm test' }));
  const r = run('run', '--config', cfg, '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /checks must be an array/);
});

test('checks run --config refuses a component check with a non-string cwd', () => {
  const dir = tmp();
  const cfg = join(dir, 'finalizzze.config.json');
  writeFileSync(cfg, JSON.stringify({
    components: [{ path: 'packages/web', checks: [{ command: 'node -e ""', cwd: 5 }] }],
  }));
  const r = run('run', '--config', cfg, '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /components\[0\]\.checks\[0\]\.cwd must be a string/);
});

test('monorepo components run in their own cwd, never averaged', () => {
  const root = join(ROOT, 'tests/fixtures/monorepo');
  const cfg = join(tmp(), 'finalizzze.config.json');
  writeFileSync(cfg, JSON.stringify({
    checks: [
      { command: 'node -e "process.exit(0)"', cwd: join(root, 'packages/web') },
      { command: 'node -e "process.exit(3)"', cwd: join(root, 'services/api') },
    ],
  }));
  const r = run('run', '--config', cfg, '--json');
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(r.stdout);
  assert.equal(rec.commands.length, 2);
  assert.equal(rec.commands[0].cwd, join(root, 'packages/web'));
  assert.equal(rec.commands[0].exitCode, 0);
  assert.equal(rec.commands[1].cwd, join(root, 'services/api'));
  assert.equal(rec.commands[1].exitCode, 3);
});

test('checks run --timeout stops a hanging command and marks it timed-out', () => {
  const out = join(tmp(), 'run.json');
  const started = Date.now();
  const r = run('run', '--out', out, '--timeout', '300', '--json', '--', process.execPath, '-e', 'setTimeout(() => {}, 60000)');
  const elapsed = Date.now() - started;
  assert.equal(r.status, 0, r.stderr);
  assert.ok(elapsed < 15000, `took ${elapsed}ms`);
  const rec = JSON.parse(readFileSync(out, 'utf8'));
  const c = rec.commands[0];
  assert.equal(c.timedOut, true);
  assert.equal(c.timeoutMs, 300);
  assert.equal(c.exitCode, 124);
});

test('checks run validates --timeout', () => {
  assert.equal(run('run', '--timeout', 'abc', '--', 'node', '-e', '').status, 2);
  assert.equal(run('run', '--timeout', '0', '--', 'node', '-e', '').status, 2);
});

test('checks run redacts secret values from the recorded evidence', () => {
  const d = tmp();
  const out = join(d, 'run.json');
  const script = `console.log('not ok 1 - leaks ghp_' + 'a1B2c3D4'.repeat(5)); console.log('done');`;
  const r = run('run', '--out', out, '--json', '--', process.execPath, '-e', script);
  assert.equal(r.status, 0, r.stderr);
  const fake = 'ghp_' + 'a1B2c3D4'.repeat(5);
  const evidence = readFileSync(out, 'utf8');
  assert.ok(!evidence.includes(fake), 'the raw token is not stored');
  assert.ok(!r.stdout.includes(fake), 'the raw token is not printed');
  const rec = JSON.parse(evidence);
  assert.match(rec.commands[0].outputTail, /\[redacted:github-token\]/);
  assert.deepEqual(rec.commands[0].failing, ['leaks [redacted:github-token]']);
  assert.equal(rec.commands[0].timedOut, false);
});

test('the documented checks run command writes the baseline', () => {
  const doc = readFileSync(join(ROOT, 'skills/finalizzze-audit/SKILL.md'), 'utf8');
  assert.match(doc, /checks run --out \.finalizzze\/checks-baseline\.json -- <command\.\.\.>/);
  const d = tmp();
  const r = spawnSync(process.execPath, [CLI, 'checks', 'run', '--out', '.finalizzze/checks-baseline.json', '--', process.execPath, '-e', 'process.exit(0)'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(readFileSync(join(d, '.finalizzze/checks-baseline.json'), 'utf8'));
  assert.equal(rec.commands.length, 1);
  assert.equal(rec.commands[0].exitCode, 0);
  assert.match(r.stdout, /execution recorded/i);
  assert.match(r.stdout, /verdict/i);
});
