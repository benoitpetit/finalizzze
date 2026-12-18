import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SCRIPT = join(ROOT, 'scripts/release-check.mjs');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

test('accepts the tag matching package.json and the CHANGELOG', () => {
  const r = run(`v${pkg.version}`);
  assert.equal(r.status, 0, r.stderr);
});

test('rejects a mismatched tag and a version without a CHANGELOG section', () => {
  let r = run('v9.9.9');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not match/);
  assert.match(r.stderr, /CHANGELOG/);

  r = run('not-a-tag');
  assert.equal(r.status, 1);
});

test('a missing tag is a usage error', () => {
  assert.equal(run().status, 2);
});
