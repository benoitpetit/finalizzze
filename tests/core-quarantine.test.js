import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync, symlinkSync, readlinkSync, lstatSync, realpathSync, renameSync } from 'node:fs';
import * as quarantineCore from '../skills/finalizzze/core/lib/quarantine.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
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
  assert.equal(m.repoRoot, realpathSync(d), 'the repo root is the physical path (macOS /var -> /private/var)');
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

test('restore refuses a collision, then --suffix and --force put the file back', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'original a');
  const runA = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  writeFileSync(join(d, 'a.txt'), 'new work');
  let r = run(d, 'restore', 'a.txt', '--run', runA.runId, '--json');
  assert.equal(r.status, 1);
  assert.equal(readFileSync(join(d, 'a.txt'), 'utf8'), 'new work', 'the collision is left untouched');

  r = run(d, 'restore', 'a.txt', '--run', runA.runId, '--suffix', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(d, 'a.txt.restored-1'), 'utf8'), 'original a');
  assert.equal(readFileSync(join(d, 'a.txt'), 'utf8'), 'new work');

  writeFileSync(join(d, 'b.txt'), 'original b');
  const runB = JSON.parse(run(d, 'move', 'b.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  writeFileSync(join(d, 'b.txt'), 'overwritten');
  r = run(d, 'restore', 'b.txt', '--run', runB.runId, '--force', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(d, 'b.txt'), 'utf8'), 'original b');
});

test('restore --all restores every kept entry', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  writeFileSync(join(d, 'b.txt'), 'b');
  run(d, 'move', 'a.txt', 'b.txt', '--reason', 'r', '--phase', 'clean');
  const r = run(d, 'restore', '--all', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(d, 'a.txt'), 'utf8'), 'a');
  assert.equal(readFileSync(join(d, 'b.txt'), 'utf8'), 'b');
});

test('reconcile finishes an interrupted move', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  const p = join(d, first.manifestPath);
  const m = JSON.parse(readFileSync(p, 'utf8'));
  m.entries[0].state = 'pending'; // as if interrupted after the disk move, before the manifest update
  writeFileSync(p, JSON.stringify(m));

  const r = run(d, 'reconcile', '--run', first.runId, '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).entries[0].state, 'moved');
});

test('purge requires --yes and keeps the manifest in the history', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  assert.equal(run(d, 'purge', '--run', first.runId).status, 2);

  const r = run(d, 'purge', '--run', first.runId, '--yes', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(d, '.finalizzze/quarantine', first.runId)));
  assert.ok(existsSync(join(d, '.finalizzze/quarantine/purged', `${first.runId}.json`)));
});

