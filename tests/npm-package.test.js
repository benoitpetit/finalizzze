import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BIN = join(ROOT, 'bin/finalizzze.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-npm-'));
const runBin = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });

test('the bin installs the skills as copies (never links into the npx cache)', () => {
  const d = tmp();
  const r = runBin('--dest', d);
  assert.equal(r.status, 0, r.stderr);
  const skills = readdirSync(d);
  assert.ok(skills.includes('finalizzze'));
  for (const s of skills) assert.ok(lstatSync(join(d, s)).isDirectory(), `${s} must be a real directory`);
});

test('the bin passes --bundle through without forcing --copy', () => {
  const out = join(tmp(), 'out');
  const r = runBin('--bundle', out);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(out, 'finalizzze-plugin.zip')));
});

test('npm pack ships the skills, the core and the bin - never tests or evals', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  // npm 10 prints an array; npm 12+ prints an object keyed by package name.
  const pack = JSON.parse(r.stdout);
  const info = Array.isArray(pack) ? pack[0] : Object.values(pack)[0];
  const files = info.files.map((f) => f.path);
  for (const expected of ['bin/finalizzze.js', 'skills/finalizzze/SKILL.md', 'skills/finalizzze/core/cli.js', 'skills/finalizzze/core/package.json', 'scripts/install.sh']) {
    assert.ok(files.includes(expected), `${expected} missing from the package`);
  }
  assert.ok(!files.some((f) => f.startsWith('tests/')), 'tests are not shipped');
  assert.ok(!files.some((f) => f.startsWith('evals/')), 'evals are not shipped');
  assert.ok(!files.some((f) => f.startsWith('.github/')), 'workflows are not shipped');
});
