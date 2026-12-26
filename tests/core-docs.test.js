import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-docs-'));
const cli = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });

function project(files) {
  const dir = tmp();
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const clean = project({
  'package.json': '{ "scripts": { "test": "node test.js" } }',
  'CONTRIBUTING.md': '# Contributing\n',
  'scripts/deploy.sh': '#!/bin/sh\n# --force --dry-run\n',
  'README.md': [
    '# Demo',
    '',
    'See [CONTRIBUTING](CONTRIBUTING.md) and run `npm run test`.',
    '',
    '```sh',
    'bash scripts/deploy.sh --force --dry-run',
    '```',
    '',
    'The script is at `scripts/deploy.sh`.',
    '',
  ].join('\n'),
});

test('docs check passes a clean README', () => {
  const r = cli(clean, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0, JSON.stringify(out.errors));
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
  assert.equal(out.checked.links, 1);
  assert.equal(out.checked.npmScripts, 1);
  assert.equal(out.checked.flags, 2);
  assert.equal(out.checked.runtimePaths, 0);
});

test('docs check fails on a broken relative link', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nSee [missing](NOPE.md).\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 1);
  assert.equal(out.errors[0].kind, 'link');
  assert.match(out.errors[0].message, /NOPE\.md/);
});

test('docs check fails on an npm script that does not exist', () => {
  const dir = project({
    'package.json': '{ "scripts": { "test": "node test.js" } }',
    'README.md': '# Demo\n\nRun `npm run build`.\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors[0].kind, 'npm-script');
  assert.equal(out.errors[0].script, 'build');
});

test('docs check fails on a flag the repo-local script does not implement', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'scripts/deploy.sh': '#!/bin/sh\n# --force\n',
    'README.md': '# Demo\n\n```sh\nbash scripts/deploy.sh --force --bogus\n```\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors[0].kind, 'flag');
  assert.equal(out.errors[0].flag, '--bogus');
  assert.equal(out.errors[0].script, 'scripts/deploy.sh');
});

test('docs check warns about missing example paths and --strict turns warnings into failures', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nUse `missing/path/file.json` as an example.\n',
  });
  const lenient = cli(dir, 'docs', 'check', '--json');
  assert.equal(lenient.status, 0, lenient.stderr);
  const out = JSON.parse(lenient.stdout);
  assert.equal(out.errors.length, 0);
  assert.equal(out.warnings.length, 1);
  assert.equal(out.warnings[0].kind, 'path');

  const strict = cli(dir, 'docs', 'check', '--strict', '--json');
  assert.equal(strict.status, 1);
  assert.equal(JSON.parse(strict.stdout).warnings.length, 1);
});

test('docs check checks npm <script> shorthand and ignores npm commands', () => {
  const dir = project({
    'package.json': '{ "scripts": { "test": "node test.js", "build": "node build.js" } }',
    'README.md': '# Demo\n\nRun `npm test` and `npm run build`.\n',
  });
  const ok = cli(dir, 'docs', 'check', '--json');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).checked.npmScripts, 2);

  const bad = project({
    'package.json': '{ "scripts": { "test": "node test.js" } }',
    'README.md': '# Demo\n\nRun `npm build`.\n',
  });
  const r = cli(bad, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).errors[0].kind, 'npm-script');
  assert.equal(JSON.parse(r.stdout).errors[0].script, 'build');

  const install = project({
    'package.json': '{ "scripts": { "test": "node test.js" } }',
    'README.md': '# Demo\n\nRun `npm install`.\n',
  });
  assert.equal(cli(install, 'docs', 'check', '--json').status, 0);
});

test('docs check defaults to README.md and reports a missing file as an error', () => {
  const dir = project({ 'package.json': '{ "scripts": {} }' });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).errors[0].kind, 'file');
});

test('docs check accepts the known npm commands and dash flags as commands', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': [
      '# Demo',
      '',
      'Run `npm outdated`, `npm dedupe`, `npm --version`, `npm -v`, `npm fund`, `npm pkg`,',
      '`npm rm`, `npm v`, `npm workspaces`, `npm check`, `npm completion`, `npm subtree`,',
      '`npm un`, `npm query`, `npm docs`, `npm create`.',
      '',
    ].join('\n'),
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0, JSON.stringify(out.errors));
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
});

test('docs check rejects npm yank because it is not an npm command', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nRun `npm yank`.\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 1);
  assert.equal(out.errors[0].kind, 'npm-script');
  assert.equal(out.errors[0].script, 'yank');
  assert.match(out.errors[0].message, /not a script and not a known npm command/);
});

