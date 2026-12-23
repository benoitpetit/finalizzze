import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-config-'));
const write = (dir, name, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), JSON.stringify(value));
};
const cli = (dir, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: 'utf8' });
const cmd = (o = {}) => ({ command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [], ...o });

test('config show merges the file with the defaults', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'quick', checks: ['npm test'] });
  const r = cli(d, 'config', 'show', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.config.profile, 'quick');
  assert.deepEqual(out.config.checks, ['npm test']);
  assert.equal(out.config.docsLanguage, null);
  assert.deepEqual(out.config.protectedPaths, []);
});

test('config validate rejects an unknown profile and warns on unknown keys', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'fast', nope: true });
  const r = cli(d, 'config', 'validate', '--json');
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.match(out.errors[0], /profile/);
  assert.match(out.warnings[0], /unknown key/);
});

test('config validate accepts a full valid config', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', {
    profile: 'strict',
    checks: ['npm test', { command: 'go test ./...', cwd: 'api' }],
    protectedPaths: ['docs/adr/**'],
    ignorePaths: [],
    docsLanguage: 'en',
  });
  const r = cli(d, 'config', 'validate');
  assert.equal(r.status, 0, r.stderr);
});

test('verdict reads the profile from the config when --profile is absent', () => {
  const d = tmp();
  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });

  let r = cli(d, 'verdict', '--from', '.finalizzze', '--json');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).status, 'READY');

  write(d, 'finalizzze.config.json', { profile: 'quick' });
  r = cli(d, 'verdict', '--from', '.finalizzze', '--json');
  assert.equal(JSON.parse(r.stdout).status, 'NO_REGRESSION', 'quick caps the verdict');
});

test('config: license is validated and a CLI flag beats the config profile', () => {
  const d = tmp();
  write(d, 'finalizzze.config.json', { profile: 'quick', license: 'MIT' });
  let r = cli(d, 'config', 'validate');
  assert.equal(r.status, 0, r.stderr);

  write(d, 'finalizzze.config.json', { license: 42 });
  r = cli(d, 'config', 'validate', '--json');
  assert.equal(r.status, 2);
  assert.match(JSON.parse(r.stdout).errors[0], /license/);

  write(d, 'finalizzze.config.json', { profile: 'quick' });
  const ev = join(d, '.finalizzze');
  write(ev, 'checks-current.json', { schema: 1, commands: [cmd()] });
  write(ev, 'checks-baseline.json', { schema: 1, commands: [cmd()] });
  write(ev, 'secrets.json', { schema: 1, ok: true, scanned: 1, skipped: 0, findings: [], coverage: 'complete', history: { truncated: false, findings: [], coverage: 'complete' } });
  r = cli(d, 'verdict', '--from', '.finalizzze', '--profile', 'strict', '--json');
  assert.equal(JSON.parse(r.stdout).status, 'READY', 'the CLI profile beats the config one');
});

test('config show surfaces an unreadable config file', () => {
  const d = tmp();
  writeFileSync(join(d, 'finalizzze.config.json'), '{not json');
  const r = cli(d, 'config', 'show', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid JSON/);
});
