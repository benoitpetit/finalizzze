#!/usr/bin/env node
// finalizzze core: deterministic checks the finalizzze skills rely on.
// Zero dependencies; Node.js 22+.
//
// Usage: node core/cli.js <command> [options]
// Exit codes: 0 success, 1 findings/failure, 2 usage error.
import { createIo } from './lib/output.js';

const io = createIo();

function notImplemented(name) {
  io.err(`core: ${name} is not implemented yet`);
  return 2;
}

// Each command replaces its stub with `(argv, io) => import(...).then((m) => m.run(argv, io))`.
const COMMANDS = {
  'audit-az': (argv, io) => import('./lib/audit-az.js').then((m) => m.run(argv, io)),
  'skills': (argv, io) => import('./lib/skills-lint.js').then((m) => m.run(argv, io)),
  'docs': (argv, io) => import('./lib/docs-check.js').then((m) => m.run(argv, io)),
  'scope': (argv, io) => import('./lib/scope.js').then((m) => m.run(argv, io)),
  'secret-scan': (argv, io) => import('./lib/secret-scan.js').then((m) => m.run(argv, io)),
  checks: (argv, io) => import('./lib/checks.js').then((m) => m.run(argv, io)),
  quarantine: (argv, io) => import('./lib/quarantine.js').then((m) => m.run(argv, io)),
  verdict: (argv, io) => import('./lib/verdict.js').then((m) => m.run(argv, io)),
  report: (argv, io) => import('./lib/report.js').then((m) => m.run(argv, io)),
  config: (argv, io) => import('./lib/config.js').then((m) => m.run(argv, io)),
};

function usage() {
  io.out('finalizzze core');
  io.out('');
  io.out('Usage: node core/cli.js <command> [options]');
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
