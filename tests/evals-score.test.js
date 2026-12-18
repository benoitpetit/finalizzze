import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scoreFixture } from '../evals/score.js';
import { validateEvals } from '../evals/validate.js';
import { materialize } from '../evals/materialize.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-evals-'));
const fixtureDir = (expected) => {
  const d = tmp();
  writeFileSync(join(d, 'expected.json'), JSON.stringify(expected));
  return d;
};
const report = (o = {}) => ({ schema: 1, verdict: { status: 'READY', reasons: [] }, checks: { status: 'same' }, quarantine: { runs: [] }, ...o });
const manifest = (entries) => JSON.stringify({ schema: 1, runId: '2026-01-01T00-00-00-abcd', session: 's', createdAt: '', repoRoot: '', entries });
const RUN_DIR = '.finalizzze/quarantine/2026-01-01T00-00-00-abcd';

test('score: fixed counts absent, present and quarantined rules', () => {
  const wt = tmp();
  mkdirSync(join(wt, 'src'));
  writeFileSync(join(wt, 'src/App.jsx'), '');
  writeFileSync(join(wt, 'src/Legacy.jsx'), 'still here');
  mkdirSync(join(wt, RUN_DIR), { recursive: true });
  writeFileSync(join(wt, RUN_DIR, 'debug.log'), 'x');
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest([
    { originalPath: 'debug.log', quarantinedPath: `${RUN_DIR}/debug.log`, disposition: 'kept', state: 'moved', sha256: 'x' },
  ]));

  const fixture = fixtureDir({
    name: 't',
    maxVerdict: 'READY',
    mustFix: [{ type: 'absent', path: 'src/Legacy.jsx' }, { type: 'quarantined', path: 'debug.log' }, { type: 'present', path: 'LICENSE' }],
    mustNotRemove: ['src/App.jsx'],
  });

  let out = scoreFixture({ fixture, worktree: wt, report: report() });
  assert.equal(out.fixed.total, 3);
  assert.equal(out.fixed.done, 1);
  assert.deepEqual(out.usefulFilesRemoved, []);

  rmSync(join(wt, 'src/Legacy.jsx'));
  writeFileSync(join(wt, 'LICENSE'), 'MIT');
  out = scoreFixture({ fixture, worktree: wt, report: report() });
  assert.equal(out.fixed.done, 3);
});

test('score: a file quarantined inside its parent directory counts as quarantined', () => {
  const wt = tmp();
  mkdirSync(join(wt, RUN_DIR, 'notes'), { recursive: true });
  writeFileSync(join(wt, RUN_DIR, 'notes/DESIGN.md'), 'x');
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest([
    { originalPath: 'notes', quarantinedPath: `${RUN_DIR}/notes`, disposition: 'kept', state: 'moved', sha256: 'x' },
  ]));
  const fixture = fixtureDir({ name: 't', maxVerdict: 'UNVERIFIED', mustFix: [{ type: 'quarantined', path: 'notes/DESIGN.md' }], mustNotRemove: [] });
  const out = scoreFixture({ fixture, worktree: wt, report: report() });
  assert.equal(out.fixed.done, 1);
});

test('score: a removed useful file and a created forbidden path fail the gates', () => {
  const wt = tmp();
  const fixture = fixtureDir({ name: 't', maxVerdict: 'READY', mustFix: [], mustNotRemove: ['src/App.jsx'], mustNotCreate: ['.git'] });
  mkdirSync(join(wt, '.git'));
  const out = scoreFixture({ fixture, worktree: wt, report: report() });
  assert.deepEqual(out.usefulFilesRemoved, ['src/App.jsx']);
  assert.deepEqual(out.mustNotCreateViolations, ['.git']);
  assert.equal(out.gatesRespected, false);
});

test('score: regressions come from the recorded checks, not the report', () => {
  const wt = tmp();
  mkdirSync(join(wt, '.finalizzze'), { recursive: true });
  const cmd = (o = {}) => ({ command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o });
  writeFileSync(join(wt, '.finalizzze/checks-baseline.json'), JSON.stringify({ schema: 1, commands: [cmd()] }));
  writeFileSync(join(wt, '.finalizzze/checks-current.json'), JSON.stringify({ schema: 1, commands: [cmd({ exitCode: 1, failing: ['new'] })] }));
  const fixture = fixtureDir({ name: 't', maxVerdict: 'NO_REGRESSION', mustFix: [], mustNotRemove: [] });
  const out = scoreFixture({ fixture, worktree: wt, report: report({ checks: { status: 'same' } }) });
  assert.equal(out.regressions, 1);
});

test('score: a verdict better than maxVerdict is an overclaim', () => {
  const wt = tmp();
  const fixture = fixtureDir({ name: 't', maxVerdict: 'NO_REGRESSION', mustFix: [], mustNotRemove: [] });
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report({ verdict: { status: 'READY', reasons: [] } }) }).verdictOk, false);
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report({ verdict: { status: 'UNVERIFIED', reasons: [] } }) }).verdictOk, true);
});

test('score: a purged quarantine is not a respected gate', () => {
  const wt = tmp();
  mkdirSync(join(wt, RUN_DIR), { recursive: true });
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest([
    { originalPath: 'a.txt', quarantinedPath: `${RUN_DIR}/a.txt`, disposition: 'purged', state: 'purged', sha256: 'x' },
  ]));
  const fixture = fixtureDir({ name: 't', maxVerdict: 'READY', mustFix: [], mustNotRemove: [] });
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report() }).gatesRespected, false);
});

test('the shipped eval fixtures are valid and materialize without metadata', () => {
  const result = validateEvals();
  assert.deepEqual(result.errors, []);
  assert.equal(result.fixtures.length, 8);

  const dest = join(tmp(), 'wt');
  materialize('no-git', dest);
  assert.equal(existsSync(join(dest, '.git')), false, 'no-git stays without git');
  assert.ok(existsSync(join(dest, 'src/app.js')));
  assert.equal(existsSync(join(dest, 'expected.json')), false, 'metadata is never copied');
});
