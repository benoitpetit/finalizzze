#!/usr/bin/env node
// finalizzze core: deterministic checks the finalizzze skills rely on.
// Zero dependencies; Node.js 20+.
//
// Usage: node core/cli.mjs <command> [options]
// Exit codes: 0 success, 1 findings/failure, 2 usage error.
import { createIo } from './lib/output.mjs';

const io = createIo();

function notImplemented(name) {
  io.err(`core: ${name} is not implemented yet`);
  return 2;
}

// Each command replaces its stub with `(argv, io) => import(...).then((m) => m.run(argv, io))`.
const COMMANDS = {
  'secret-scan': (argv, io) => import('./lib/secret-scan.mjs').then((m) => m.run(argv, io)),
  checks: (argv, io) => import('./lib/checks.mjs').then((m) => m.run(argv, io)),
  quarantine: (argv, io) => import('./lib/quarantine.mjs').then((m) => m.run(argv, io)),
  verdict: (argv, io) => import('./lib/verdict.mjs').then((m) => m.run(argv, io)),
  report: (argv, io) => import('./lib/report.mjs').then((m) => m.run(argv, io)),
  config: (argv, io) => import('./lib/config.mjs').then((m) => m.run(argv, io)),
};

function usage() {
  io.out('finalizzze core');
  io.out('');
  io.out('Usage: node core/cli.mjs <command> [options]');
  io.out('');
  io.out('Commands:');
  for (const name of Object.keys(COMMANDS)) io.out(`  ${name}`);
  io.out('');
  io.out('Exit codes: 0 success, 1 findings/failure, 2 usage error.');
}

const argv = process.argv.slice(2);
const [name, ...rest] = argv;
if (!name || name === '-h' || name === '--help') {
  usage();
  process.exit(0);
}
const command = COMMANDS[name];
if (!command) {
  io.err(`core: unknown command: ${name}`);
  io.err('Run with --help to list the commands.');
  process.exit(2);
}
process.exit((await command(rest, io)) ?? 0);
