import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-report-'));
const write = (dir, name, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value));
};
const cmd = (o = {}) => ({ command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o });

test('report emits the machine report and appends the MD section', () => {
  const d = tmp();
  write(d, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(d, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(d, 'secrets.json', { schema: 1, ok: true, scanned: 3, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });

  const out = join(d, 'report.json');
  const md = join(d, 'FINALIZZZE-REPORT.md');
  writeFileSync(md, '# existing report\n');

  const r = spawnSync(process.execPath, [CLI, 'report', '--from', d, '--json-out', out, '--md-append', md], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);

  const rep = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rep.schema, 1);
  assert.equal(rep.verdict.status, 'READY');
  assert.equal(rep.checks.status, 'same');
  assert.equal(rep.secrets.tree.findings, 0);
  assert.equal(rep.secrets.history.findings, 0);
  assert.deepEqual(rep.quarantine.runs, []);
  assert.equal(rep.repo.branch, null, 'no git in the fixture');
  assert.match(rep.generatedAt, /^\d{4}-\d{2}-\d{2}T/);

  const mdContent = readFileSync(md, 'utf8');
  assert.match(mdContent, /^# existing report/);
  assert.match(mdContent, /## Verification \(machine\)/);
  assert.match(mdContent, /verdict: READY/);
  assert.ok(!readdirSync(d).some((n) => n.includes('.tmp-')), 'no temporary file is left behind');
});

test('report on an empty evidence directory is honest about missing data', () => {
  const d = tmp();
  const r = spawnSync(process.execPath, [CLI, 'report', '--from', d, '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout);
  assert.equal(rep.verdict.status, 'UNVERIFIED');
  assert.equal(rep.checks.status, 'missing');
  assert.equal(rep.secrets, null);
});

test('report flags a forged quarantine manifest as invalid', () => {
  const d = tmp();
  writeFileSync(join(d, 'a.txt'), 'a');
  const q = spawnSync(process.execPath, [CLI, 'quarantine', 'move', 'a.txt', '--reason', 'r', '--phase', 'clean', '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(q.status, 0, q.stderr);
  const moved = JSON.parse(q.stdout);
  const mpath = join(d, moved.manifestPath);
  const m = JSON.parse(readFileSync(mpath, 'utf8'));
  m.entries[0].originalPath = '../outside.txt';
  writeFileSync(mpath, JSON.stringify(m, null, 2));

  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });

  const r = spawnSync(process.execPath, [CLI, 'report', '--from', ev, '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout);
  assert.equal(rep.verdict.status, 'BLOCKED');
  assert.equal(rep.quarantine.runs.length, 1);
  assert.match(rep.quarantine.runs[0].error ?? '', /^invalid manifest:/);
});

test('report reads the repo of --from, not the invocation directory', () => {
  const d = tmp();
  // cwd is this git repository, but --from points elsewhere: no git there.
  const r = spawnSync(process.execPath, [CLI, 'report', '--from', d, '--json'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout);
  assert.equal(rep.repo.branch, null);
  assert.equal(rep.repo.head, null);
});

test('report survives a symlinked quarantine run directory and flags it', () => {
  const d = tmp();
  write(d, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(d, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(d, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });
  mkdirSync(join(d, 'quarantine'), { recursive: true });
  symlinkSync(join(d, 'missing-target'), join(d, 'quarantine', '2026-01-01T00-00-00-abcd'));
  const r = spawnSync(process.execPath, [CLI, 'report', '--from', d, '--json'], { cwd: d, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rep = JSON.parse(r.stdout);
  assert.equal(rep.quarantine.runs.length, 1);
  assert.match(rep.quarantine.runs[0].error ?? '', /symlink|invalid/);
  assert.equal(rep.verdict.status, 'BLOCKED');
});
