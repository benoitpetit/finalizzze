// Deterministic check runs and Baseline comparison.
// A record is evidence: command, cwd, exit code, duration, output fingerprint
// and the failing test names we can parse. Comparison never calls a
// pre-existing failure a new one.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.js';
import { validateConfig } from './config.js';
import { PATTERNS } from './secret-patterns.js';

const TAIL = 4000;
const MAX_BUFFER = 64 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 120000;
const TIMEOUT_EXIT_CODE = 124;

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function gitRepoInfo(cwd = process.cwd()) {
  const git = (args) => spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  const head = git(['rev-parse', 'HEAD']);
  if (branch.status !== 0 || head.status !== 0) return { branch: null, head: null, dirty: null };
  const status = spawnSync('git', ['-C', cwd, 'status', '--porcelain'], { encoding: 'utf8' });
  return {
    branch: branch.stdout.trim(),
    head: head.stdout.trim(),
    dirty: status.status === 0 ? status.stdout.trim().length > 0 : null,
  };
}

export function baselineFreshness(baseline, current = gitRepoInfo()) {
  const base = baseline?.repo;
  if (!base?.head && !current?.head) {
    return { schema: 1, fresh: true, reasons: ['no git metadata recorded; treated as fresh'] };
  }
  if (!base?.head) {
    return { schema: 1, fresh: false, reasons: ['baseline has no git HEAD; refresh it with `checks run --out .finalizzze/checks-baseline.json`'] };
  }
  if (!current?.head) {
    return { schema: 1, fresh: false, reasons: ['current repository has no HEAD (the baseline has one)'] };
  }
  const reasons = [];
  if (base.head !== current.head) reasons.push(`baseline HEAD ${base.head.slice(0, 7)} != current ${current.head.slice(0, 7)}`);
  if (base.dirty !== current.dirty) reasons.push(`baseline dirty=${base.dirty} != current dirty=${current.dirty}`);
  return { schema: 1, fresh: reasons.length === 0, reasons };
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// Detect the project's checks from its manifests, in a stable order. This is a
// starting point, not a certification: the caller records the result and the
// verdict still decides.
export function detectChecks(cwd = process.cwd()) {
  const checks = [];
  const push = (command) => {
    if (!checks.includes(command)) checks.push(command);
  };
  const pkg = readJson(join(cwd, 'package.json'));
  if (pkg?.scripts && typeof pkg.scripts === 'object') {
    for (const name of ['test', 'build', 'lint', 'typecheck', 'check']) {
      if (typeof pkg.scripts[name] === 'string') push(`npm run ${name}`);
    }
  }
  const makefile = readText(join(cwd, 'Makefile'));
  if (makefile && /(^|\n)test:[ \t]*/.test(makefile)) push('make test');
  const pytest = readText(join(cwd, 'pytest.ini'));
  const pyproject = readText(join(cwd, 'pyproject.toml'));
  if (pytest !== null || (pyproject !== null && /\[tool\.pytest/.test(pyproject))) push('pytest');
  if (existsSync(join(cwd, 'go.mod'))) push('go test ./...');
  if (existsSync(join(cwd, 'Cargo.toml'))) push('cargo test');
  return checks;
}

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

function runCommand({ argv, command, cwd, shell, timeoutMs = DEFAULT_TIMEOUT_MS, component }) {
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
    component,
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

const keyOf = (c) => `${c.cwd}\u0000${c.command}\u0000${c.component ?? ''}`;

// Keep the flat evidence shape for root checks; add the component only when
// the check came from a monorepo component, so existing consumers stay stable.
const withComponent = (entry, command) => (command.component ? { ...entry, component: command.component } : entry);

export function compareRecords(baseline, current) {
  if (!Array.isArray(baseline.commands) || baseline.commands.length === 0) {
    return {
      schema: 1,
      status: 'missing',
      newFailures: [],
      fixed: [],
      changed: [],
      missing: [],
      emptyBaseline: true,
      message: 'baseline has no checks; a green run cannot be certified',
    };
  }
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
        newFailures.push(...names.map((name) => withComponent({ command: cur.command, name }, cur)));
      } else {
        changed.push(withComponent({ command: cur.command, cwd: cur.cwd, why: 'not in baseline' }, cur));
      }
      continue;
    }
    if (base.exitCode === 0 && cur.exitCode !== 0) {
      const names = cur.failing.length ? cur.failing : ['(exit code)'];
      newFailures.push(...names.map((name) => withComponent({ command: cur.command, name }, cur)));
    } else if (base.exitCode !== 0 && cur.exitCode === 0) {
      fixed.push(withComponent({ command: cur.command }, cur));
    } else if (base.exitCode !== 0 && cur.exitCode !== 0) {
      const newNames = (cur.failing ?? []).filter((n) => !(base.failing ?? []).includes(n));
      if (newNames.length) newFailures.push(...newNames.map((name) => withComponent({ command: cur.command, name }, cur)));
      else if (base.outputSha256 !== cur.outputSha256) changed.push(withComponent({ command: cur.command, why: 'same failures, output changed' }, cur));
    }
    // Two green runs: an output difference (timings, tmp paths) is not a finding.
  }

  for (const base of baseline.commands) {
    if (!current.commands.some((c) => keyOf(c) === keyOf(base))) {
      missing.push(withComponent({ command: base.command, cwd: base.cwd }, base));
    }
  }

  const anyRed = current.commands.some((c) => c.exitCode !== 0);
  const status = newFailures.length ? 'new-failure' : missing.length ? 'missing' : anyRed ? 'no-regression' : fixed.length ? 'fixed' : 'same';
  return { schema: 1, status, newFailures, fixed, changed, missing };
}

