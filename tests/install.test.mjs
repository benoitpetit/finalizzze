import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, lstatSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/install.sh');
const SKILLS = readdirSync(join(ROOT, 'skills'));

const dest = () => mkdtempSync(join(tmpdir(), 'finalizzze-install-'));
const install = (args) => spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8' });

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