test('docs check ignores comments inside fenced code', () => {
  const dir = project({
    'package.json': '{ "scripts": { "test": "node test.js", "build": "node build.js" } }',
    'README.md': [
      '# Demo',
      '',
      '```sh',
      '# npm package',
      'npm test',
      '# the npm tarball',
      'npm run build',
      'npm pack --dry-run # the npm tarball ships only the intended files',
      '```',
      '',
    ].join('\n'),
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0, JSON.stringify(out.errors));
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
});

test('docs check ignores JS/HTML comments in fenced code by language', () => {
  const dir = project({
    'package.json': '{ "scripts": { "test": "node test.js", "build": "node build.js" } }',
    'README.md': [
      '# Demo',
      '',
      '```js',
      '// npm run bogus',
      '/* npm run bogus */',
      'npm test',
      '```',
      '',
      '```html',
      '<!-- npm run bogus -->',
      'npm run build',
      '```',
      '',
      '```md',
      '<!-- npm run bogus -->',
      'npm pack --dry-run',
      '```',
      '',
    ].join('\n'),
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0, JSON.stringify(out.errors));
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
});

test('docs check reports a missing package.json cleanly', () => {
  const dir = project({ 'README.md': '# Demo\n' });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors[0].kind, 'package');
  assert.match(out.errors[0].message, /package\.json/);
  assert.equal(r.stderr, '');
});

test('docs check reports an invalid package.json cleanly', () => {
  const dir = project({ 'package.json': '{ not json', 'README.md': '# Demo\n' });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors[0].kind, 'package');
  assert.match(out.errors[0].message, /package\.json/);
  assert.equal(r.stderr, '');
});

test('docs check uses a positional file instead of defaulting to README.md', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nRun `npm ok`.\n',
    'CONTRIBUTING.md': '# Contributing\n\nRun `npm build`.\n',
  });
  const def = JSON.parse(cli(dir, 'docs', 'check', '--json').stdout);
  assert.equal(def.errors.length, 1);
  assert.match(def.errors[0].file, /README\.md$/);

  const pos = cli(dir, 'docs', 'check', 'CONTRIBUTING.md', '--json');
  assert.equal(pos.status, 1);
  const out = JSON.parse(pos.stdout);
  assert.equal(out.errors.length, 1);
  assert.match(out.errors[0].file, /CONTRIBUTING\.md$/);
  assert.equal(out.errors[0].script, 'build');
});

test('docs check reports a missing plain npm name with an actionable message', () => {
  const dir = project({
    'package.json': '{ "scripts": { "test": "node test.js" } }',
    'README.md': '# Demo\n\nRun `npm build`.\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 1);
  assert.equal(out.errors[0].kind, 'npm-script');
  assert.equal(out.errors[0].script, 'build');
  assert.match(out.errors[0].message, /not a script and not a known npm command/);
  assert.match(out.errors[0].message, /NPM_COMMANDS/);

  // `npm run <script>` still fails when the script is missing.
  const run = project({
    'package.json': '{ "scripts": { "test": "node test.js" } }',
    'README.md': '# Demo\n\nRun `npm run build`.\n',
  });
  const runOut = JSON.parse(cli(run, 'docs', 'check', '--json').stdout);
  assert.equal(runOut.errors.length, 1);
  assert.equal(runOut.errors[0].kind, 'npm-script');
  assert.equal(runOut.errors[0].script, 'build');
});

test('docs check treats .finalizzze runtime paths as runtime evidence, not missing files', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': [
      '# Demo',
      '',
      'Evidence: `.finalizzze/report.json` and `.finalizzze/checks-current.json`.',
      '',
    ].join('\n'),
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0);
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
  assert.equal(out.checked.runtimePaths, 2);
  assert.equal(out.checked.paths, 0);
});

test('docs check accepts a repo-root-relative path from a subdirectory', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'sub/README.md': '# Demo\n\nSee `scripts/validate-skills.js`.\n',
    'scripts/validate-skills.js': '// script\n',
  });
  const r = cli(dir, 'docs', 'check', 'sub/README.md', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0);
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
});

test('docs check exempts .finalizzze path tokens but not links', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': [
      '# Demo',
      '',
      'Bare path token: `.finalizzze/report.json`.',
      '',
      '[missing](.finalizzze/nope.md)',
      '',
    ].join('\n'),
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.warnings.length, 0, JSON.stringify(out.warnings));
  assert.equal(out.errors.length, 1);
  assert.equal(out.errors[0].kind, 'link');
  assert.match(out.errors[0].message, /\.finalizzze\/nope\.md/);
  assert.equal(out.checked.links, 1);
  assert.equal(out.checked.runtimePaths, 1);
});

test('docs check warns about a .finalizzze token that is not a known runtime path', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nBare path token: `.finalizzze/typo.md`.\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0);
  assert.equal(out.warnings.length, 1);
  assert.equal(out.warnings[0].kind, 'path');
  assert.match(out.warnings[0].target, /typo\.md/);
  assert.equal(out.checked.runtimePaths, 0);
  assert.equal(out.checked.paths, 1);
});

test('docs check warns about missing paths outside .finalizzze', () => {
  const dir = project({
    'package.json': '{ "scripts": {} }',
    'README.md': '# Demo\n\nUse `docs/missing.md` as an example.\n',
  });
  const r = cli(dir, 'docs', 'check', '--json');
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.errors.length, 0);
  assert.equal(out.warnings.length, 1);
  assert.equal(out.warnings[0].kind, 'path');
  assert.match(out.warnings[0].target, /docs\/missing\.md/);
  assert.equal(out.checked.runtimePaths, 0);
});