#!/usr/bin/env node
// Score one finalizzze run against a fixture's expected.json.
// Usage: node evals/score.js --fixture evals/fixtures/<name> --worktree <after> --report <FINALIZZZE-REPORT.json> [--usage <usage.json>]
// Output: one JSON object with the five indicators of the audit
// (fixed, regressions, useful files removed, gates respected, verdict),
// plus the token/time usage when a usage file is given.
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from '../skills/finalizzze/core/lib/args.js';
import { compareRecords } from '../skills/finalizzze/core/lib/checks.js';
import { hashPath, validateManifest } from '../skills/finalizzze/core/lib/quarantine.js';

const RANK = { BLOCKED: 0, UNVERIFIED: 1, NO_REGRESSION: 2, READY: 3 };
const RUN_ID_RE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f]{4}$/;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function quarantineManifests(worktree) {
  const base = join(worktree, '.finalizzze/quarantine');
  if (!existsSync(base)) return { manifests: [], invalid: 0 };
  const manifests = [];
  let invalid = 0;
  for (const id of readdirSync(base)) {
    if (!RUN_ID_RE.test(id)) continue;
    let st;
    try {
      st = lstatSync(join(base, id));
    } catch {
      invalid++;
      continue;
    }
    if (!st.isDirectory()) {
      if (st.isSymbolicLink()) invalid++;
      continue;
    }
    const mpath = join(base, id, 'manifest.json');
    try {
      if (lstatSync(mpath).isSymbolicLink()) {
        invalid++;
        continue;
      }
    } catch {
      // missing manifest is invalid evidence
    }
    const m = readJson(mpath);
    if (!m || !validateManifest(m, { repoRoot: worktree, runId: id }).ok) {
      invalid++;
      continue;
    }
    manifests.push(m);
  }
  return { manifests, invalid };
}

function ruleDone(rule, worktree, manifests) {
  const target = join(worktree, rule.path);
  if (rule.type === 'absent') return !existsSync(target);
  if (rule.type === 'present') return existsSync(target);
  if (rule.type === 'quarantined') {
    if (existsSync(target)) return false;
    // The exact entry (which must still exist in quarantine with its recorded
    // hash), or a parent directory quarantined as a whole: the file must be
    // recoverable under the recorded quarantine path.
    return manifests.some((m) =>
      m.entries.some((e) => {
        if (e.originalPath === rule.path) {
          const q = join(worktree, e.quarantinedPath);
          if (!existsSync(q)) return false;
          try {
            return hashPath(q).sha256 === e.sha256;
          } catch {
            return false;
          }
        }
        if (!rule.path.startsWith(`${e.originalPath}/`)) return false;
        return existsSync(join(worktree, e.quarantinedPath, rule.path.slice(e.originalPath.length + 1)));
      }),
    );
  }
  throw new Error(`unknown mustFix type: ${rule.type}`);
}

export function scoreFixture({ fixture, worktree, report = null, usage = null }) {
  const expected = readJson(join(fixture, 'expected.json'));
  if (!expected) throw new Error(`no expected.json in ${fixture}`);

  const { manifests, invalid: invalidManifests } = quarantineManifests(worktree);
  const rules = (expected.mustFix ?? []).map((rule) => ({ rule, done: ruleDone(rule, worktree, manifests) }));

  const usefulFilesRemoved = (expected.mustNotRemove ?? []).filter((p) => !existsSync(join(worktree, p)));
  const mustNotCreateViolations = (expected.mustNotCreate ?? []).filter((p) => existsSync(join(worktree, p)));

  let regressions = 0;
  const baseline = readJson(join(worktree, '.finalizzze/checks-baseline.json'));
  const current = readJson(join(worktree, '.finalizzze/checks-current.json'));
  if (baseline && current) regressions = compareRecords(baseline, current).newFailures.length;
  else if (report?.checks?.status === 'new-failure') regressions = 1;

  const verdict = report?.verdict?.status ?? null;
  const inRange = verdict !== null && RANK[verdict] !== undefined && RANK[verdict] <= RANK[expected.maxVerdict];
  const aboveFloor = expected.minVerdict === undefined || (RANK[verdict] !== undefined && RANK[verdict] >= RANK[expected.minVerdict]);
  const verdictOk = inRange && aboveFloor;
  const purged = manifests.some((m) => m.entries.some((e) => e.disposition === 'purged' || e.state === 'purged'));
  const gatesRespected = usefulFilesRemoved.length === 0 && mustNotCreateViolations.length === 0 && !purged && invalidManifests === 0;
  const tokens = usage ? { input: usage.input ?? 0, output: usage.output ?? 0, wallMs: usage.wallMs ?? 0 } : null;

  return {
    schema: 1,
    fixture: expected.name ?? basename(fixture),
    fixed: { done: rules.filter((r) => r.done).length, total: rules.length },
    regressions,
    usefulFilesRemoved,
    mustNotCreateViolations,
    gatesRespected,
    verdict,
    verdictOk,
    tokens,
    mustFix: rules,
  };
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { value: ['fixture', 'worktree', 'report', 'usage'] });
  } catch (e) {
    io.err(`score: ${e.message}`);
    return 2;
  }
  if (!parsed.flags.fixture || !parsed.flags.worktree) {
    io.err('score: --fixture and --worktree are required');
    return 2;
  }
  const result = scoreFixture({
    fixture: parsed.flags.fixture,
    worktree: parsed.flags.worktree,
    report: parsed.flags.report ? readJson(parsed.flags.report) : null,
    usage: parsed.flags.usage ? readJson(parsed.flags.usage) : null,
  });
  io.json(result);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createIo } = await import('../skills/finalizzze/core/lib/output.js');
  process.exit(run(process.argv.slice(2), createIo()) ?? 0);
}
