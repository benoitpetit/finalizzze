import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { changelogNotes } from '../scripts/changelog-notes.mjs';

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

test('changelog notes keep the whole section, trailing blanks trimmed', () => {
  const sample = '# Changelog\n\n## [2.0.0] - 2026-01-01\n\n### Fixed\n\n- first\n- last bullet\n\n\n## [1.0.0] - 2025-01-01\n\n- old\n';
  assert.equal(changelogNotes('2.0.0', sample), '### Fixed\n\n- first\n- last bullet');
  assert.equal(changelogNotes('9.9.9', sample), null);
  assert.ok(changelogNotes(pkg.version, readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8')), 'the current version has notes');
});
