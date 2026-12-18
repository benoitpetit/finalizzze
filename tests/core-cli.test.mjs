import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from '../skills/finalizzze/core/lib/args.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.mjs');
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('core --help lists every command and exits 0', () => {
  const r = cli('--help');
  assert.equal(r.status, 0, r.stderr);
  for (const c of ['secret-scan', 'checks', 'quarantine', 'verdict', 'report']) {
    assert.match(r.stdout, new RegExp(c));
  }
});

test('core rejects an unknown command with exit 2', () => {
  const r = cli('nope');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown command/);
});

test('parseArgs separates flags, positionals and the passthrough command', () => {
  const r = parseArgs(['--json', '--run', 'R1', 'file.txt', '--', 'npm', 'test'], {
    boolean: ['json'],
    value: ['run'],
  });
  assert.deepEqual(r.flags, { json: true, run: 'R1' });
  assert.deepEqual(r.positionals, ['file.txt']);
  assert.deepEqual(r.rest, ['npm', 'test']);
});

test('parseArgs supports repeated options and --key=value', () => {
  const r = parseArgs(['--exclude=a', '--exclude', 'b', '--path=/tmp/x'], { multi: ['exclude'], value: ['path'] });
  assert.deepEqual(r.flags, { exclude: ['a', 'b'], path: '/tmp/x' });
});

test('parseArgs rejects an unknown option and a missing value', () => {
  assert.throws(() => parseArgs(['--nope'], { boolean: ['json'] }), /unknown option/);
  assert.throws(() => parseArgs(['--run'], { value: ['run'] }), /needs a value/);
});
