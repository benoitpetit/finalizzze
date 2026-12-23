import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, chmodSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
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
  writeFileSync(join(d, 'app.js'), 'console.log("hello");\n');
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

// --- Coverage and fail-closed guarantees (P0-2, P0-3, P0-4) ---

test('--path must be a directory, not a regular file', () => {
  const d = tmp();
  writeFileSync(join(d, 'file.txt'), 'x');
  const r = run('--path', join(d, 'file.txt'), '--json');
  assert.equal(r.status, 2, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stderr, /must be a directory/);
});

test('a clean scan reports complete coverage', () => {
  const d = tmp();
  writeFileSync(join(d, 'app.js'), 'console.log("hello");\n');
  const out = JSON.parse(run('--path', d, '--json').stdout);
  assert.equal(out.coverage, 'complete');
  assert.equal(out.ok, true);
});

test('a file over the size limit makes the coverage partial, never clean', () => {
  const d = tmp();
  const big = Buffer.concat([Buffer.alloc(10 * 1024 * 1024 + 64, 'a'), Buffer.from(`\n${FAKE_GITHUB}\n`)]);
  writeFileSync(join(d, 'big.txt'), big);
  const r = run('--path', d, '--json');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.coverage, 'partial');
  assert.ok(out.coverageReasons.some((x) => x.startsWith('oversized:big.txt')), JSON.stringify(out.coverageReasons));
});

test('an unreadable directory makes the coverage partial', { skip: process.getuid?.() === 0 }, () => {
  const d = tmp();
  mkdirSync(join(d, 'locked'), { recursive: true });
  writeFileSync(join(d, 'locked/hidden.js'), `const k = "${FAKE_GITHUB}";\n`);
  chmodSync(join(d, 'locked'), 0o000);
  try {
    const r = run('--path', d, '--json');
    assert.equal(r.status, 1, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.equal(out.coverage, 'partial');
    assert.ok(out.coverageReasons.some((x) => x === 'unreadable-dir:locked'), JSON.stringify(out.coverageReasons));
  } finally {
    chmodSync(join(d, 'locked'), 0o755);
  }
});

test('a symlink in the tree makes the coverage partial', () => {
  const d = tmp();
  writeFileSync(join(d, 'real.txt'), 'clean\n');
  symlinkSync(join(d, 'real.txt'), join(d, 'link.txt'));
  const r = run('--path', d, '--json');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.coverage, 'partial');
  assert.ok(out.coverageReasons.some((x) => x.startsWith('symlink:link.txt')), JSON.stringify(out.coverageReasons));
});

test('history in a shallow clone is partial and never clean', () => {
  const origin = tmp();
  git(origin, 'init', '-q');
  git(origin, 'config', 'user.email', 'test@example.com');
  git(origin, 'config', 'user.name', 'test');
  writeFileSync(join(origin, 'config.js'), `const k = "${FAKE_GITHUB}";\n`);
  git(origin, 'add', '-A');
  git(origin, 'commit', '-qm', 'add');
  writeFileSync(join(origin, 'config.js'), 'const k = process.env.K;\n');
  git(origin, 'commit', '-qam', 'remove');

  const clone = join(tmp(), 'shallow');
  const c = spawnSync('git', ['clone', '-q', '--depth=1', `file://${origin}`, clone], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr);
  const r = run('--path', clone, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.history.shallow, true);
  assert.equal(out.history.coverage, 'partial');
  assert.ok(out.history.incompleteReasons.includes('shallow-history'));
  assert.equal(out.coverage, 'partial');
});

const initCleanRepo = () => {
  const d = tmp();
  git(d, 'init', '-q');
  git(d, 'config', 'user.email', 'test@example.com');
  git(d, 'config', 'user.name', 'test');
  writeFileSync(join(d, 'app.js'), 'const ok = true;\n');
  git(d, 'add', '-A');
  git(d, 'commit', '-qm', 'init');
  return d;
};

test('gitleaks is called with the supported dir and git commands, never detect', () => {
  const d = initCleanRepo();
  const bin = mkdtempSync(join(tmpdir(), 'finalizzze-bin-'));
  const log = join(bin, 'calls.log');
  writeFileSync(
    join(bin, 'gitleaks'),
    `#!/usr/bin/env bash
if [ "$1" = "--version" ]; then echo v8.28.0; exit 0; fi
echo "$1" >> "${log}"
while [ $# -gt 0 ]; do case "$1" in -r|--report-path) shift; out=$1 ;; esac; shift; done
printf '%s' '[]' > "$out"
exit 0
`,
    { mode: 0o755 },
  );
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.equal(out.coverage, 'complete');
  assert.equal(out.history.tool, 'gitleaks');
  const calls = readFileSync(log, 'utf8').trim().split('\n');
  assert.ok(calls.includes('dir'), `tree scan must use gitleaks dir: ${calls}`);
  assert.ok(calls.includes('git'), `history scan must use gitleaks git: ${calls}`);
  assert.ok(!calls.includes('detect'), `deprecated detect must not be used: ${calls}`);
});

test('gitleaks exit 1 without a report is a failed proof, never clean', () => {
  const d = initCleanRepo();
  const bin = fakeTool('gitleaks', `#!/usr/bin/env bash
case "$1" in --version) exit 0 ;; esac
exit 1
`);
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.coverage, 'partial');
  assert.ok(out.coverageReasons.some((x) => String(x).includes('gitleaks')), JSON.stringify(out.coverageReasons));
  assert.equal(out.history.coverage, 'partial');
  assert.equal(out.history.tool, 'builtin');
  assert.match(out.history.note, /gitleaks failed/);
});

test('gitleaks invalid JSON report is a failed proof', () => {
  const d = initCleanRepo();
  const bin = fakeTool('gitleaks', `#!/usr/bin/env bash
case "$1" in --version) exit 0 ;; esac
while [ $# -gt 0 ]; do case "$1" in -r|--report-path) shift; out=$1 ;; esac; shift; done
printf '%s' '{not-json' > "$out"
exit 1
`);
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.history.coverage, 'partial');
  assert.equal(out.history.tool, 'builtin');
  assert.match(out.history.note, /invalid report/);
});

test('gitleaks report over the size limit is a failed proof', () => {
  const d = initCleanRepo();
  const bin = fakeTool('gitleaks', `#!/usr/bin/env bash
case "$1" in --version) exit 0 ;; esac
while [ $# -gt 0 ]; do case "$1" in -r|--report-path) shift; out=$1 ;; esac; shift; done
dd if=/dev/zero of="$out" bs=1 count=0 seek=70000000 2>/dev/null
exit 1
`);
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.history.tool, 'builtin');
  assert.match(out.history.note, /exceeds/);
});

test('gitleaks report with an incomplete entry is a failed proof', () => {
  const d = initCleanRepo();
  const bin = fakeTool('gitleaks', `#!/usr/bin/env bash
case "$1" in --version) exit 0 ;; esac
while [ $# -gt 0 ]; do case "$1" in -r|--report-path) shift; out=$1 ;; esac; shift; done
printf '%s' '[{"File":"app.js"}]' > "$out"
exit 0
`);
  const r = runWithPath(bin, '--path', d, '--json', '--history');
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.match(out.history.note, /incomplete/);
});
