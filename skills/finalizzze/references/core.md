# The deterministic core

The core is a small zero-dependency Node CLI shipped with the router skill: `core/cli.js`, next to this skill's `SKILL.md`. It performs the mechanical operations the skills would otherwise do by hand, and its output is the evidence recorded in `.finalizzze/` and in the report.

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
| `checks run --config FILE [--out FILE] [--timeout MS]` | audit | Same, from `finalizzze.config.json` (`{"checks": [...]}`). |
| `checks compare --baseline FILE --current FILE` | report | Compares two records: `same`, `no-regression`, `new-failure` (exit 1) or `fixed`. |
| `quarantine move <path...> --reason R --phase P [--run ID]` | clean, code, docs | Moves files to `.finalizzze/quarantine/<run>/` and records them in `manifest.json` (plus a generated `MANIFEST.md`). Pass `--run <id>` once a run directory exists: one directory per finalizzze run, not one per move. |
| `quarantine list / verify / restore / reconcile / purge` | report | Inspects, proves, restores or purges the quarantine. Purge keeps the manifest in `.../purged/<run>.json`. |
| `verdict [--from .finalizzze] [--profile P] [--json] [--strict]` | report | Computes `READY` / `NO_REGRESSION` / `UNVERIFIED` / `BLOCKED` from the recorded evidence. |
| `report [--from .finalizzze] [--json-out FILE] [--md-append FILE]` | report | Aggregates the evidence into the machine report and appends a `## Verification (machine)` section to the Markdown report. |

## Evidence conventions

The skills write the core's output to fixed paths so the verdict can read it:

- `.finalizzze/checks-baseline.json` - `checks run --out` at the start of the run.
- `.finalizzze/checks-current.json` - `checks run --out` after the last change.
- `.finalizzze/secrets.json` - `secret-scan --json` redirected (tree, and `--history` when required).
- `.finalizzze/audit-az.json` - structured A-Z audit evidence required by the `strict` profile (`schema: 1`, `initial` and `final` each with a non-empty `at` and item list, statuses `pass|fail|missing|ignored|unverified`).
- `.finalizzze/release.json` - structured release-check evidence required by the `strict` profile (`schema: 1`, non-empty `at`, item list, every item `pass`).
- `.finalizzze/report.json` - `report --json-out`.

## Fallback

If Node is not available (the installer itself works without it), follow the manual procedure written in each skill and record `core: skipped (node not found)` in the report. The core is a proof, never a new single point of failure.
