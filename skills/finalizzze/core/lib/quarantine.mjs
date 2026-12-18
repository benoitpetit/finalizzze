// Transactional quarantine: manifest.json is the record, MANIFEST.md is its
// human rendering. A move is recorded as pending before touching the disk, so
// an interrupted run never loses a file (reconciliation lands in Task 2.5).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from './args.mjs';

const QROOT = '.finalizzze/quarantine';
const RUN_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;

const rootDir = () => resolve(process.cwd());
const toPosix = (p) => p.split(sep).join('/');
const manifestPath = (runId) => join(rootDir(), QROOT, runId, 'manifest.json');

function runIds() {
  const base = join(rootDir(), QROOT);
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((n) => RUN_ID_RE.test(n) && statSync(join(base, n)).isDirectory()).sort();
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

function loadManifest(runId) {
  const p = manifestPath(runId);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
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
    } else {
      throw new Error(`not a file or directory: ${p}`);
    }
  };
  walk(abs, '');
  return { sha256: h.digest('hex'), size };
}

function warnIfNotIgnored(io) {
  const r = spawnSync('git', ['-C', rootDir(), 'check-ignore', '-q', '.finalizzze'], { encoding: 'utf8' });
  if (r.status === 1) io.err('warning: .finalizzze/ is not gitignored; add it before committing');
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
  const runId = flags.run ?? newRunId();
  let manifest = loadManifest(runId);
  if (flags.run && !manifest) {
    io.err(`quarantine move: unknown run: ${runId}`);
    return 1;
  }
  if (!manifest) {
    manifest = { schema: 1, runId, session: randomUUID(), createdAt: new Date().toISOString(), repoRoot: root, entries: [] };
    warnIfNotIgnored(io);
  }

  const moved = [];
  for (const given of paths) {
    const abs = resolve(root, given);
    const rel = toPosix(relative(root, abs));
    if (!rel || rel === '..' || rel.startsWith('../') || rel === '.git' || rel.startsWith('.git/') || rel === '.finalizzze' || rel.startsWith('.finalizzze/')) {
      io.err(`quarantine move: refusing a path outside the repository or inside tool state: ${given}`);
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
    if (existsSync(qabs)) {
      io.err(`quarantine move: target already exists: ${qrel}`);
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
      cpSync(abs, qabs, { recursive: true });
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
  const runs = (flags.run ? [flags.run] : runIds()).map((id) => loadManifest(id)).filter(Boolean);
  if (flags.json) {
    io.json({ schema: 1, runs });
    return 0;
  }
  if (!runs.length) io.out('no quarantine runs');
  for (const m of runs) {
    io.out(`${m.runId}  ${m.entries.length} entr${m.entries.length === 1 ? 'y' : 'ies'}`);
    for (const e of m.entries) io.out(`  ${e.disposition}  ${e.originalPath}`);
  }
  return 0;
}

function verify(flags, io) {
  const ids = flags.run ? [flags.run] : runIds();
  const issues = [];
  let checked = 0;
  for (const id of ids) {
    const m = loadManifest(id);
    if (!m) {
      issues.push({ runId: id, path: null, problem: 'manifest missing or unreadable' });
      continue;
    }
    for (const e of m.entries) {
      if (e.state === 'restored' || e.state === 'purged') continue;
      const abs = join(rootDir(), e.quarantinedPath);
      if (!existsSync(abs)) {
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
    parsed = parseArgs(argv, { boolean: ['json'], value: ['reason', 'phase', 'run'] });
  } catch (e) {
    io.err(`quarantine: ${e.message}`);
    return 2;
  }
  const [sub, ...paths] = parsed.positionals;
  if (sub === 'move') return move(paths, parsed.flags, io);
  if (sub === 'list') return list(parsed.flags, io);
  if (sub === 'verify') return verify(parsed.flags, io);
  io.err(`quarantine: unknown subcommand: ${sub ?? '(none)'} (expected move, list or verify)`);
  return 2;
}
