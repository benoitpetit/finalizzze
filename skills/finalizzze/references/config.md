# Configuration and profiles

`finalizzze.config.json` at the project root, read by the core (`core/cli.js config show|validate`) and by the skills. Precedence: CLI flag > config file > default. Unknown keys warn; invalid values are an error (exit 2).

## Schema

| Key | Type | Default | Meaning |
|---|---|---|---|
| `profile` | `quick` / `standard` / `strict` | `standard` | How far the run goes (table below). |
| `checks` | array of `"command"` or `{command, cwd?}` | `[]` | Commands used for the Baseline; `cwd` is relative to where the run starts. |
| `protectedPaths` | array of globs | `[]` | Never quarantined, whatever their classification. |
| `ignorePaths` | array of globs | `[]` | Skipped by the audit and the core scans. |
| `docsLanguage` | string | `null` | Language the docs phase keeps (default: the project's existing one). |
| `license` | string | `null` | License proposed first at the docs gate (still asked, never chosen silently). |

## Profiles

| Profile | Audit | Phases | Max verdict |
|---|---|---|---|
| quick | git, tree secrets, changed files, docs present | clean/code/docs limited to touched areas | NO_REGRESSION |
| standard | full A-Z | all | READY |
| strict | A-Z + release checks | all, no skip, every gate | READY |

`quick` can never announce a production certification. `READY` always requires the history scan (`secret-scan --history`); `strict` additionally requires the release checks and the A-Z audit evidence: `.finalizzze/audit-az.json` (`{"schema":1,"initial":{"at":"...","items":[{"name":"...","status":"pass|fail|missing|ignored|unverified"}]},"final":{"at":"...","items":[...]}}`, non-empty `at` timestamps, every final item `pass`) and `.finalizzze/release.json` (`{"schema":1,"at":"...","items":[{"name":"...","status":"..."}]}`, non-empty `at`, every item `pass`). A missing, malformed or non-pass strict item keeps the verdict `UNVERIFIED`.

The core validates the config whenever `verdict`, `report`, `secret-scan` or `quarantine move` loads it (`loadConfigStrict` + `validateConfig`): an invalid shape (for example `ignorePaths` not an array of strings) exits 2 before any read or write. `config show` prints the raw merged config and `config validate` reports the errors explicitly. A broad exclusion (`**`, `*`, `**/*`, `.` or empty) lowers the verdict to `UNVERIFIED` and the machine report lists the effective exclusions under `config`.