function normalizeCheck(item, fallbackCwd) {
  if (typeof item === 'string') return { command: item, cwd: fallbackCwd, shell: true };
  if (item && typeof item.command === 'string') return { command: item.command, cwd: item.cwd ?? fallbackCwd, shell: true };
  return null;
}

function collectCommands(flags, rest, io) {
  if (flags.config) {
    const cfg = readJson(flags.config);
    if (!cfg || (cfg.checks === undefined && !Array.isArray(cfg.components))) {
      io.err(`checks: ${flags.config} is not a config file with a "checks" array or "components"`);
      return null;
    }
    const { errors, warnings } = validateConfig(cfg);
    for (const w of warnings) io.err(`checks: warning: ${w}`);
    if (errors.length) {
      for (const e of errors) io.err(`checks: ${e}`);
      return null;
    }
    const rootChecks = Array.isArray(cfg.checks) ? cfg.checks : [];
    const out = [];
    // Root checks are repo-wide and always run at the root, even when
    // components exist. Components add their own checks (or inherit the root
    // checks in their own cwd) when they omit them.
    for (const item of rootChecks) {
      const normalized = normalizeCheck(item, '.');
      if (!normalized) {
        io.err(`checks: invalid entry in ${flags.config}: ${JSON.stringify(item)}`);
        return null;
      }
      out.push(normalized);
    }
    if (Array.isArray(cfg.components) && cfg.components.length > 0) {
      for (const [index, comp] of cfg.components.entries()) {
        if (!comp || typeof comp.path !== 'string') {
          io.err(`checks: components[${index}] needs a string path`);
          return null;
        }
        const checks = Array.isArray(comp.checks) ? comp.checks : rootChecks;
        for (const item of checks) {
          const normalized = normalizeCheck(item, '.');
          if (!normalized) {
            io.err(`checks: invalid entry for component ${comp.path}: ${JSON.stringify(item)}`);
            return null;
          }
          out.push({ ...normalized, cwd: resolve(comp.path, normalized.cwd), component: comp.path });
        }
      }
    }
    return out;
  }
  if (flags.detect) {
    if (rest.length) {
      io.err('checks run: --detect cannot be combined with a command');
      return null;
    }
    return detectChecks(flags.cwd ?? process.cwd()).map((command) => ({ command, cwd: '.', shell: true }));
  }
  if (rest.length) return [{ argv: rest, command: rest.join(' '), cwd: '.', shell: false }];
  return null;
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json', 'detect'], value: ['out', 'config', 'baseline', 'current', 'timeout', 'cwd'] });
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

  if (sub === 'detect') {
    const found = detectChecks(flags.cwd ?? process.cwd());
    if (flags.json) io.json({ schema: 1, checks: found });
    else {
      for (const command of found) io.out(command);
      io.out(`${found.length} check(s) detected`);
    }
    return 0;
  }

  if (sub === 'baseline') {
    const baseline = flags.baseline && readJson(flags.baseline);
    if (!baseline) {
      io.err('checks baseline: --baseline must be a readable check record');
      return 2;
    }
    const result = baselineFreshness(baseline);
    if (flags.json) io.json(result);
    else {
      io.out(`baseline: ${result.fresh ? 'fresh' : 'stale'}`);
      for (const reason of result.reasons) io.out(`- ${reason}`);
    }
    return 0;
  }

  if (sub === 'run') {
    const commands = collectCommands(flags, parsed.rest, io);
    if (commands === null || commands.includes(null)) {
      io.err('checks run: give a command after --, a --config file, or --detect');
      return 2;
    }
    const record = {
      schema: 1,
      createdAt: new Date().toISOString(),
      repo: gitRepoInfo(),
      commands: commands.map((c) => runCommand({ ...c, timeoutMs })),
    };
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
      if (result.message) io.out(result.message);
      const where = (item) => item.component
        ? `[${item.component}${item.cwd && item.cwd !== '.' ? ` (${item.cwd})` : ''}] `
        : item.cwd && item.cwd !== '.' ? `(${item.cwd}) ` : '';
      for (const f of result.newFailures) io.out(`new: ${where(f)}${f.command} - ${f.name}`);
      for (const f of result.fixed) io.out(`fixed: ${where(f)}${f.command}`);
      for (const c of result.changed) io.out(`changed: ${where(c)}${c.command} (${c.why})`);
      for (const m of result.missing) io.out(`missing: ${where(m)}${m.command}`);
    }
    return result.status === 'new-failure' || result.status === 'missing' ? 1 : 0;
  }

  io.err(`checks: unknown subcommand: ${sub ?? '(none)'} (expected run or compare)`);
  return 2;
}
