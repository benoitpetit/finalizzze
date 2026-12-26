# The deterministic core

The core is a small zero-dependency Node CLI shipped with the router skill: `skills/finalizzze/core/cli.js` (the `core/` directory beside this skill's `SKILL.md`). It performs the mechanical operations the skills would otherwise do by hand, and its output is the evidence recorded in `.finalizzze/` and in the report.

Run it from the project being finalized:

```bash
node <finalizzze-skill-dir>/core/cli.js <command> [options]
```

The harness gives each skill its base directory; the core lives in the finalizzze router's.

## Commands

| Command | Used by | What it does |
|---|---|---|
| `secret-scan [--path DIR] [--history] [--json]` | audit, git, router | Scans the tree (and, with `--history`, every commit) for the high-confidence secret patterns. JSON carries `coverage` (`complete`/`partial`/`failed`), `coverageReasons`, `skippedBinary` and `history.shallow`; exit 0 only when there are no findings and the coverage is complete, 1 on findings or incomplete coverage; values are truncated. |
| `checks run [--out FILE] [--timeout MS] -- <command...>` | audit | Runs the project checks and records exit codes, durations, output fingerprints, failing test names and `timedOut`/`timeoutMs` (default timeout 120000 ms, exit code 124 on timeout). `outputTail` is redacted (`[redacted:<pattern>]`); a run records an execution and exits 0, it is not a certification — the verdict is the gate. |
| `checks run --config FILE [--out FILE] [--timeout MS]` | audit | Same, from `finalizzze.config.json` (`{"checks": [...]}` or `{"components": [...]}`). Root checks run at the root in addition to component checks; components inherit root checks when they omit them. A non-array `checks` or a non-string component `cwd` is an error (exit 2). |
| `checks detect` / `checks run --detect` | audit | Derives checks from manifests: package.json scripts (test/build/lint/typecheck/check), Makefile `test`, pytest, go.mod, Cargo.toml. `checks run --detect` records them with repo metadata. |
| `checks compare --baseline FILE --current FILE` | report | Compares two records: `same`, `no-regression`, `new-failure` (exit 1), `fixed`, or `missing` when a baseline check was not rerun (exit 1); component commands are keyed by cwd + command + component and new failures name the component. |
| `checks baseline --baseline FILE` | audit, report | Compares the baseline's recorded HEAD/dirty state with the current repo; prints `fresh`/`stale` and the reasons. |
| `quarantine move <path...> --reason R --phase P [--run ID]` | clean, code, docs | Moves files to `.finalizzze/quarantine/<run>/` and records them in `manifest.json` (plus a generated `MANIFEST.md`). Pass `--run <id>` once a run directory exists: one directory per finalizzze run, not one per move. |
| `quarantine list / verify / restore / reconcile / purge` | report | Inspects, proves, restores or purges the quarantine. Purge keeps the manifest in `.../purged/<run>.json`. |
| `verdict [--from .finalizzze] [--profile P] [--json] [--strict]` | report | Computes `READY` / `NO_REGRESSION` / `UNVERIFIED` / `BLOCKED` from the recorded evidence. |
| `audit-az init [--out FILE] [--inventory FILE]` | report (strict) | Generates one mandatory item per inventory line (all `unverified`), named `slug(requirement)` (area is grouping only, order irrelevant), and records the requirements fingerprint (sha256 of the sorted full requirement texts, in `inventorySha256`). Duplicate requirement texts are refused. |
| `audit-az update --out FILE --updates UPDATES.json` | report (strict) | Records statuses for the initial/final phases. |
| `audit-az validate [--out FILE] [--inventory FILE]` / `audit-az seal [--out FILE] [--inventory FILE]` | report (strict) | Validates the shape, requirements coverage and fingerprint; `seal` closes the final phase and refuses a non-pass item, a missing/added/changed requirement (naming the requirement text), duplicate requirements, or a stale fingerprint (re-run `init`/`update`). Legacy evidence without a fingerprint is compared by requirements multiset and keeps its old names. |
| `docs check [--path FILE]... [--strict] [--json]` | report | Checks relative links/images, `npm run`/`npm <script>` names and `npm <name>` shorthands that are scripts (known npm commands including `docs`/`create`, not `yank`, and dash flags like `npm --version` are not scripts), ignores comments inside fenced code, reports a missing/invalid package.json as a clean error, accepts a positional file, and warns on unknown `.finalizzze/` typos (known runtime files/quarantine are exempt); links into it still error. `--strict` makes warnings fail. |
| `scope [--base REF] [--all] [--strict-config] [--json]` | quick | Lists the files a quick run touches: diff vs the base (`origin/HEAD`, else `main`/`master`, else `HEAD~1`) plus staged/unstaged/untracked, minus root `ignorePaths`; no base means the whole tree minus `ignorePaths`, and `--all` bypasses the exclusion and includes everything. It always reads/validates the config: invalid JSON, a non-object config (`null`, array, scalar) or a bad `ignorePaths` shape exits 2 even with `--all`; other invalid keys are ignored unless `--strict-config`, which validates the whole config and exits 2 naming the errors. If `ignorePaths` excludes every file the result is incomplete (`complete:false`, exit 0) instead of an empty complete scope; `--all` is the way to see the tree. Outside a git work tree the whole tree is in scope, and `--all` bypasses `ignorePaths`. |
| `report init [--md FILE]` | report | Writes a report skeleton with machine evidence; refuses to overwrite an existing report. |
| `report [--from .finalizzze] [--json-out FILE] [--md-append FILE]` | report | Aggregates the evidence into the machine report (with baseline freshness and component summaries) and appends a `## Verification (machine)` section. |
| `skills lint [--root DIR]` | installer, CI | Validates skill frontmatter and router references; the same rules as `scripts/validate-skills.js`, shared by the installer and CI. |

## Evidence conventions

The skills write the core's output to fixed paths so the verdict can read it:

- `.finalizzze/checks-baseline.json` - `checks run --out` at the start of the run; includes the repo HEAD/dirty state so `checks baseline` / the report can tell a fresh baseline from a stale one.
- `.finalizzze/checks-current.json` - `checks run --out` after the last change.
- `.finalizzze/secrets.json` - `secret-scan --json` redirected (tree, and `--history` when required).
- `.finalizzze/audit-az.json` - structured A-Z audit evidence required by the `strict` profile (`schema: 1`, `initial` and `final` each with a non-empty `at` and item list, statuses `pass|fail|missing|ignored|unverified`). Generate it with `audit-az init` from the inventory; it records a requirements fingerprint (sha256 of the sorted full requirement texts; reformat-only changes do not invalidate it; added/removed/changed requirements do), and `seal` requires every inventory line in the final phase, every final item `pass`, and an unchanged fingerprint. Item names are `slug(requirement)` and the area is display-only; a fingerprint mismatch means the requirements changed, so re-run `init` (old evidence with a fingerprint needs a one-time re-init; evidence without one seals when the requirements match).
- `.finalizzze/release.json` - structured release-check evidence required by the `strict` profile (`schema: 1`, non-empty `at`, item list, every item `pass`).
- `.finalizzze/report.json` - `report --json-out`; includes the component summary and the baseline freshness.

## Monorepo components

`finalizzze.config.json` can list `components: [{path, checks?}]`. Each component's checks run in that component's cwd (root checks inherit when `checks` is omitted) and appear in the report per component with their passing/failing counts. Components accept `path`/`checks` only; `ignorePaths`/`protectedPaths` are root-level and apply to repo-wide scans/quarantine, not per component. The verdict still rolls the components up: a new failure in any component is a new failure for the repo.

## Fallback

If Node is not available (the installer itself works without it), follow the manual procedure written in each skill and record `core: skipped (node not found)` in the report. The core is a proof, never a new single point of failure.
