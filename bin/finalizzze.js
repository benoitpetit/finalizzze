#!/usr/bin/env node
// Install the finalizzze skills through the npm package:
//   npx finalizzze              install into the detected AI clients
//   npm i -g finalizzze         then run: finalizzze --all
// Every installer flag passes through (--list, --agents, --dest, --bundle...).
// The npm path always copies the skills: a symlink into the npx cache would
// break as soon as the cache is cleaned. The git clone keeps symlinks.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const installer = join(root, 'scripts/install.sh');
const args = process.argv.slice(2);

// --bundle refuses install options; --list/--help/--version do not need --copy.
const noCopy = args.some((a) => ['--bundle', '--list', '--help', '-h', '--version', '-V'].includes(a) || a.startsWith('--bundle='));
const finalArgs = noCopy ? args : ['--copy', ...args];

const r = spawnSync('bash', [installer, ...finalArgs], { stdio: 'inherit' });
if (r.error) {
  console.error(`finalizzze: cannot run bash: ${r.error.message}`);
  process.exit(1);
}
process.exit(r.status ?? 1);
