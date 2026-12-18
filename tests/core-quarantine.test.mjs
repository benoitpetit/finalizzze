import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.mjs');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-q-'));
const run = (dir, ...args) => spawnSync(process.execPath, [CLI, 'quarantine', ...args], { cwd: dir, encoding: 'utf8' });
const RUN_ID = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;

test('move records every file in manifest.json and MANIFEST.md', () => {
  const d = tmp();
  mkdirSync(join(d, 'src'), { recursive: true });
  writeFileSync(join(d, 'src/old file é.js'), 'dead code\n');
  writeFileSync(join(d, 'debug.log'), 'log\n');

  const r = run(d, 'move', 'src/old file é.js', 'debug.log', '--reason', 'dead code', '--phase', 'code', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.match(out.runId, RUN_ID);

  const m = JSON.parse(readFileSync(join(d, out.manifestPath), 'utf8'));
  assert.equal(m.schema, 1);
  assert.equal(m.runId, out.runId);
  assert.match(m.session, /^[0-9a-f-]{36}$/);
  assert.equal(m.repoRoot, d);
  assert.equal(m.entries.length, 2);

  const e = m.entries.find((x) => x.originalPath === 'src/old file é.js');
  assert.equal(e.quarantinedPath, `.finalizzze/quarantine/${out.runId}/src/old file é.js`);
  assert.match(e.sha256, /^[0-9a-f]{64}$/);
  assert.equal(e.state, 'moved');
  assert.equal(e.disposition, 'kept');
  assert.equal(e.reason, 'dead code');
  assert.equal(e.phase, 'code');
  assert.ok(existsSync(join(d, e.quarantinedPath)));
  assert.ok(!existsSync(join(d, 'src/old file é.js')));

  const md = readFileSync(join(d, '.finalizzze/quarantine', out.runId, 'MANIFEST.md'), 'utf8');
  assert.match(md, /src\/old file é\.js/);
  assert.match(md, /debug\.log/);
});

test('--run appends to an existing manifest', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  writeFileSync(join(d, 'b.txt'), 'b');
  const r = run(d, 'move', 'b.txt', '--reason', 'r', '--phase', 'clean', '--run', first.runId, '--json');
  assert.equal(r.status, 0, r.stderr);
  const m = JSON.parse(readFileSync(join(d, first.manifestPath), 'utf8'));
  assert.equal(m.entries.length, 2);
});

test('moving the same path twice in one run is refused', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  writeFileSync(join(d, 'a.txt'), 'a again');
  const r = run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--run', first.runId, '--json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /already quarantined/);
});

test('move requires --reason and --phase', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  assert.equal(run(d, 'move', 'a.txt').status, 2);
});

test('list shows every run', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean');
  const r = run(d, 'list', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.runs.length, 1);
  assert.equal(out.runs[0].entries.length, 1);
});

test('verify passes on an intact quarantine and detects a tampered file', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  assert.equal(run(d, 'verify', '--json').status, 0);

  appendFileSync(join(d, first.entries[0].quarantinedPath), 'tampered');
  const r = run(d, 'verify', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.issues[0].problem, 'sha256 mismatch');
});
