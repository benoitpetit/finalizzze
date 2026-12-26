// Quick-profile scope: the files a run actually has to look at.
//
// Quick mode is only meaningful if "changed" is defined. The scope is the
// diff against the repository's base (origin/HEAD, else main/master, else
// HEAD~1) plus the working tree (staged, unstaged and untracked). --base
// overrides the base; --all forces the whole tree.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.js';
import { globToRegExp } from './glob.js';
import { validateConfig, validateStringArray } from './config.js';

function git(cwd, args) {
  return spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
}

function ok(cwd, args) {
  return git(cwd, args).status === 0;
}

function list(cwd, args) {
  const r = git(cwd, args);
  if (r.status !== 0) return [];
  return r.stdout.split('\n').map((line) => line.trim()).filter(Boolean);
}

function dirtyFiles(cwd) {
  return new Set([
    ...list(cwd, ['diff', '--name-only']),
    ...list(cwd, ['diff', '--cached', '--name-only']),
    ...list(cwd, ['ls-files', '--others', '--exclude-standard']),
  ]);
}

function allFiles(cwd) {
  return new Set([...list(cwd, ['ls-files']), ...dirtyFiles(cwd)]);
}

// Outside a git work tree there is no index/diff; walk the filesystem. Symlinks
// are not followed, and .git is skipped if a directory is present.
function filesOnDisk(cwd) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const abs = join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) out.push(rel);
    }
  };
  walk(cwd, '');
  return out.sort();
}

// Reads and validates finalizzze.config.json for the scope. The config is
// always read, even with --all: an unusable config is an error, not a reason
// to skip the exclusions. Default mode only rejects what the scope consumes
// (the ignorePaths shape); --strict-config validates every key so a bad
// license or profile is reported instead of silently ignored.
function readScopeConfig(cwd, { strict = false } = {}) {
  const file = resolve(cwd, 'finalizzze.config.json');
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch {
    return { paths: [], error: null };
  }
  let cfg;
  try {
    cfg = JSON.parse(raw);
  } catch {
    return { paths: [], error: `invalid JSON in ${file}` };
  }
  if (cfg === null || typeof cfg !== 'object' || Array.isArray(cfg)) {
    return { paths: [], error: `config must be a JSON object in ${file}` };
  }
  if (strict) {
    const { errors } = validateConfig(cfg);
    if (errors.length) return { paths: [], error: `invalid config in ${file}: ${errors.join('; ')}` };
  } else {
    const ignoreError = validateStringArray(cfg, 'ignorePaths');
    if (ignoreError) return { paths: [], error: `${ignoreError} in ${file}` };
  }
  return { paths: Array.isArray(cfg.ignorePaths) ? cfg.ignorePaths : [], error: null };
}

function applyIgnorePaths(files, ignorePaths) {
  if (ignorePaths.length === 0) return { files: [...files].sort(), ignored: 0 };
  const kept = [];
  let ignored = 0;
  for (const file of [...files].sort()) {
    if (ignorePaths.some((pattern) => globToRegExp(pattern).test(file))) ignored += 1;
    else kept.push(file);
  }
  return { files: kept, ignored };
}

function withScope(files, extra, ignorePaths) {
  const { files: kept, ignored } = applyIgnorePaths(files, ignorePaths);
  if (ignored > 0 && kept.length === 0) {
    return {
      ...extra,
      files: [],
      ignored,
      complete: false,
      reason: 'every file is excluded by ignorePaths (use --all or narrow ignorePaths)',
    };
  }
  return { ...extra, files: kept, ignored };
}

