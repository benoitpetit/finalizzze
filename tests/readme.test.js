import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const readme = read('README.md');
const installer = read('scripts/install.sh');
const skills = readdirSync(join(ROOT, 'skills'));

test('README client table matches the installer client registry', () => {
  const block = readme.match(/Supported clients:\n\n([\s\S]*?)\n\nAliases:/);
  assert.ok(block, 'client table not found');
  const documented = [...block[1].matchAll(/^\|\s*`([a-z][a-z0-9-]*)`\s*\|/gm)].map((m) => m[1]).sort();

  const isClientBody = installer.match(/is_client_name\(\) \{([\s\S]*?)\n\}/)[1];
  const returnLine = isClientBody.split('\n').find((line) => line.includes('return 0'));
  const implemented = returnLine.split(')')[0].trim().split('|').map((s) => s.trim()).sort();

  assert.deepEqual(documented, implemented);
  assert.equal(documented.length, 20);
});

test('README client paths match the installer --list output', () => {
  const home = mkdtempSync(join(tmpdir(), 'finalizzze-readme-'));
  const env = {
    ...process.env,
    HOME: home,
    HERMES_HOME: join(home, '.hermes'),
    CODEX_HOME: join(home, '.codex'),
    PI_CODING_AGENT_DIR: join(home, '.pi/agent'),
  };
  const r = spawnSync('bash', [join(ROOT, 'scripts/install.sh'), '--list'], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);

  const block = readme.match(/Supported clients:\n\n([\s\S]*?)\n\nAliases:/)[1];
  for (const line of block.split('\n')) {
    const cells = line.split('|').map((s) => s.trim()).filter(Boolean);
    if (cells.length !== 3 || !cells[0].startsWith('`')) continue;
    const client = cells[0].replace(/`/g, '');
    const pathCell = cells[2];
    const m = pathCell.match(/\(default `([^`]+)`\)/) ?? pathCell.match(/`([^`]+)`/);
    assert.ok(m, `no path in README row for ${client}`);
    const escaped = m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(r.stdout, new RegExp(`^\\s*${client}\\s+${escaped}\\s`, 'm'), `${client} path mismatch`);
  }
});

test('README options match the installer help and parser', () => {
  const block = readme.match(/Options:\n\n([\s\S]*?)\n\nThe installer/);
  assert.ok(block, 'options table not found');
  const documented = [...block[1].matchAll(/^\|\s*(`[^`]+`(?:\s*,\s*`[^`]+`)*)\s*\|/gm)]
    .flatMap((m) => [...m[1].matchAll(/`(--[a-z-]+)[^`]*`/g)].map((f) => f[1]));
  assert.ok(documented.includes('--dest'));
  assert.ok(documented.includes('--bundle'));

  const usageBody = installer.match(/usage\(\) \{([\s\S]*?)\n\}/)[1];
  for (const flag of new Set(documented)) {
    assert.ok(usageBody.includes(flag), `${flag} missing from installer help`);
    assert.ok(installer.includes(`${flag})`) || installer.includes(`${flag}=*`), `${flag} not parsed`);
  }
});

test('README bundle and claude-desktop claims match the installer', () => {
  assert.match(readme, /finalizzze-plugin\.zip/);
  assert.match(installer, /finalizzze-plugin\.zip/);
  assert.match(readme, /`--agents claude-desktop` is rejected/);
  assert.match(installer, /Claude Desktop \/ claude\.ai uses ZIP upload/);
  assert.match(readme, /all seven skills/);
  assert.equal(skills.length, 7);
});

