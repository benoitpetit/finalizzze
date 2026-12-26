import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-scope-'));
const cli = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
const git = (cwd, ...args) => spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
const write = (file, content) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, content);
};

function repo() {
  const dir = tmp();
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  write(join(dir, 'keep.txt'), 'keep\n');
  write(join(dir, 'base.txt'), 'base\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'base');
  git(dir, 'checkout', '-b', 'feature');
  write(join(dir, 'changed.txt'), 'changed\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'change');
  write(join(dir, 'base.txt'), 'dirty\n'); // unstaged
  write(join(dir, 'untracked.txt'), 'untracked\n');
  return dir;
}

test('scope covers the base diff plus staged, unstaged and untracked files', () => {
  const dir = repo();
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.complete, true);
  assert.equal(s.base, 'main');
  for (const file of ['changed.txt', 'base.txt', 'untracked.txt']) assert.ok(s.files.includes(file), `${file} missing`);
  assert.ok(!s.files.includes('keep.txt'), 'unchanged files must not be in the scope');
});

test('scope --all includes the whole tree', () => {
  const dir = repo();
  const s = JSON.parse(cli(dir, 'scope', '--all', '--json').stdout);
  assert.equal(s.complete, true);
  assert.ok(s.files.includes('keep.txt'));
  assert.ok(s.files.includes('changed.txt'));
});

test('scope rejects an unknown base', () => {
  const dir = repo();
  const r = cli(dir, 'scope', '--base', 'no-such-ref', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown base/);
});

test('scope outside a git repo says the whole tree is in scope', () => {
  const dir = tmp();
  write(join(dir, 'a.txt'), 'a\n');
  const s = JSON.parse(cli(dir, 'scope', '--json').stdout);
  assert.equal(s.git, false);
  assert.equal(s.complete, true);
  assert.ok(s.files.includes('a.txt'));
  assert.match(s.reason, /whole tree/);
});

test('scope outside git uses ignorePaths and --all bypasses them', () => {
  const dir = tmp();
  write(join(dir, 'a.txt'), 'a\n');
  write(join(dir, 'ignored.txt'), 'i\n');
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['ignored.txt'] }));
  const scoped = JSON.parse(cli(dir, 'scope', '--json').stdout);
  assert.equal(scoped.complete, true);
  assert.ok(scoped.files.includes('a.txt'));
  assert.ok(!scoped.files.includes('ignored.txt'));
  assert.equal(scoped.ignored, 1);

  const all = JSON.parse(cli(dir, 'scope', '--all', '--json').stdout);
  assert.equal(all.complete, true);
  assert.ok(all.files.includes('ignored.txt'));
  assert.equal(all.ignored, 0);
});

test('scope works on a single commit with no base', () => {
  const dir = tmp();
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  write(join(dir, 'only.txt'), 'only\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'one');
  const s = JSON.parse(cli(dir, 'scope', '--json').stdout);
  assert.equal(s.complete, true);
  assert.ok(s.files.includes('only.txt'));
  assert.match(s.reason, /whole tree/);
});

test('scope refuses an invalid ignorePaths config instead of silently ignoring it', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: 'dist' }));
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ignorePaths must be an array of strings/);
});

test('scope refuses an invalid JSON config', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), '{ not json');
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid JSON/);
});

test('scope excludes ignorePaths unless --all bypasses them', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['changed.txt', 'untracked.txt'] }));
  const scoped = JSON.parse(cli(dir, 'scope', '--json').stdout);
  assert.ok(!scoped.files.includes('changed.txt'));
  assert.ok(!scoped.files.includes('untracked.txt'));
  assert.equal(scoped.ignored, 2);

  const all = JSON.parse(cli(dir, 'scope', '--all', '--json').stdout);
  assert.ok(all.files.includes('changed.txt'));
  assert.ok(all.files.includes('untracked.txt'));
  assert.equal(all.ignored, 0);
});