export function computeScope(cwd = process.cwd(), { base, all = false, strictConfig = false } = {}) {
  const head = git(cwd, ['rev-parse', 'HEAD']).status === 0 ? git(cwd, ['rev-parse', 'HEAD']).stdout.trim() : null;
  const ignore = readScopeConfig(cwd, { strict: strictConfig });
  if (ignore.error) {
    return { schema: 1, git: ok(cwd, ['rev-parse', '--is-inside-work-tree']), complete: false, base: null, head: null, files: [], ignored: 0, error: ignore.error };
  }
  if (!ok(cwd, ['rev-parse', '--is-inside-work-tree'])) {
    const files = filesOnDisk(cwd);
    if (all) {
      return { schema: 1, git: false, complete: true, base: null, head: null, files, ignored: 0, reason: 'not a git repository; --all forces the whole tree' };
    }
    return withScope(files, { schema: 1, git: false, complete: true, base: null, head: null, reason: 'not a git repository; the whole tree is in scope' }, ignore.paths);
  }
  if (all) {
    return { schema: 1, git: true, complete: true, base: null, head, files: [...allFiles(cwd)].sort(), ignored: 0, reason: '--all: whole tree' };
  }

  let baseRef = base ?? null;
  let source = 'explicit';
  if (!baseRef) {
    const origin = git(cwd, ['symbolic-ref', '--quiet', '--refs', 'refs/remotes/origin/HEAD']);
    if (origin.status === 0) {
      baseRef = origin.stdout.trim().replace(/^refs\/remotes\//, '');
      source = 'origin/HEAD';
    } else if (ok(cwd, ['rev-parse', '--verify', '--quiet', 'main'])) {
      baseRef = 'main';
      source = 'main';
    } else if (ok(cwd, ['rev-parse', '--verify', '--quiet', 'master'])) {
      baseRef = 'master';
      source = 'master';
    } else if (ok(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD~1'])) {
      baseRef = 'HEAD~1';
      source = 'HEAD~1';
    }
  }

  if (!baseRef) {
    return withScope(
      allFiles(cwd),
      {
        schema: 1,
        git: true,
        complete: true,
        base: null,
        baseSource: 'none',
        head,
        reason: 'no merge base found; scope is the whole tree (use --base to narrow it)',
      },
      ignore.paths,
    );
  }
  if (!ok(cwd, ['rev-parse', '--verify', '--quiet', baseRef])) {
    return { schema: 1, git: true, complete: false, base: baseRef, baseSource: source, head, files: [], error: `unknown base: ${baseRef}` };
  }

  const baseHead = git(cwd, ['rev-parse', `${baseRef}^{commit}`]).stdout.trim();
  if (baseHead === head) {
    return withScope(
      allFiles(cwd),
      {
        schema: 1,
        git: true,
        complete: true,
        base: baseRef,
        baseSource: source,
        head,
        reason: `base ${baseRef} is HEAD; scope is the whole tree`,
      },
      ignore.paths,
    );
  }

  const files = new Set(dirtyFiles(cwd));
  if (baseRef !== 'HEAD') {
    for (const file of list(cwd, ['diff', '--name-only', `${baseRef}...HEAD`])) files.add(file);
  }
  return withScope(files, {
    schema: 1,
    git: true,
    complete: true,
    base: baseRef,
    baseSource: source,
    head,
    reason: `changed vs ${baseRef} (${source}) plus the working tree`,
  }, ignore.paths);
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json', 'all', 'strict-config'], value: ['base'] });
  } catch (e) {
    io.err(`scope: ${e.message}`);
    return 2;
  }
  const result = computeScope(process.cwd(), {
    base: parsed.flags.base,
    all: parsed.flags.all,
    strictConfig: parsed.flags['strict-config'],
  });
  if (result.error) {
    io.err(`scope: ${result.error}`);
    return 2;
  }
  if (parsed.flags.json) {
    io.json(result);
  } else {
    io.out(`scope: ${result.complete ? 'complete' : 'incomplete'} - ${result.files.length} file(s)`);
    io.out(`base: ${result.base ?? '(none)'} (${result.baseSource ?? 'n/a'}) - ${result.reason}`);
    if (result.ignored) io.out(`ignored: ${result.ignored} file(s) by ignorePaths`);
    for (const file of result.files) io.out(file);
  }
  if (!result.complete) io.err(`scope: incomplete: ${result.reason ?? 'scope incomplete'}`);
  return 0;
}