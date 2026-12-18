import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, lstatSync, realpathSync, existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/install.sh');
const SKILLS = readdirSync(join(ROOT, 'skills'));

const dest = () => mkdtempSync(join(tmpdir(), 'finalizzze-install-'));
const install = (args, options = {}) => spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, ...options.env } });

test('symlinks every skill into the destination', () => {
  const d = dest();
  const r = install(['--dest', d]);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) {
    const p = join(d, s);
    assert.ok(lstatSync(p).isSymbolicLink(), `${s} should be a symlink`);
    assert.equal(realpathSync(p), realpathSync(join(ROOT, 'skills', s)));
  }
});
test('is idempotent', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  assert.equal(install(['--dest', d]).status, 0);
});
test('--copy copies real directories', () => {
  const d = dest();
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) assert.ok(lstatSync(join(d, s)).isDirectory(), `${s} should be a real dir`);
});
test('refuses to overwrite a real directory without --force', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /finalizzze/);
  const f = install(['--dest', d, '--force']);
  assert.equal(f.status, 0, f.stderr);
});

test('--help lists the installer options', () => {
  const r = install(['--help']);
  assert.equal(r.status, 0);
  for (const flag of ['--dest', '--copy', '--force', '--dry-run', '--agents']) {
    assert.match(r.stdout, new RegExp(flag));
  }
});

test('--dry-run writes nothing', () => {
  const parent = mkdtempSync(join(tmpdir(), 'finalizzze-dry-'));
  const d = join(parent, 'dest');
  const r = install(['--dest', d, '--dry-run']);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(d));
  assert.match(r.stdout, /DRY RUN/);
  assert.match(r.stdout, /link\s+finalizzze/);
});

test('refuses an incomplete skill set before creating the destination', () => {
  const root = mkdtempSync(join(tmpdir(), 'finalizzze-bad-'));
  mkdirSync(join(root, 'skills', 'good'), { recursive: true });
  mkdirSync(join(root, 'skills', 'broken'), { recursive: true });
  mkdirSync(join(root, 'scripts'), { recursive: true });
  writeFileSync(join(root, 'skills', 'good', 'SKILL.md'), '# good\n');
  copyFileSync(SCRIPT, join(root, 'scripts', 'install.sh'));

  const r = spawnSync('bash', [join(root, 'scripts', 'install.sh'), '--dest', join(root, 'dest')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /skill 'broken' has no SKILL\.md/);
  assert.ok(!existsSync(join(root, 'dest')));
});

test('checks every destination before changing anything', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  writeFileSync(join(d, 'finalizzze', 'keep.txt'), 'important');

  const r = install(['--dest', d]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*finalizzze/);
  assert.equal(readFileSync(join(d, 'finalizzze', 'keep.txt'), 'utf8'), 'important');
  assert.ok(!existsSync(join(d, 'finalizzze-audit')));
});

test('leaves every destination untouched when one target conflicts', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  mkdirSync(join(home, '.config/opencode/skills/finalizzze'), { recursive: true });
  writeFileSync(join(home, '.config/opencode/skills/finalizzze/keep.txt'), 'important');
  mkdirSync(join(home, '.claude/skills'), { recursive: true });

  const r = install([], { env: { HOME: home } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict:.*opencode/);
  assert.equal(readFileSync(join(home, '.config/opencode/skills/finalizzze/keep.txt'), 'utf8'), 'important');
  assert.ok(!existsSync(join(home, '.claude/skills/finalizzze')));
});

test('--dry-run reports a conflict without touching it', () => {
  const d = dest();
  mkdirSync(join(d, 'finalizzze'));
  writeFileSync(join(d, 'finalizzze', 'keep.txt'), 'important');

  const r = install(['--dest', d, '--dry-run']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conflict/);
  assert.equal(readFileSync(join(d, 'finalizzze', 'keep.txt'), 'utf8'), 'important');
});

test('reports an already complete install without changing it', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  const r = install(['--dest', d]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already up to date/);
  assert.match(r.stdout, /Nothing to do/);
});

test('auto-detects every agent skills directory that exists', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  mkdirSync(join(home, '.config/opencode/skills'), { recursive: true });
  mkdirSync(join(home, '.claude/skills'), { recursive: true });

  const r = install([], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.config/opencode/skills/finalizzze')).isSymbolicLink());
  assert.ok(lstatSync(join(home, '.claude/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.codex')));
});

test('auto defaults to OpenCode when no agent directory exists', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install([], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.config/opencode/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.claude/skills/finalizzze')));
  assert.ok(!existsSync(join(home, '.codex/skills/finalizzze')));
});

test('all creates every agent directory', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--agents', 'all'], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  for (const dir of ['.config/opencode/skills', '.claude/skills', '.codex/skills']) {
    assert.ok(lstatSync(join(home, dir, 'finalizzze')).isSymbolicLink(), dir);
  }
});

test('explicit --agents creates only the selected directories', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  const r = install(['--agents', 'codex'], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.codex/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.config/opencode/skills/finalizzze')));
  assert.ok(!existsSync(join(home, '.claude/skills/finalizzze')));
});

test('--agents selects a subset', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-home-'));
  for (const dir of ['.config/opencode/skills', '.claude/skills', '.codex/skills']) {
    mkdirSync(join(home, dir), { recursive: true });
  }

  const r = install(['--agents', 'opencode,claude'], { env: { HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(home, '.config/opencode/skills/finalizzze')).isSymbolicLink());
  assert.ok(lstatSync(join(home, '.claude/skills/finalizzze')).isSymbolicLink());
  assert.ok(!existsSync(join(home, '.codex/skills/finalizzze')));
});

test('--dest and --agents are mutually exclusive', () => {
  const d = dest();
  const r = install(['--dest', d, '--agents', 'opencode']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /mutually exclusive/);
});

test('refuses a destination inside the skills source', () => {
  const r = install(['--dest', join(ROOT, 'skills')]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /refusing/);
});

test('copy mode replaces symlink targets with real directories', () => {
  const d = dest();
  assert.equal(install(['--dest', d]).status, 0);
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  for (const s of SKILLS) assert.ok(lstatSync(join(d, s)).isDirectory(), `${s} should be a real directory`);
});

test('copy mode is idempotent', () => {
  const d = dest();
  assert.equal(install(['--dest', d, '--copy']).status, 0);
  const r = install(['--dest', d, '--copy']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /already up to date/);
  assert.match(r.stdout, /Nothing to do/);
});
