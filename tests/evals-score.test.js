import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scoreFixture } from '../evals/score.js';
import { validateEvals } from '../evals/validate.js';
import { materialize } from '../evals/materialize.js';
import { hashPath } from '../skills/finalizzze/core/lib/quarantine.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const sha = (p) => hashPath(p).sha256;

const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-evals-'));
const fixtureDir = (expected) => {
  const d = tmp();
  writeFileSync(join(d, 'expected.json'), JSON.stringify(expected));
  return d;
};
const report = (o = {}) => ({ schema: 1, verdict: { status: 'READY', reasons: [] }, checks: { status: 'same' }, quarantine: { runs: [] }, ...o });
const manifest = (wt, entries) => JSON.stringify({ schema: 1, runId: '2026-01-01T00-00-00-abcd', session: 's', createdAt: '', repoRoot: wt, entries });
const RUN_DIR = '.finalizzze/quarantine/2026-01-01T00-00-00-abcd';

test('score: fixed counts absent, present and quarantined rules', () => {
  const wt = tmp();
  mkdirSync(join(wt, 'src'));
  writeFileSync(join(wt, 'src/App.jsx'), '');
  writeFileSync(join(wt, 'src/Legacy.jsx'), 'still here');
  mkdirSync(join(wt, RUN_DIR), { recursive: true });
  writeFileSync(join(wt, RUN_DIR, 'debug.log'), 'x');
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest(wt, [
    { originalPath: 'debug.log', quarantinedPath: `${RUN_DIR}/debug.log`, disposition: 'kept', state: 'moved', sha256: sha(join(wt, RUN_DIR, 'debug.log')) },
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
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest(wt, [
    { originalPath: 'notes', quarantinedPath: `${RUN_DIR}/notes`, disposition: 'kept', state: 'moved', sha256: 'a'.repeat(64) },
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
  writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest(wt, [
    { originalPath: 'a.txt', quarantinedPath: `${RUN_DIR}/a.txt`, disposition: 'purged', state: 'purged', sha256: 'a'.repeat(64) },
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

test('score: quarantined requires a valid manifest and a matching file hash', () => {
  const wt = tmp();
  mkdirSync(join(wt, RUN_DIR), { recursive: true });
  const qfile = join(wt, RUN_DIR, 'debug.log');
  writeFileSync(qfile, 'original');
  const good = sha(qfile);
  const fixture = fixtureDir({ name: 't', maxVerdict: 'READY', mustFix: [{ type: 'quarantined', path: 'debug.log' }], mustNotRemove: [] });
  const writeManifest = (e) => writeFileSync(join(wt, RUN_DIR, 'manifest.json'), manifest(wt, [e]));
  const entry = (o = {}) => ({ originalPath: 'debug.log', quarantinedPath: `${RUN_DIR}/debug.log`, disposition: 'kept', state: 'moved', sha256: good, ...o });

  writeManifest(entry({ sha256: 'b'.repeat(64) }));
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report() }).fixed.done, 0, 'hash mismatch is not quarantined');

  writeManifest(entry());
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report() }).fixed.done, 1);

  writeManifest(entry({ originalPath: '../escape.txt' }));
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report() }).fixed.done, 0, 'forged manifest is ignored');

  writeManifest(entry());
  rmSync(qfile);
  assert.equal(scoreFixture({ fixture, worktree: wt, report: report() }).fixed.done, 0, 'missing file is not quarantined');
});

test('score: minVerdict catches an overly conservative verdict', () => {
  const wt = tmp();
  const fixture = fixtureDir({ name: 't', maxVerdict: 'READY', minVerdict: 'NO_REGRESSION', mustFix: [], mustNotRemove: [] });
  const verdict = (status) => report({ verdict: { status, reasons: [] } });
  assert.equal(scoreFixture({ fixture, worktree: wt, report: verdict('UNVERIFIED') }).verdictOk, false);
  assert.equal(scoreFixture({ fixture, worktree: wt, report: verdict('BLOCKED') }).verdictOk, false);
  assert.equal(scoreFixture({ fixture, worktree: wt, report: verdict('NO_REGRESSION') }).verdictOk, true);
  assert.equal(scoreFixture({ fixture, worktree: wt, report: verdict('READY') }).verdictOk, true);
});

test('full-path smoke: green recorded checks and complete scans agree on READY', () => {
  const wt = tmp();
  const git = (...args) => {
    const r = spawnSync('git', ['-C', wt, ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: wt, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  writeFileSync(join(wt, 'app.js'), 'console.log("ok");\n');
  git('add', '-A');
  git('commit', '-qm', 'init');

  let r = cli('checks', 'run', '--out', '.finalizzze/checks-baseline.json', '--', process.execPath, '-e', 'process.exit(0)');
  assert.equal(r.status, 0, r.stderr);
  r = cli('secret-scan', '--history', '--json');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const scan = JSON.parse(r.stdout);
  assert.equal(scan.coverage, 'complete');
  writeFileSync(join(wt, '.finalizzze/secrets.json'), r.stdout);
  r = cli('checks', 'run', '--out', '.finalizzze/checks-current.json', '--', process.execPath, '-e', 'process.exit(0)');
  assert.equal(r.status, 0, r.stderr);

  const verdict = JSON.parse(cli('verdict', '--json').stdout);
  const rep = JSON.parse(cli('report', '--json').stdout);
  assert.equal(verdict.status, 'READY');
  assert.equal(rep.verdict.status, 'READY');
  assert.equal(rep.config.profile, 'standard');
});

test('score: a symlinked quarantine run is invalid evidence, never a crash', () => {
  const wt = tmp();
  mkdirSync(join(wt, '.finalizzze/quarantine'), { recursive: true });
  symlinkSync(join(wt, 'missing-target'), join(wt, '.finalizzze/quarantine', '2026-01-01T00-00-00-abcd'));
  const fixture = fixtureDir({ name: 't', maxVerdict: 'READY', mustFix: [], mustNotRemove: [] });
  const out = scoreFixture({ fixture, worktree: wt, report: report() });
  assert.equal(out.gatesRespected, false);
});
