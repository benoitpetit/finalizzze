// Transactional quarantine: manifest.json is the record, MANIFEST.md is its
// human rendering. A move is recorded as pending before touching the disk, so
// an interrupted run never loses a file (reconciliation lands in Task 2.5).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.js';
import { loadConfigStrict } from './config.js';
import { globToRegExp } from './glob.js';

const QROOT = '.finalizzze/quarantine';
export const RUN_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;

const rootDir = () => resolve(process.cwd());
const toPosix = (p) => p.split(sep).join('/');
const manifestPath = (runId) => join(rootDir(), QROOT, runId, 'manifest.json');

// lstat-based: a dangling symlink still occupies the path.
function entryExists(p) {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function normalizeRepoPath(p) {
  const abs = resolve(p);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

// A manifest is untrusted input: every path it carries must stay inside the
// repository and inside its own run directory before anything touches disk.
export function validateManifest(manifest, { repoRoot, runId } = {}) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { ok: false, errors: ['manifest is not an object'] };
  }
  if (manifest.schema !== 1) errors.push(`unsupported schema: ${JSON.stringify(manifest.schema)}`);
  if (typeof manifest.runId !== 'string' || !RUN_ID_RE.test(manifest.runId)) {
    errors.push(`invalid runId: ${JSON.stringify(manifest.runId)}`);
  } else if (runId !== undefined && manifest.runId !== runId) {
    errors.push(`runId mismatch: manifest has ${manifest.runId}, expected ${runId}`);
  }
  if (typeof manifest.repoRoot !== 'string' || !manifest.repoRoot) {
    errors.push('missing repoRoot');
  } else if (normalizeRepoPath(manifest.repoRoot) !== normalizeRepoPath(repoRoot ?? rootDir())) {
    errors.push(`repoRoot mismatch: manifest has ${manifest.repoRoot}`);
  }
  if (!Array.isArray(manifest.entries)) {
    errors.push('entries is not an array');
    return { ok: false, errors };
  }
  const seen = new Set();
  manifest.entries.forEach((e, i) => {
    const at = `entries[${i}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) {
      errors.push(`${at}: not an object`);
      return;
    }
    const op = e.originalPath;
    if (typeof op !== 'string' || !op) {
      errors.push(`${at}: originalPath is empty`);
    } else {
      if (isAbsolute(op) || op.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(op)) errors.push(`${at}: originalPath is absolute: ${op}`);
      const segs = op.split('/');
      if (segs.some((s) => s === '' || s === '.' || s === '..')) errors.push(`${at}: originalPath has an empty, '.' or '..' segment: ${op}`);
      if (segs[0] === '.git' || segs[0] === '.finalizzze') errors.push(`${at}: originalPath is inside tool state: ${op}`);
      if (seen.has(op)) errors.push(`${at}: duplicate originalPath: ${op}`);
      seen.add(op);
    }
    if (typeof manifest.runId === 'string' && typeof op === 'string' && op) {
      const expected = `${QROOT}/${manifest.runId}/${op}`;
      if (e.quarantinedPath !== expected) errors.push(`${at}: quarantinedPath does not match the run relation (expected ${expected})`);
    }
    if (typeof e.sha256 !== 'string' || !/^[0-9a-fA-F]{64}$/.test(e.sha256)) errors.push(`${at}: sha256 is not 64 hex characters`);
    if (!['pending', 'moved', 'restored', 'purged'].includes(e.state)) errors.push(`${at}: invalid state: ${JSON.stringify(e.state)}`);
  });
  return { ok: errors.length === 0, errors };
}

// True when a parent component of abs (relative to root) is a symlink: the
// path would escape through the link. The final component may be a symlink
// payload; parents may not. Missing components stop the walk (nothing below
// them exists yet).
export function hasSymlinkParent(abs, root = rootDir()) {
  const base = resolve(root);
  const rel = relative(base, resolve(abs));
  if (!rel) return false;
  if (rel === '..' || rel.startsWith(`..${sep}`)) return true;
  const parts = rel.split(sep);
  let cur = base;
  for (const part of parts.slice(0, -1)) {
    cur = join(cur, part);
    try {
      if (lstatSync(cur).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// Copy a file, a directory tree or a symlink (cpSync fails on a dangling link).
function copyEntry(src, dest) {
  mkdirSync(dirname(dest), { recursive: true });
  if (lstatSync(src).isSymbolicLink()) symlinkSync(readlinkSync(src), dest);
  else cpSync(src, dest, { recursive: true });
}

function runIds() {
  const base = join(rootDir(), QROOT);
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((n) => {
      if (!RUN_ID_RE.test(n)) return false;
      try {
        return lstatSync(join(base, n)).isDirectory();
      } catch {
        return false;
      }
    })
    .sort();
}

function newRunId() {
  const d = new Date();
  const p = (n, w = 2) => String(n).padStart(w, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  let id;
  do {
    id = `${stamp}-${randomBytes(2).toString('hex')}`;
  } while (existsSync(join(rootDir(), QROOT, id)));
  return id;
}

// Distinguishes a missing manifest from a present-but-invalid one, so callers
// can report integrity problems instead of silently treating them as absent.
function loadManifest(runId) {
  if (!RUN_ID_RE.test(runId)) return { status: 'invalid', errors: [`invalid runId: ${runId}`] };
  const root = rootDir();
  const p = manifestPath(runId);
  if (hasSymlinkParent(p, root)) return { status: 'invalid', errors: ['symlink component in manifest path'] };
  if (!existsSync(p)) return { status: 'missing', errors: [] };
  try {
    if (lstatSync(p).isSymbolicLink()) return { status: 'invalid', errors: ['manifest.json is a symlink'] };
  } catch {
    return { status: 'missing', errors: [] };
  }
  let m;
  try {
    m = JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return { status: 'invalid', errors: ['manifest unreadable'] };
  }
  const v = validateManifest(m, { repoRoot: root, runId });
  if (!v.ok) return { status: 'invalid', manifest: m, errors: v.errors };
  return { status: 'ok', manifest: m, errors: [] };
}

function renderManifestMd(m) {
  const cell = (s) => String(s).replace(/\|/g, '\\|');
  const rows = m.entries.map(
    (e) => `| \`${e.originalPath}\` | \`${e.quarantinedPath}\` | ${cell(e.reason)} | ${e.phase} | \`${e.sha256.slice(0, 16)}…\` | ${e.disposition} |`,
  );
  return [
    `# Quarantine manifest - ${m.runId}`,
    '',
    `Session: ${m.session} - created ${m.createdAt} - repo: ${m.repoRoot}`,
    '',
    '| Path | Quarantined as | Reason | Phase | SHA-256 | Disposition |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

function saveManifest(m) {
  const p = manifestPath(m.runId);
  if (hasSymlinkParent(p, rootDir())) throw new Error(`refusing to write a manifest through a symlinked directory: ${m.runId}`);
  mkdirSync(dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(m, null, 2)}\n`);
  renameSync(tmp, p);
  writeFileSync(join(dirname(p), 'MANIFEST.md'), renderManifestMd(m));
}

// One hash for a file or a whole directory tree: sorted relative paths plus
// contents, so a restore can prove the tree is byte-identical.
export function hashPath(abs) {
  const h = createHash('sha256');
  let size = 0;
  const walk = (p, rel) => {
    const st = lstatSync(p);
    if (st.isDirectory()) {
      for (const name of readdirSync(p).sort()) walk(join(p, name), rel ? `${rel}/${name}` : name);
    } else if (st.isFile()) {
      const buf = readFileSync(p);
      size += buf.length;
      h.update(`${rel}\0`);
      h.update(buf);
      h.update('\0');
    } else if (st.isSymbolicLink()) {
      const target = readlinkSync(p);
      size += Buffer.byteLength(target);
      h.update(`${rel}\0symlink\0${target}\0`);
    } else {
      throw new Error(`not a file, directory or symlink: ${p}`);
    }
  };
  walk(abs, '');
  return { sha256: h.digest('hex'), size };
}

function warnIfNotIgnored(io) {
  const r = spawnSync('git', ['-C', rootDir(), 'check-ignore', '-q', '.finalizzze'], { encoding: 'utf8' });
  if (r.status === 1) io.err('warning: .finalizzze/ is not gitignored; add it before committing');
}

// Resolve entries left pending by an interruption: the file is already in the
// quarantine (finish the record), or still in place (retry the move), or in
// both places (leave it pending: a human must decide).
function reconcileOne(m) {
  const root = rootDir();
  let changed = false;
  for (const e of m.entries) {
    if (e.state !== 'pending') continue;
    const src = join(root, e.originalPath);
    const q = join(root, e.quarantinedPath);
    if (hasSymlinkParent(src, root) || hasSymlinkParent(q, root)) continue;
    if (entryExists(q) && !entryExists(src)) {
      e.state = 'moved';
      e.movedAt ??= new Date().toISOString();
      changed = true;
    } else if (entryExists(src) && !entryExists(q)) {
      try {
        mkdirSync(dirname(q), { recursive: true });
        renameSync(src, q);
        e.state = 'moved';
        e.movedAt = new Date().toISOString();
        changed = true;
      } catch {
        // stays pending, reported by verify
      }
    }
  }
  if (changed) saveManifest(m);
  return changed;
}

function move(paths, flags, io) {
  if (!flags.reason || !flags.phase) {
    io.err('quarantine move: --reason and --phase are required');
    return 2;
  }
  if (!paths.length) {
    io.err('quarantine move: give at least one path');
    return 2;
  }
  const root = rootDir();
  const { config, error: configError } = loadConfigStrict(join(root, 'finalizzze.config.json'));
  if (configError) {
    io.err(`quarantine move: ${configError}`);
    return 2;
  }
  const runId = flags.run ?? newRunId();
  let manifest = null;
  if (flags.run) {
    const loaded = loadManifest(runId);
    if (loaded.status === 'missing') {
      io.err(`quarantine move: unknown run: ${runId}`);
      return 1;
    }
    if (loaded.status !== 'ok') {
      io.err(`quarantine move: invalid manifest (${runId}): ${loaded.errors.join('; ')}`);
      return 1;
    }
    manifest = loaded.manifest;
  }
  if (!manifest) {
    manifest = { schema: 1, runId, session: randomUUID(), createdAt: new Date().toISOString(), repoRoot: root, entries: [] };
    warnIfNotIgnored(io);
  }

  const protectedRes = (config?.protectedPaths ?? []).map(globToRegExp);

  const moved = [];
  for (const given of paths) {
    const abs = resolve(root, given);
    const rel = toPosix(relative(root, abs));
    if (!rel || rel === '..' || rel.startsWith('../') || rel === '.git' || rel.startsWith('.git/') || rel === '.finalizzze' || rel.startsWith('.finalizzze/')) {
      io.err(`quarantine move: refusing a path outside the repository or inside tool state: ${given}`);
      return 1;
    }
    if (protectedRes.some((re) => re.test(rel))) {
      io.err(`quarantine move: protected by finalizzze.config.json: ${rel}`);
      return 1;
    }
    if (!existsSync(abs)) {
      io.err(`quarantine move: no such path: ${given}`);
      return 1;
    }
    if (manifest.entries.some((e) => e.originalPath === rel)) {
      io.err(`quarantine move: already quarantined in this run: ${rel}`);
      return 1;
    }
    const qrel = `${QROOT}/${runId}/${rel}`;
    const qabs = join(root, qrel);
    if (entryExists(qabs)) {
      io.err(`quarantine move: target already exists: ${qrel}`);
      return 1;
    }
    if (hasSymlinkParent(abs, root) || hasSymlinkParent(qabs, root)) {
      io.err(`quarantine move: refusing a path through a symlinked directory: ${given}`);
      return 1;
    }

    const { sha256, size } = hashPath(abs);
    const entry = {
      originalPath: rel,
      quarantinedPath: qrel,
      reason: flags.reason,
      phase: flags.phase,
      sha256,
      size,
      state: 'pending',
      disposition: 'kept',
      movedAt: null,
    };
    manifest.entries.push(entry);
    saveManifest(manifest); // record the intent before touching the disk

    mkdirSync(dirname(qabs), { recursive: true });
    try {
      renameSync(abs, qabs);
    } catch (e) {
      if (e.code !== 'EXDEV') {
        io.err(`quarantine move: cannot move ${rel}: ${e.message}`);
        return 1;
      }
      copyEntry(abs, qabs);
      rmSync(abs, { recursive: true, force: true });
    }
    entry.state = 'moved';
    entry.movedAt = new Date().toISOString();
    saveManifest(manifest);
    moved.push(entry);
  }

  const out = { schema: 1, runId, manifestPath: toPosix(relative(root, manifestPath(runId))), entries: moved };
  if (flags.json) io.json(out);
  else for (const e of moved) io.out(`quarantined ${e.originalPath} -> ${e.quarantinedPath} (${e.sha256.slice(0, 12)}…)`);
  return 0;
}

function list(flags, io) {
  const ids = flags.run ? [flags.run] : runIds();
  const runs = [];
  const invalid = [];
  for (const id of ids) {
    const loaded = loadManifest(id);
    if (loaded.status === 'ok') runs.push(loaded.manifest);
    else if (loaded.status === 'invalid') invalid.push({ runId: id, errors: loaded.errors });
  }
  if (flags.json) {
    io.json({ schema: 1, runs, invalid });
    return 0;
  }
  if (!runs.length && !invalid.length) io.out('no quarantine runs');
  for (const m of runs) {
    io.out(`${m.runId}  ${m.entries.length} entr${m.entries.length === 1 ? 'y' : 'ies'}`);
    for (const e of m.entries) io.out(`  ${e.disposition}  ${e.originalPath}`);
  }
  for (const inv of invalid) io.err(`invalid manifest (${inv.runId}): ${inv.errors.join('; ')}`);
  return 0;
}

function restore(paths, flags, io) {
  const root = rootDir();
  const ids = flags.run ? [flags.run] : runIds();
  const plans = [];
  for (const id of ids) {
    const loaded = loadManifest(id);
    if (loaded.status === 'missing') continue;
    if (loaded.status !== 'ok') {
      io.err(`quarantine restore: invalid manifest (${id}): ${loaded.errors.join('; ')}`);
      return 1;
    }
    const m = loaded.manifest;
    const selected = m.entries.filter((e) => {
      if (e.state === 'restored' || e.state === 'purged' || e.disposition === 'restored') return false;
      return flags.all || paths.includes(e.originalPath);
    });
    // Validate every selected entry before touching the disk, so a refused
    // manifest never leaves a half-restored run behind.
    for (const e of selected) {
      if (hasSymlinkParent(join(root, e.quarantinedPath), root)) {
        io.err(`quarantine restore: refusing a quarantine path through a symlinked directory: ${e.originalPath}`);
        return 1;
      }
      if (hasSymlinkParent(join(root, e.originalPath), root)) {
        io.err(`quarantine restore: refusing a destination through a symlinked directory: ${e.originalPath}`);
        return 1;
      }
    }
    plans.push({ m, selected });
  }
  const restored = [];
  for (const { m, selected } of plans) {
    reconcileOne(m);
    for (const e of selected) {
      const q = join(root, e.quarantinedPath);
      if (!entryExists(q)) {
        io.err(`quarantine restore: missing from quarantine: ${e.originalPath}`);
        return 1;
      }
      if (hashPath(q).sha256 !== e.sha256) {
        io.err(`quarantine restore: sha256 mismatch, refusing: ${e.originalPath}`);
        return 1;
      }
      let target = join(root, e.originalPath);
      if (entryExists(target)) {
        if (flags.force) {
          // Never follow the existing entry: a symlink there could point outside.
          if (lstatSync(target).isSymbolicLink()) unlinkSync(target);
          else rmSync(target, { recursive: true, force: true });
        } else if (flags.suffix) {
          let n = 1;
          while (existsSync(`${target}.restored-${n}`)) n++;
          target = `${target}.restored-${n}`;
        } else {
          io.err(`quarantine restore: destination exists (use --force or --suffix): ${e.originalPath}`);
          return 1;
        }
      }
      copyEntry(q, target);
      rmSync(q, { recursive: true, force: true });
      e.disposition = 'restored';
      e.state = 'restored';
      e.restoredAt = new Date().toISOString();
      e.restoredTo = toPosix(relative(root, target));
      saveManifest(m);
      restored.push(e);
    }
  }
  if (!restored.length) {
    io.err('quarantine restore: nothing matched');
    return 1;
  }
  if (flags.json) io.json({ schema: 1, restored });
  else for (const e of restored) io.out(`restored ${e.originalPath}${e.restoredTo !== e.originalPath ? ` -> ${e.restoredTo}` : ''}`);
  return 0;
}

function reconcile(flags, io) {
  const ids = flags.run ? [flags.run] : runIds();
  const entries = [];
  for (const id of ids) {
    const loaded = loadManifest(id);
    if (loaded.status === 'missing') continue;
    if (loaded.status !== 'ok') {
      io.err(`quarantine reconcile: invalid manifest (${id}): ${loaded.errors.join('; ')}`);
      return 1;
    }
    const m = loaded.manifest;
    reconcileOne(m);
    entries.push(...m.entries.map((e) => ({ runId: id, ...e })));
  }
  if (flags.json) io.json({ schema: 1, entries });
  else for (const e of entries) io.out(`${e.state}  ${e.originalPath}`);
  return 0;
}

function purge(flags, io) {
  if (!flags.run) {
    io.err('quarantine purge: --run is required');
    return 2;
  }
  if (!flags.yes) {
    io.err('quarantine purge: --yes is required');
    return 2;
  }
  const root = rootDir();
  const loaded = loadManifest(flags.run);
  if (loaded.status === 'missing') {
    io.err(`quarantine purge: unknown run: ${flags.run}`);
    return 1;
  }
  if (loaded.status !== 'ok') {
    io.err(`quarantine purge: invalid manifest (${flags.run}): ${loaded.errors.join('; ')}`);
    return 1;
  }
  const m = loaded.manifest;
  for (const e of m.entries) {
    if (e.state === 'restored') continue;
    const q = join(root, e.quarantinedPath);
    if (hasSymlinkParent(q, root)) {
      io.err(`quarantine purge: refusing a quarantine path through a symlinked directory: ${e.originalPath}`);
      return 1;
    }
    if (!entryExists(q)) continue;
    if (hashPath(q).sha256 !== e.sha256) {
      io.err(`quarantine purge: sha256 mismatch, refusing: ${e.originalPath}`);
      return 1;
    }
  }
  const histDir = join(root, QROOT, 'purged');
  if (entryExists(histDir) && lstatSync(histDir).isSymbolicLink()) {
    io.err('quarantine purge: refusing a symlinked history directory');
    return 1;
  }
  mkdirSync(histDir, { recursive: true });
  const hist = join(histDir, `${m.runId}.json`);
  writeFileSync(hist, `${JSON.stringify({ ...m, purgedAt: new Date().toISOString() }, null, 2)}\n`);
  rmSync(join(root, QROOT, m.runId), { recursive: true, force: true });
  if (flags.json) io.json({ schema: 1, runId: m.runId, history: toPosix(relative(root, hist)) });
  else io.out(`purged ${m.runId} (manifest kept at ${toPosix(relative(root, hist))})`);
  return 0;
}

function verify(flags, io) {
  const root = rootDir();
  const ids = flags.run ? [flags.run] : runIds();
  const issues = [];
  let checked = 0;
  for (const id of ids) {
    const loaded = loadManifest(id);
    if (loaded.status === 'missing') {
      issues.push({ runId: id, path: null, problem: 'manifest missing or unreadable' });
      continue;
    }
    if (loaded.status !== 'ok') {
      issues.push({ runId: id, path: null, problem: `invalid manifest: ${loaded.errors.join('; ')}` });
      continue;
    }
    const m = loaded.manifest;
    for (const e of m.entries) {
      if (e.state === 'pending') {
        issues.push({ runId: id, path: e.originalPath, problem: 'pending (interrupted move; run reconcile)' });
        continue;
      }
      if (e.state === 'restored' || e.state === 'purged') continue;
      const abs = join(root, e.quarantinedPath);
      if (hasSymlinkParent(abs, root)) {
        issues.push({ runId: id, path: e.originalPath, problem: 'symlink component in quarantine path' });
        continue;
      }
      if (!entryExists(abs)) {
        issues.push({ runId: id, path: e.originalPath, problem: 'missing from quarantine' });
        continue;
      }
      let sha;
      try {
        sha = hashPath(abs).sha256;
      } catch (err) {
        issues.push({ runId: id, path: e.originalPath, problem: err.message });
        continue;
      }
      checked++;
      if (sha !== e.sha256) issues.push({ runId: id, path: e.originalPath, problem: 'sha256 mismatch' });
    }
  }
  const ok = issues.length === 0;
  if (flags.json) {
    io.json({ schema: 1, ok, checked, issues });
  } else {
    for (const i of issues) io.out(`${i.runId} ${i.path ?? '-'}  ${i.problem}`);
    io.out(`${checked} entr${checked === 1 ? 'y' : 'ies'} verified, ${issues.length} issue(s)`);
  }
  return ok ? 0 : 1;
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, {
      boolean: ['json', 'all', 'yes', 'force', 'suffix'],
      value: ['reason', 'phase', 'run'],
    });
  } catch (e) {
    io.err(`quarantine: ${e.message}`);
    return 2;
  }
  const [sub, ...paths] = parsed.positionals;
  if (sub === 'move') return move(paths, parsed.flags, io);
  if (sub === 'list') return list(parsed.flags, io);
  if (sub === 'verify') return verify(parsed.flags, io);
  if (sub === 'restore') return restore(paths, parsed.flags, io);
  if (sub === 'reconcile') return reconcile(parsed.flags, io);
  if (sub === 'purge') return purge(parsed.flags, io);
  io.err(`quarantine: unknown subcommand: ${sub ?? '(none)'} (expected move, list, verify, restore, reconcile or purge)`);
  return 2;
}
