// Deterministic check runs and Baseline comparison.
// A record is evidence: command, cwd, exit code, duration, output fingerprint
// and the failing test names we can parse. Comparison never calls a
// pre-existing failure a new one.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.js';
import { PATTERNS } from './secret-patterns.js';

const TAIL = 4000;
const MAX_BUFFER = 64 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 120000;
const TIMEOUT_EXIT_CODE = 124;

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// What gets recorded is evidence, not a raw log: known high-confidence secret
// values are replaced before any tail is stored.
export function redactOutput(text) {
  let out = text;
  for (const p of PATTERNS) {
    // Consume trailing token characters next to the match too, so a longer
    // value that starts with a known pattern does not leak its tail.
    out = out.replace(new RegExp(`${p.source}[A-Za-z0-9_-]*`, 'g'), `[redacted:${p.name}]`);
  }
  return out;
}

// Parse the failing test names from the runners we know; unknown output simply
// yields no names, and the comparison falls back to exit codes.
export function extractFailing(output) {
  const names = new Set();
  for (const m of output.matchAll(/^not ok \d+ - (.+)$/gm)) names.add(m[1].trim());
  for (const m of output.matchAll(/^\s*✖ (.+?) \(\d+(?:\.\d+)?m?s\)$/gm)) names.add(m[1].trim());
  for (const m of output.matchAll(/^FAILED (.+?)(?: - .*)?$/gm)) names.add(m[1].trim());
  for (const m of output.matchAll(/^--- FAIL: (\S+)/gm)) names.add(m[1].trim());
  return [...names];
}

function runCommand({ argv, command, cwd, shell, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const started = Date.now();
  const options = { cwd: resolve(cwd), encoding: 'utf8', maxBuffer: MAX_BUFFER, timeout: timeoutMs };
  const r = shell
    ? spawnSync(command, { ...options, shell: true })
    : spawnSync(argv[0], argv.slice(1), options);
  const durationMs = Date.now() - started;
  const timedOut = Boolean(r.error && r.error.code === 'ETIMEDOUT');
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const exitCode = timedOut ? TIMEOUT_EXIT_CODE : r.status ?? (r.error ? 127 : 1);
  return {
    command,
    cwd,
    exitCode,
    durationMs,
    timedOut,
    timeoutMs,
    outputSha256: sha256(output),
    outputTail: redactOutput(output).slice(-TAIL),
    failing: extractFailing(output).map(redactOutput),
  };
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(path, value) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

const keyOf = (c) => `${c.cwd}\u0000${c.command}`;

export function compareRecords(baseline, current) {
  const baseByKey = new Map(baseline.commands.map((c) => [keyOf(c), c]));
  const newFailures = [];
  const fixed = [];
  const changed = [];
  const missing = [];

  for (const cur of current.commands) {
    const base = baseByKey.get(keyOf(cur));
    if (!base) {
      if (cur.exitCode !== 0) {
        const names = cur.failing?.length ? cur.failing : ['(exit code)'];
        newFailures.push(...names.map((name) => ({ command: cur.command, name })));
      } else {
        changed.push({ command: cur.command, cwd: cur.cwd, why: 'not in baseline' });
      }
      continue;
    }
    if (base.exitCode === 0 && cur.exitCode !== 0) {
      const names = cur.failing.length ? cur.failing : ['(exit code)'];
      newFailures.push(...names.map((name) => ({ command: cur.command, name })));
    } else if (base.exitCode !== 0 && cur.exitCode === 0) {
      fixed.push({ command: cur.command });
    } else if (base.exitCode !== 0 && cur.exitCode !== 0) {
      const newNames = (cur.failing ?? []).filter((n) => !(base.failing ?? []).includes(n));
      if (newNames.length) newFailures.push(...newNames.map((name) => ({ command: cur.command, name })));
      else if (base.outputSha256 !== cur.outputSha256) changed.push({ command: cur.command, why: 'same failures, output changed' });
    }
    // Two green runs: an output difference (timings, tmp paths) is not a finding.
  }

  for (const base of baseline.commands) {
    if (!current.commands.some((c) => keyOf(c) === keyOf(base))) {
      missing.push({ command: base.command, cwd: base.cwd });
    }
  }

  const anyRed = current.commands.some((c) => c.exitCode !== 0);
  const status = newFailures.length ? 'new-failure' : anyRed ? 'no-regression' : fixed.length ? 'fixed' : 'same';
  return { schema: 1, status, newFailures, fixed, changed, missing };
}

function collectCommands(flags, rest, io) {
  if (flags.config) {
    const cfg = readJson(flags.config);
    if (!cfg || !Array.isArray(cfg.checks)) {
      io.err(`checks: ${flags.config} is not a config file with a "checks" array`);
      return null;
    }
    return cfg.checks.map((item) => {
      if (typeof item === 'string') return { command: item, cwd: '.', shell: true };
      if (item && typeof item.command === 'string') return { command: item.command, cwd: item.cwd ?? '.', shell: true };
      io.err(`checks: invalid entry in ${flags.config}: ${JSON.stringify(item)}`);
      return null;
    });
  }
  if (rest.length) return [{ argv: rest, command: rest.join(' '), cwd: '.', shell: false }];
  return null;
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json'], value: ['out', 'config', 'baseline', 'current', 'timeout'] });
  } catch (e) {
    io.err(`checks: ${e.message}`);
    return 2;
  }
  const [sub, ...rest] = parsed.positionals;
  const flags = parsed.flags;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (flags.timeout !== undefined) {
    timeoutMs = Number(flags.timeout);
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
      io.err(`checks: --timeout must be a positive integer in milliseconds: ${flags.timeout}`);
      return 2;
    }
  }

  if (sub === 'run') {
    const commands = collectCommands(flags, parsed.rest, io);
    if (commands === null || commands.includes(null)) {
      io.err('checks run: give a command after -- or a --config file');
      return 2;
    }
    const record = { schema: 1, commands: commands.map((c) => runCommand({ ...c, timeoutMs })) };
    if (flags.out) writeJson(flags.out, record);
    if (flags.json) io.json(record);
    else {
      for (const c of record.commands) io.out(`exit ${c.exitCode}  ${c.durationMs}ms  ${c.outputSha256.slice(0, 12)}  ${c.command}${c.timedOut ? '  (timed out)' : ''}`);
      io.out(`${record.commands.length} command(s) recorded${flags.out ? ` in ${flags.out}` : ''} — execution recorded, not a test certification: the verdict is the gate`);
    }
    return 0;
  }

  if (sub === 'compare') {
    const baseline = flags.baseline && readJson(flags.baseline);
    const current = flags.current && readJson(flags.current);
    if (!baseline || !current) {
      io.err('checks compare: --baseline and --current must be readable check records');
      return 2;
    }
    const result = compareRecords(baseline, current);
    if (flags.json) io.json(result);
    else {
      io.out(`status: ${result.status}`);
      for (const f of result.newFailures) io.out(`new: ${f.command} - ${f.name}`);
      for (const f of result.fixed) io.out(`fixed: ${f.command}`);
      for (const c of result.changed) io.out(`changed: ${c.command} (${c.why})`);
    }
    return result.status === 'new-failure' ? 1 : 0;
  }

  io.err(`checks: unknown subcommand: ${sub ?? '(none)'} (expected run or compare)`);
  return 2;
}