test('protectedPaths from the config are never quarantined', () => {
  const d = tmp();
  writeFileSync(join(d, 'finalizzze.config.json'), JSON.stringify({ protectedPaths: ['keep/**'] }));
  mkdirSync(join(d, 'keep'), { recursive: true });
  writeFileSync(join(d, 'keep/important.md'), 'x');
  writeFileSync(join(d, 'junk.log'), 'x');

  const r = run(d, 'move', 'keep/important.md', '--reason', 'r', '--phase', 'clean', '--json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /protected/);
  assert.ok(existsSync(join(d, 'keep/important.md')), 'the protected file stays');
  assert.equal(run(d, 'move', 'junk.log', '--reason', 'r', '--phase', 'clean').status, 0);
});

test('a symlink is quarantined, verified and restored as a symlink', () => {
  const d = tmp();
  writeFileSync(join(d, 'real.txt'), 'content');
  symlinkSync('real.txt', join(d, 'link.txt'));

  const first = JSON.parse(run(d, 'move', 'link.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  assert.match(first.entries[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(run(d, 'verify', '--json').status, 0, 'a dangling link in quarantine is not missing');

  const r = run(d, 'restore', 'link.txt', '--run', first.runId, '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(lstatSync(join(d, 'link.txt')).isSymbolicLink());
  assert.equal(readlinkSync(join(d, 'link.txt')), 'real.txt');
});

test('restore sees a dangling symlink as a collision', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  symlinkSync('nowhere', join(d, 'a.txt'));

  const r = run(d, 'restore', 'a.txt', '--run', first.runId, '--json');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /destination exists/);
  assert.equal(readlinkSync(join(d, 'a.txt')), 'nowhere', 'the dangling link is untouched');

  const f = run(d, 'restore', 'a.txt', '--run', first.runId, '--force', '--json');
  assert.equal(f.status, 0, f.stderr);
  assert.equal(readFileSync(join(d, 'a.txt'), 'utf8'), 'a');
});

test('verify reports a pending entry', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const first = JSON.parse(run(d, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  const p = join(d, first.manifestPath);
  const m = JSON.parse(readFileSync(p, 'utf8'));
  m.entries[0].state = 'pending';
  writeFileSync(p, JSON.stringify(m));

  const r = run(d, 'verify', '--json');
  assert.equal(r.status, 1);
  assert.match(JSON.parse(r.stdout).issues[0].problem, /pending/);
});

// --- Forged manifests (P0-1): no path from a manifest may escape the repo ---

function forgeSetup(mutate) {
  const base = tmp();
  const repo = join(base, 'repo');
  mkdirSync(repo, { recursive: true });
  const outside = join(base, 'outside.txt');
  writeFileSync(outside, 'sentinel\n');
  writeFileSync(join(repo, 'payload.txt'), 'evil payload\n');
  const first = JSON.parse(run(repo, 'move', 'payload.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  const mpath = join(repo, first.manifestPath);
  const m = JSON.parse(readFileSync(mpath, 'utf8'));
  mutate(m, { base, repo, outside, runId: first.runId });
  writeFileSync(mpath, JSON.stringify(m, null, 2));
  return { base, repo, outside, runId: first.runId, manifestPath: mpath };
}
const assertSentinel = (p) => assert.equal(readFileSync(p, 'utf8'), 'sentinel\n', 'the file outside the repo is untouched');

test('validateManifest accepts a legitimate manifest and rejects forged fields', () => {
  const { validateManifest, RUN_ID_RE } = quarantineCore;
  assert.equal(typeof validateManifest, 'function');
  const d = tmp();
  const runId = '2026-01-01T00-00-00-abcd';
  const m = {
    schema: 1, runId, repoRoot: realpathSync(d),
    entries: [{ originalPath: 'src/a.txt', quarantinedPath: `.finalizzze/quarantine/${runId}/src/a.txt`, sha256: 'a'.repeat(64), state: 'moved' }],
  };
  assert.deepEqual(validateManifest(m, { repoRoot: d, runId }), { ok: true, errors: [] });
  const bad = (mut) => { const c = JSON.parse(JSON.stringify(m)); mut(c); return validateManifest(c, { repoRoot: d, runId }); };
  assert.equal(bad((c) => { c.schema = 2; }).ok, false);
  assert.equal(bad((c) => { c.runId = '../../x'; }).ok, false);
  assert.equal(bad((c) => { c.repoRoot = join(d, 'elsewhere'); }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = '../outside.txt'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = '/abs/outside.txt'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = '.git/config'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = '.finalizzze/state.json'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = 'a//b.txt'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].originalPath = './a.txt'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].quarantinedPath = '.finalizzze/quarantine/other/src/a.txt'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].sha256 = 'xyz'; }).ok, false);
  assert.equal(bad((c) => { c.entries[0].state = 'lost'; }).ok, false);
  assert.equal(bad((c) => { c.entries.push({ ...c.entries[0] }); }).ok, false);
  assert.equal(validateManifest(null).ok, false);
  assert.equal(validateManifest({}).ok, false);
  assert.ok(RUN_ID_RE.test(runId));
  assert.ok(!RUN_ID_RE.test('../../x'));
});

test('a forged manifest cannot drive restore/purge/verify/reconcile outside the repo', () => {
  const s = forgeSetup((m) => { m.entries[0].originalPath = '../outside.txt'; });

  let r = run(s.repo, 'restore', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);

  r = run(s.repo, 'verify', '--json');
  assert.equal(r.status, 1);
  assert.match(JSON.parse(r.stdout).issues.map((i) => i.problem).join('; '), /invalid manifest/);

  r = run(s.repo, 'reconcile', '--run', s.runId, '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);

  r = run(s.repo, 'purge', '--run', s.runId, '--yes', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.ok(existsSync(join(s.repo, '.finalizzze/quarantine', s.runId)), 'the run is not purged');
  assertSentinel(s.outside);
});

test('a forged absolute originalPath is refused on restore', () => {
  const s = forgeSetup((m, { outside }) => { m.entries[0].originalPath = outside; });
  const r = run(s.repo, 'restore', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);
});

test('a manifest whose runId or repoRoot does not match is refused on restore', () => {
  let s = forgeSetup((m) => { m.runId = '2099-01-01T00-00-00-dead'; });
  let r = run(s.repo, 'restore', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);

  s = forgeSetup((m, { base }) => { m.repoRoot = base; });
  r = run(s.repo, 'restore', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);
});

test('a traversing --run is refused before any manifest is read', () => {
  const s = forgeSetup((m) => { m.entries[0].originalPath = '../outside.txt'; });
  mkdirSync(join(s.repo, 'x'), { recursive: true });
  writeFileSync(join(s.repo, 'x', 'manifest.json'), readFileSync(s.manifestPath, 'utf8'));
  const r = run(s.repo, 'restore', '--run', '../../x', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assertSentinel(s.outside);
});

test('restore refuses a destination reached through a symlinked directory', () => {
  const base = tmp();
  const repo = join(base, 'repo');
  const outsideDir = join(base, 'outside-dir');
  mkdirSync(join(repo, 'realdir'), { recursive: true });
  mkdirSync(outsideDir, { recursive: true });
  writeFileSync(join(repo, 'realdir/outside.txt'), 'evil payload\n');
  writeFileSync(join(outsideDir, 'outside.txt'), 'sentinel\n');
  const first = JSON.parse(run(repo, 'move', 'realdir/outside.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  symlinkSync(outsideDir, join(repo, 'linkdir'));

  const mpath = join(repo, first.manifestPath);
  const m = JSON.parse(readFileSync(mpath, 'utf8'));
  m.entries[0].originalPath = 'linkdir/outside.txt';
  m.entries[0].quarantinedPath = `.finalizzze/quarantine/${first.runId}/linkdir/outside.txt`;
  writeFileSync(mpath, JSON.stringify(m, null, 2));
  mkdirSync(join(repo, `.finalizzze/quarantine/${first.runId}/linkdir`), { recursive: true });
  renameSync(join(repo, `.finalizzze/quarantine/${first.runId}/realdir/outside.txt`), join(repo, m.entries[0].quarantinedPath));

  const r = run(repo, 'restore', '--all', '--force', '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.equal(readFileSync(join(outsideDir, 'outside.txt'), 'utf8'), 'sentinel\n');
});

test('move into an existing forged run is refused before writing anything', () => {
  const s = forgeSetup((m, { base }) => { m.repoRoot = base; });
  const before = readFileSync(s.manifestPath, 'utf8');
  writeFileSync(join(s.repo, 'c.txt'), 'c');
  const r = run(s.repo, 'move', 'c.txt', '--reason', 'r', '--phase', 'clean', '--run', s.runId, '--json');
  assert.notEqual(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.equal(readFileSync(join(s.repo, 'c.txt'), 'utf8'), 'c');
  assert.equal(readFileSync(s.manifestPath, 'utf8'), before, 'the manifest is untouched');
});

test('list does not crash on a manifest without sha256 and reports it invalid', () => {
  const s = forgeSetup((m) => { delete m.entries[0].sha256; });
  const r = run(s.repo, 'list', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.runs.length, 0);
  assert.equal(out.invalid.length, 1);
  assert.match(out.invalid[0].errors.join('; '), /sha256/);
});

test('restore --force replaces a symlink itself, never its target', () => {
  const base = tmp();
  const repo = join(base, 'repo');
  mkdirSync(repo, { recursive: true });
  const outside = join(base, 'outside.txt');
  writeFileSync(outside, 'sentinel\n');
  writeFileSync(join(repo, 'a.txt'), 'original a\n');
  const first = JSON.parse(run(repo, 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json').stdout);
  symlinkSync(outside, join(repo, 'a.txt'));

  const r = run(repo, 'restore', 'a.txt', '--run', first.runId, '--force', '--json');
  assert.equal(r.status, 0, r.stderr);
  assertSentinel(outside);
  assert.ok(!lstatSync(join(repo, 'a.txt')).isSymbolicLink(), 'the link was replaced, not followed');
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'original a\n');
});