test('scope --strict-config refuses a component check cwd that is not a string', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({
    components: [{ path: 'packages/web', checks: [{ command: 'node -e ""', cwd: 5 }] }],
  }));
  const r = cli(dir, 'scope', '--strict-config', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /cwd must be a string/);
});

test('scope reports an incomplete scope when every file is excluded by ignorePaths, exit 0', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['**'] }));
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.complete, false);
  assert.deepEqual(s.files, []);
  assert.ok(s.ignored > 0);
  assert.match(s.reason, /every file is excluded by ignorePaths/);
  assert.match(r.stderr, /every file is excluded by ignorePaths/);

  const human = cli(dir, 'scope');
  assert.equal(human.status, 0);
  assert.match(human.stdout, /incomplete/);
  assert.match(human.stderr, /every file is excluded by ignorePaths/);
});

test('scope --all bypasses ignorePaths and stays complete even when they exclude everything', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['**'] }));
  const all = JSON.parse(cli(dir, 'scope', '--all', '--json').stdout);
  assert.equal(all.complete, true);
  assert.equal(all.ignored, 0);
  assert.ok(all.files.includes('keep.txt'));
  assert.ok(all.files.includes('changed.txt'));
});

test('scope --all still refuses an invalid ignorePaths config', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: 'dist' }));
  const r = cli(dir, 'scope', '--all', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /ignorePaths must be an array of strings/);
});

test('scope --all still refuses an invalid JSON config', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), '{ not json');
  const r = cli(dir, 'scope', '--all', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid JSON/);
});

test('scope --strict-config validates every key, not just ignorePaths', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ license: 5, ignorePaths: ['dist/**'] }));
  const lenient = cli(dir, 'scope', '--json');
  assert.equal(lenient.status, 0, lenient.stderr);
  assert.equal(JSON.parse(lenient.stdout).complete, true);

  const strict = cli(dir, 'scope', '--json', '--strict-config');
  assert.equal(strict.status, 2);
  assert.match(strict.stderr, /license must be a string/);
  assert.equal(strict.stdout, '');
});

test('scope --strict-config accepts a valid config', () => {
  const dir = repo();
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ license: 'MIT', ignorePaths: ['dist/**'] }));
  const r = cli(dir, 'scope', '--json', '--strict-config');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).complete, true);
});

test('scope rejects a non-object config cleanly, with or without --all/--strict-config', () => {
  const dir = repo();
  const configFile = join(dir, 'finalizzze.config.json');
  for (const raw of ['null', '[]', '"text"', '42', 'true']) {
    write(configFile, raw);
    for (const args of [[], ['--all'], ['--strict-config'], ['--all', '--strict-config']]) {
      const r = cli(dir, 'scope', '--json', ...args);
      const label = `${raw} ${args.join(' ') || '(default)'}`;
      assert.equal(r.status, 2, label);
      assert.equal(r.stdout, '', `${label} must not print JSON`);
      assert.match(r.stderr, new RegExp(`config must be a JSON object in ${realpathSync(dir)}/finalizzze.config.json`));
      assert.doesNotMatch(r.stderr, /\n\s+at /, `${label} must not print a stack`);
    }
  }
});

test('scope on an empty tree with no ignorePaths is complete with no files', () => {
  const dir = tmp();
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.complete, true);
  assert.deepEqual(s.files, []);
  assert.equal(s.ignored, 0);
});

test('scope reports exhaustion on the base-is-HEAD branch too', () => {
  const dir = tmp();
  git(dir, 'init', '-b', 'main');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  write(join(dir, 'only.txt'), 'only\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'one');
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['**'] }));
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.complete, false);
  assert.deepEqual(s.files, []);
  assert.ok(s.ignored > 0);
});

test('scope reports exhaustion when there is no merge base', () => {
  const dir = tmp();
  git(dir, 'init', '-b', 'trunk');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  write(join(dir, 'only.txt'), 'only\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-m', 'one');
  write(join(dir, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['**'] }));
  const r = cli(dir, 'scope', '--json');
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(r.stdout);
  assert.equal(s.complete, false);
  assert.deepEqual(s.files, []);
  assert.ok(s.ignored > 0);
});