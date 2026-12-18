#!/usr/bin/env node
// Copy a fixture into a throwaway worktree: project/ only, then setup.sh,
// then git init + one commit unless the fixture opts out (expected.git === false).
// Usage: node evals/materialize.mjs <fixture> <dest>
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = join(ROOT, 'evals/fixtures');

export function materialize(name, dest) {
  const dir = join(FIXTURES, name);
  if (!existsSync(join(dir, 'expected.json'))) throw new Error(`unknown fixture: ${name}`);
  const expected = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8'));

  if (existsSync(dest) && readdirSync(dest).length) throw new Error(`destination is not empty: ${dest}`);
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(join(dir, 'project'))) {
    cpSync(join(dir, 'project', entry), join(dest, entry), { recursive: true });
  }

  const setup = join(dir, 'setup.sh');
  if (existsSync(setup)) {
    const r = spawnSync('bash', [setup], { cwd: dest, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`setup.sh failed: ${r.stderr}`);
  }

  if (expected.git !== false) {
    const git = (...args) => {
      const r = spawnSync('git', ['-C', dest, ...args], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
    };
    git('init', '-q');
    git('config', 'user.email', 'eval@example.com');
    git('config', 'user.name', 'eval');
    git('add', '-A');
    git('commit', '-qm', 'fixture: initial state');
  }
  return dest;
}

export function run(argv, io) {
  const [name, dest] = argv;
  if (!name || !dest) {
    io.err('usage: node evals/materialize.mjs <fixture> <dest>');
    return 2;
  }
  materialize(name, dest);
  io.out(`materialized ${name} in ${dest}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createIo } = await import('../skills/finalizzze/core/lib/output.mjs');
  process.exit(run(process.argv.slice(2), createIo()) ?? 0);
}
