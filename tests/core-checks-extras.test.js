import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { baselineFreshness, detectChecks } from '../skills/finalizzze/core/lib/checks.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-checks-'));
const cli = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
const write = (file, value) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
};

test('detect finds package scripts, make, pytest, go and cargo', () => {
  const dir = tmp();
  write(join(dir, 'package.json'), { scripts: { test: 'node test.js', build: 'node build.js', lint: 'node lint.js' } });
  write(join(dir, 'Makefile'), 'test:\n\tnode test.js\n');
  write(join(dir, 'pyproject.toml'), '[tool.pytest.ini_options]\n');
  write(join(dir, 'go.mod'), 'module example\n');
  write(join(dir, 'Cargo.toml'), '[package]\nname = "x"\nversion = "0.1.0"\n');
  assert.deepEqual(detectChecks(dir), [
    'npm run test',
    'npm run build',
    'npm run lint',
    'make test',
    'pytest',
    'go test ./...',
    'cargo test',
  ]);
});

test('checks detect prints the same list and --json is machine readable', () => {
  const dir = tmp();
  write(join(dir, 'package.json'), { scripts: { test: 'node test.js' } });
  const r = cli(dir, 'checks', 'detect');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /npm run test/);
  const j = cli(dir, 'checks', 'detect', '--json');
  assert.deepEqual(JSON.parse(j.stdout).checks, ['npm run test']);
});

test('checks run --detect records the detected commands', () => {
  const dir = tmp();
  write(join(dir, 'package.json'), { scripts: { test: 'node -e "process.exit(0)"' } });
  const out = join(dir, '.finalizzze/checks-current.json');
  const r = cli(dir, 'checks', 'run', '--detect', '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rec.commands.length, 1);
  assert.equal(rec.commands[0].command, 'npm run test');
  assert.ok(rec.createdAt, 'the record needs a timestamp for baseline freshness');
  assert.ok(rec.repo, 'the record needs repo metadata');
});

test('checks run supports components with their own cwd and component name', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'packages/web'), { recursive: true });
  mkdirSync(join(dir, 'services/api'), { recursive: true });
  const cfg = join(dir, 'finalizzze.config.json');
  write(cfg, {
    components: [
      { path: 'packages/web', checks: ['node -e "process.exit(0)"'] },
      { path: 'services/api', checks: ['node -e "process.exit(3)"'] },
    ],
  });
  const out = join(dir, 'run.json');
  const r = cli(dir, 'checks', 'run', '--config', cfg, '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const rec = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rec.commands.length, 2);
  assert.equal(rec.commands[0].component, 'packages/web');
  assert.equal(realpathSync(rec.commands[0].cwd), realpathSync(join(dir, 'packages/web')));
  assert.equal(rec.commands[1].component, 'services/api');
  assert.equal(rec.commands[1].exitCode, 3);
});

test('component checks are compared per component, so one red component is a new failure', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'packages/web'), { recursive: true });
  mkdirSync(join(dir, 'services/api'), { recursive: true });
  const cfg = join(dir, 'finalizzze.config.json');
  write(cfg, {
    components: [
      { path: 'packages/web', checks: ['node -e "process.exit(0)"'] },
      { path: 'services/api', checks: ['node -e "process.exit(0)"'] },
    ],
  });
  const base = join(dir, 'base.json');
  const cur = join(dir, 'current.json');
  const run = (out) => cli(dir, 'checks', 'run', '--config', cfg, '--out', out);
  assert.equal(run(base).status, 0, base.stderr);
  write(cfg, {
    components: [
      { path: 'packages/web', checks: ['node -e "process.exit(0)"'] },
      { path: 'services/api', checks: ['node -e "process.exit(3)"'] },
    ],
  });
  assert.equal(run(cur).status, 0, cur.stderr);
  const cmp = cli(dir, 'checks', 'compare', '--baseline', base, '--current', cur, '--json');
  assert.equal(cmp.status, 1);
  const result = JSON.parse(cmp.stdout);
  assert.equal(result.status, 'new-failure');
  assert.equal(result.newFailures.length, 1);
  assert.equal(result.newFailures[0].component, 'services/api');
});

test('baseline freshness follows HEAD and dirty state', () => {
  assert.equal(baselineFreshness({ repo: { head: 'aaa', dirty: false } }, { head: 'aaa', dirty: false }).fresh, true);
  assert.equal(baselineFreshness({ repo: { head: 'aaa', dirty: false } }, { head: 'bbb', dirty: false }).fresh, false);
  assert.equal(baselineFreshness({ repo: { head: 'aaa', dirty: false } }, { head: 'aaa', dirty: true }).fresh, false);
  assert.equal(baselineFreshness({ commands: [] }, { head: 'aaa', dirty: false }).fresh, false);
});

test('checks baseline reports a record without git metadata as fresh', () => {
  const dir = tmp();
  const base = join(dir, 'base.json');
  write(base, { schema: 1, commands: [] });
  const r = cli(dir, 'checks', 'baseline', '--baseline', base);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /baseline: fresh/);
  const j = cli(dir, 'checks', 'baseline', '--baseline', base, '--json');
  assert.equal(JSON.parse(j.stdout).fresh, true);
});