test('README skill table matches the skills directory', () => {
  const block = readme.match(/## The skills\n\n([\s\S]*?)\n\nEach skill/);
  assert.ok(block, 'skills table not found');
  const documented = [...block[1].matchAll(/^\|\s*`(finalizzze(?:-[a-z]+)?)`\s*\|/gm)].map((m) => m[1]).sort();
  assert.deepEqual(documented, [...skills].sort());
});

test('README license pointer matches LICENSE', () => {
  assert.match(readme, /^MIT - see LICENSE\.$/m);
  assert.match(read('LICENSE'), /^MIT License/);
});

test('README no longer points to a design docs area', () => {
  assert.doesNotMatch(readme, /docs\//);
  assert.ok(!existsSync(join(ROOT, 'docs')));
});

test('COMPATIBILITY.md lists every supported client', () => {
  const body = installer.match(/is_client_name\(\) \{([\s\S]*?)\n\}/)[1];
  const line = body.split('\n').find((l) => l.includes('return 0'));
  const clients = line.split(')')[0].trim().split('|').map((s) => s.trim());
  const compat = read('COMPATIBILITY.md');
  for (const c of clients) assert.match(compat, new RegExp(`\`${c}\``), `${c} missing from COMPATIBILITY.md`);
});

test('contributor commands and CI versions match the manifest', () => {
  const pkg = JSON.parse(read('package.json'));
  const contributing = read('CONTRIBUTING.md');
  assert.match(contributing, /npm test/);
  assert.match(contributing, /npm run validate/);
  assert.ok(pkg.scripts?.test);
  assert.ok(pkg.scripts?.validate);
  assert.equal(pkg.engines?.node, '>=22');
  assert.doesNotMatch(readme, /Node\.js 20\+/);
  assert.match(readme, /Node\.js 22\+/);
  assert.match(read('.github/workflows/ci.yml'), /node:\s*\[22,\s*24,\s*26\]/);
  assert.match(read('.github/workflows/ci.yml'), /shellcheck scripts\/install\.sh/);
});

test('README documents the ecosystem integrations', () => {
  assert.match(readme, /## Works with/);
  for (const tool of ['Superpowers', 'Ponytail', 'Gorail', 'Humanizer', 'Vigie', 'Hermes']) {
    assert.match(readme, new RegExp(`\\b${tool}\\b`), `${tool} missing from the ecosystem section`);
  }
});

test('README documents the skills CLI install and the skills.sh badge', () => {
  assert.match(readme, /npx skills add benoitpetit\/finalizzze/);
  assert.match(readme, /skills\.sh\/b\/benoitpetit\/finalizzze/);
  assert.match(readme, /COMPATIBILITY\.md/);
});

test('CI and release pin actions, use least privilege and run evals and pack checks', () => {
  const ci = read('.github/workflows/ci.yml');
  const release = read('.github/workflows/release.yml');
  const contributing = read('CONTRIBUTING.md');
  const dependabot = read('.github/dependabot.yml');

  for (const [name, yml] of [['ci', ci], ['release', release]]) {
    assert.match(yml, /permissions:\s*\n\s+contents:\s*read/, `${name}: top-level read-only permissions`);
    assert.doesNotMatch(yml, /node-version:\s*20\b|node:\s*20\b/, `${name}: Node 20 is EOL`);
    assert.match(yml, /npm run evals:validate/, `${name}: eval fixtures validated`);
    assert.match(yml, /npm pack --dry-run/, `${name}: package contents checked`);
    assert.doesNotMatch(yml, /uses:\s*actions\/[^@\s]+@v\d/, `${name}: actions must be pinned to a full commit SHA`);
    assert.match(yml, /uses:\s*actions\/checkout@[0-9a-f]{40}\b/, `${name}: checkout pinned`);
    assert.match(yml, /uses:\s*actions\/setup-node@[0-9a-f]{40}\b/, `${name}: setup-node pinned`);
  }
  assert.doesNotMatch(release.split('\njobs:')[0], /contents:\s*write/, 'write permission is not global');
  assert.match(release, /jobs:[\s\S]*permissions:\s*\n\s+contents:\s*write/, 'write permission scoped to the release job');
  assert.match(dependabot, /package-ecosystem:\s*github-actions/);
  assert.match(contributing, /Node\.js 22\+/);
  assert.match(contributing, /npm publish/);
  assert.match(contributing, /npm view finalizzze@/);
});
