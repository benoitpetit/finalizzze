import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.mjs');
const run = (...args) => spawnSync(process.execPath, [CLI, 'secret-scan', ...args], { encoding: 'utf8' });

// Fake secrets are assembled at runtime: an inline matching literal would
// make this repository flag its own tests.
const FAKE_GITHUB = 'ghp_' + 'a1B2c3D4'.repeat(5);
const FAKE_AWS = 'AKIA' + 'ABCDEFGHIJKLMNOP';

const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-secret-'));
const git = (dir, ...args) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

test('a clean tree has no findings and exits 0', () => {
  const d = tmp();
  writeFileSync(join(d, 'app.mjs'), 'console.log("hello");\n');
  const r = run('--path', d, '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.schema, 1);
  assert.equal(out.ok, true);
  assert.equal(out.findings.length, 0);
  assert.equal(out.scanned, 1);
});

test('a token is reported with a truncated preview, never in full', () => {
  const d = tmp();
  writeFileSync(join(d, 'config.js'), `const key = "${FAKE_GITHUB}";\n`);
  const r = run('--path', d, '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.findings.length, 1);
  assert.equal(out.findings[0].pattern, 'github-token');
  assert.equal(out.findings[0].file, 'config.js');
  assert.equal(out.findings[0].line, 1);
  assert.ok(out.findings[0].preview.endsWith('…'));
  assert.ok(!r.stdout.includes(FAKE_GITHUB), 'the full secret is never printed');
});

test('vendored trees and binary files are skipped', () => {
  const d = tmp();
  mkdirSync(join(d, 'node_modules/pkg'), { recursive: true });
  writeFileSync(join(d, 'node_modules/pkg/index.js'), `${FAKE_AWS}\n`);
  writeFileSync(join(d, 'logo.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from(FAKE_AWS)]));
  writeFileSync(join(d, 'ok.txt'), 'nothing to see\n');
  const out = JSON.parse(run('--path', d, '--json').stdout);
  assert.equal(out.findings.length, 0);
  assert.equal(out.scanned, 1);
  assert.equal(out.skipped, 1);
});

test('env files: tracked or unignored is a finding, ignored is not', () => {
  const d = tmp();
  git(d, 'init', '-q');
  writeFileSync(join(d, '.gitignore'), '.env\n');
  writeFileSync(join(d, '.env'), 'SECRET=hidden\n');
  writeFileSync(join(d, '.env.local'), 'OTHER=hidden\n');
  let out = JSON.parse(run('--path', d, '--json').stdout);
  assert.deepEqual(out.findings.map((f) => f.file), ['.env.local']);

  git(d, 'add', '-f', '.env');
  out = JSON.parse(run('--path', d, '--json').stdout);
  assert.deepEqual(out.findings.map((f) => f.file).sort(), ['.env', '.env.local']);
});

test('history: a token committed then removed is still reported', () => {
  const d = tmp();
  git(d, 'init', '-q');
  git(d, 'config', 'user.email', 'test@example.com');
  git(d, 'config', 'user.name', 'test');
  writeFileSync(join(d, 'config.js'), `const k = "${FAKE_GITHUB}";\n`);
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'add');
  writeFileSync(join(d, 'config.js'), 'const k = process.env.K;\n');
  git(d, 'commit', '-qam', 'remove');

  const r = run('--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.ok(out.history.findings.length >= 1);
  assert.equal(out.history.findings[0].pattern, 'github-token');
  assert.match(out.history.findings[0].commit, /^[0-9a-f]{7,40}$/);
  assert.equal(out.history.findings[0].file, 'config.js');
  assert.ok(!r.stdout.includes(FAKE_GITHUB), 'the full secret is never printed');
});

test('--history outside a git repository is a usage error', () => {
  const r = run('--path', tmp(), '--history', '--json');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not a git repository/);
});

const fakeTool = (name, body) => {
  const bin = mkdtempSync(join(tmpdir(), 'finalizzze-bin-'));
  writeFileSync(join(bin, name), body, { mode: 0o755 });
  return bin;
};
const runWithPath = (bin, ...args) =>
  spawnSync(process.execPath, [CLI, 'secret-scan', ...args], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
  });

test('history delegates to gitleaks when it is installed', () => {
  const d = tmp();
  git(d, 'init', '-q');
  git(d, 'config', 'user.email', 'test@example.com');
  git(d, 'config', 'user.name', 'test');
  writeFileSync(join(d, 'config.js'), 'const k = process.env.K;\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');

  const bin = fakeTool('gitleaks', `#!/usr/bin/env bash
while [ $# -gt 0 ]; do case "$1" in -r|--report-path) shift; out=$1 ;; esac; shift; done
printf '%s' '[{"RuleID":"github-token","File":"config.js","StartLine":1,"Secret":"fake-secret-value","Commit":"deadbeef"}]' > "$out"
exit 1
`);
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.history.tool, 'gitleaks');
  assert.equal(out.history.findings[0].pattern, 'github-token');
  assert.equal(out.history.findings[0].preview, 'fake-s…');
});

test('history falls back to the builtin scan when the tool fails', () => {
  const d = tmp();
  git(d, 'init', '-q');
  git(d, 'config', 'user.email', 'test@example.com');
  git(d, 'config', 'user.name', 'test');
  writeFileSync(join(d, 'config.js'), `const k = "${FAKE_GITHUB}";\n`);
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');

  const bin = fakeTool('gitleaks', '#!/usr/bin/env bash\nexit 2\n');
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.history.tool, 'builtin');
  assert.match(out.history.note, /gitleaks failed/);
  assert.ok(out.history.findings.length >= 1, 'the builtin scan still finds the token');
});

test('ignorePaths from the config are skipped', () => {
  const d = tmp();
  writeFileSync(join(d, 'finalizzze.config.json'), JSON.stringify({ ignorePaths: ['fixtures/**'] }));
  mkdirSync(join(d, 'fixtures/nested'), { recursive: true });
  writeFileSync(join(d, 'fixtures/nested/fake.js'), `const k = "${FAKE_GITHUB}";\n`);
  writeFileSync(join(d, 'real.js'), `const k = "${FAKE_AWS}";\n`);
  const out = JSON.parse(run('--path', d, '--json').stdout);
  assert.deepEqual(out.findings.map((f) => f.file), ['real.js']);
});

test('gitignored files are skipped by the tree scan', () => {
  const d = tmp();
  git(d, 'init', '-q');
  writeFileSync(join(d, '.gitignore'), 'local/\n');
  mkdirSync(join(d, 'local'), { recursive: true });
  writeFileSync(join(d, 'local/fixture.js'), `const k = "${FAKE_AWS}";\n`);
  writeFileSync(join(d, 'app.js'), 'const clean = true;\n');
  const out = JSON.parse(run('--path', d, '--json').stdout);
  assert.equal(out.findings.length, 0);
  assert.equal(out.scanned, 2, 'only .gitignore and app.js are scanned');
});
