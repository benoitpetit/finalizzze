# Configuration and profiles

`finalizzze.config.json` at the project root, read by the core (`skills/finalizzze/core/cli.js config show|validate`) and by the skills. Precedence: CLI flag > config file > default. Unknown keys warn; invalid values are an error (exit 2).

## Schema

| Key | Type | Default | Meaning |
|---|---|---|---|
| `profile` | `quick` / `standard` / `strict` | `standard` | How far the run goes (table below). |
| `checks` | array of `"command"` or `{command, cwd?}` | `[]` | Commands used for the Baseline; `cwd` is relative to where the run starts. |
| `components` | array of `{path, checks?}` | `[]` | Monorepo components. Each component's checks run in that component's cwd and are reported per component; missing `checks` inherits the root `checks`. Components accept `path`/`checks` only: `ignorePaths`/`protectedPaths` are root-level and apply to repo-wide scans/quarantine, not per component. |
| `protectedPaths` | array of globs | `[]` | Never quarantined, whatever their classification. |
| `ignorePaths` | array of globs | `[]` | Skipped by the audit and the core scans. If it excludes every file of the quick scope, the scope is incomplete (`complete:false`, exit 0) rather than empty; `--all` bypasses it. |
| `docsLanguage` | string | `null` | Language the docs phase keeps (default: the project's existing one). |
| `license` | string | `null` | License proposed first at the docs gate (still asked, never chosen silently). |

## Profiles

| Profile | Audit | Phases | Max verdict |
|---|---|---|---|
| quick | git, tree secrets, scope (changed files), docs present | clean/code/docs limited to touched areas | NO_REGRESSION |
| standard | full A-Z | all | READY |
| strict | A-Z + release checks + A-Z evidence | all, no skip, every gate | READY |

`quick` uses the repository scope (`skills/finalizzze/core/cli.js scope --json`: diff against `origin/HEAD`, else `main`/`master`, else `HEAD~1`, plus staged/unstaged/untracked files; `--all` for the whole tree, which also bypasses `ignorePaths`; `--strict-config` validates every key and exits 2 on an invalid value instead of ignoring it; no base means the whole tree). The core never queries the remote/network, so a custom default branch without `origin/HEAD` falls back to `HEAD~1` or the whole tree; say which one applied. Root `ignorePaths` exclude files from the scope; when they exclude every file the scope is incomplete (`complete:false`, exit 0) with the exclusions counted in `ignored`, and `--all` is the way to see the whole tree. A stale baseline after new commits is normal: the comparison uses the recorded results. Re-baseline explicitly when the toolchain/dependencies change, not for every commit. `quick` can never announce a production certification. `READY` always requires the history scan (`secret-scan --history`); `strict` additionally requires the release checks and the A-Z audit evidence: `.finalizzze/audit-az.json` (`{"schema":1,"initial":{"at":"...","items":[{"name":"...","requirement":"...","status":"pass|fail|missing|ignored|unverified"}]},"final":{"at":"...","items":[...]}}`, non-empty `at` timestamps, every final item `pass`) and `.finalizzze/release.json` (`{"schema":1,"at":"...","items":[{"name":"...","status":"..."}]}`, non-empty `at`, every item `pass`). The A-Z evidence must cover every line of `skills/finalizzze-audit/references/inventory.md`: `audit-az init` generates the list from that inventory, `audit-az update` records the statuses, and `audit-az seal` refuses a final phase with a non-pass or missing item. The evidence also stores the requirements fingerprint (`inventorySha256`: sha256 of the sorted full requirement texts; item names are `slug(requirement)`, area is grouping only). Reformatting or renaming a heading does not invalidate it; adding/removing/editing a requirement or duplicating a requirement text does, so `validate`/`seal` refuse until you re-run `init`/`update`. Legacy evidence without the fingerprint is accepted when its requirements match, old names and all. A missing, malformed, non-pass or non-covering strict item keeps the verdict `UNVERIFIED`.

## Core evidence commands

All commands are read-only unless they write to `.finalizzze/` or the explicit `--out`/`--md`/`--json-out` path. Exit codes: 0 ok, 1 findings/failure, 2 usage.

| Command | Use | Output |
|---|---|---|
| `checks run [--out FILE] [--timeout MS] -- <command...>` | record an execution (not a certification) | JSON record with `createdAt`, `repo`, per-command `exitCode`/`failing` |
| `checks compare --baseline A --current B [--json]` | diff two records, per component | status (`same`, `no-regression`, `new-failure`, `fixed`, or `missing` when a baseline check was not rerun; `missing` exits 1) plus new failures/fixed/changed/missing; component commands are keyed by cwd + command + component and new failures name the component |
| `checks detect` / `checks run --detect` | derive checks from manifests (npm scripts, make, pytest, go, cargo) | list or recorded commands |
| `checks baseline --baseline FILE` | is the baseline still at the current HEAD/dirty state? | `fresh`/`stale` + reasons |
| `audit-az init [--out FILE]` | generate one A-Z item per inventory line (names `slug(requirement)`, duplicates refused) | skeleton with all items `unverified` and the requirements fingerprint |
| `audit-az update --out FILE --updates UPDATES.json` | record final statuses | updated phases |
| `audit-az validate [--out FILE]` | check the evidence shape, requirements coverage and fingerprint | exit 1 naming missing/added/changed requirements, duplicates or a stale fingerprint |
| `audit-az seal [--out FILE]` | close the final phase (all final items pass, every inventory requirement present, no extras) | exit 1 otherwise; refusals name the requirement text |
| `docs check [--path FILE]... [--strict] [--json]` | README/docs links, `npm run`/`npm <script>` names and known `npm <name>` commands (`docs`/`create`, not `yank`) and dash flags like `npm --version`, ignores comments inside fenced code, reports a missing/invalid package.json as a clean error, accepts a positional file, and warns on unknown `.finalizzze/` typos (known runtime files/quarantine exempt, links not) | errors/warnings; `--strict` makes warnings fail |
| `scope [--base REF] [--all] [--strict-config] [--json]` | the quick-profile file scope | file list, base, reason, `complete`/`ignored`; exit 2 on an invalid config (even with `--all`), exit 0 with `complete:false` when every file is excluded. Outside a git work tree the whole tree is in scope; `--all` bypasses `ignorePaths`. |
| `report init [--md FILE]` | create a report skeleton (never overwrites) | skeleton with machine evidence |
| `report --json-out FILE [--md-append FILE] [--json]` | machine report + optional Verification section | JSON / appended section |
| `skills lint [--root DIR]` | validate skills frontmatter and router references | exit 1 on failures |

The core validates the config whenever `verdict`, `report`, `secret-scan` or `quarantine move` loads it (`loadConfigStrict` + `validateConfig`): an invalid shape (for example `ignorePaths` not an array of strings) exits 2 before any read or write. `scope` always reads the config too: default mode rejects only a bad `ignorePaths` shape (exit 2), `--strict-config` validates every key (exit 2 naming the errors), and an `ignorePaths` list that excludes every file makes the scope incomplete (`complete:false`, exit 0) instead of empty. `config show` prints the raw merged config and `config validate` reports the errors explicitly. A broad exclusion (`**`, `*`, `**/*`, `.` or empty) lowers the verdict to `UNVERIFIED` and the machine report lists the effective exclusions under `config`.
