# FINALIZZZE-REPORT.md template

```markdown
# finalizzze report - <repo name>

Run: <YYYY-MM-DD> - branch `<branch>` - mode: <full / read-only> - stack: <detected>

Verdict: <READY | NO_REGRESSION | UNVERIFIED | BLOCKED> - <one line why>

## Initial state

<From the audit: git state, structure summary, docs present, Baseline. 5-10 lines.>

Baseline: <one line per check: `<command>` → exit code, N failing (names), first error>

## Plan

- [x] P0 <item> (<phase>)
- [ ] P1 <item> (<phase>)

## Skipped

- <phase or check - reason - explicit user agreement> (write "none" when all ran)

## Done per phase

### Audit
<what was found>

### Clean
<batches, commits>

### Code
<dead code removed, deps dropped, fixes>

### Docs
<README rewritten (approved), docs quarantined, files created>

### Git
<ignore rules, untracked files, commits>

## Functional fixes

| Commit | What was wrong | Test proving it |
|---|---|---|
| `<sha>` | <one line> | `<test name>` |

## Quarantine

| Path | Reason | Phase | Disposition |
|---|---|---|---|
| `debug.log` | temp file | clean | kept |
| `dist/stale.map` | generated artifact, rebuildable | clean | purged |

Quarantine dir: `.finalizzze/quarantine/<timestamp>/`

## Remaining

### To fix
- <item - why it was left - where>

### To decide
- <question for the user - options>

## Verification

- tests: `<command>` → <result> (Baseline-equal or green)
- build/typecheck/lint: <result>
- A-Z re-audit: <clean / findings with owners>
- README claims checked: <n> - <result>
- secrets: <none / files flagged; scanned N files (no git) when applicable>
- quarantine: <all entries dispositioned / n/a (read-only)>
- git status: clean / <what remains> / n/a (no git)
- report disposition: <keep / moved / deleted> / n/a
- commits: <n> since `<base>`
```

Fill every section, even with "nothing found" - an empty section is a silent lie, "nothing found" is a checked claim.

## Verdict rules

- READY: every mandatory check ran and passed, the Baseline is green or repaired, no secret in the tree or in history (the history scan is mandatory), the A-Z re-audit is clean, quarantine and report are dispositioned.
- NO_REGRESSION: no new failure against the Baseline, but pre-existing failures remain (or the user declined their repair).
- UNVERIFIED: no runnable checks, a check could not run, history was not scanned, or the evidence is incomplete (for example secret scan coverage `partial` or `failed`, a shallow clone, an oversized or unreadable file). A project with no tests is never READY.
- BLOCKED: a secret was found (tree or history), the build is broken, a critical check newly fails, or a required gate was refused.

Precedence when several apply: BLOCKED > UNVERIFIED > NO_REGRESSION > READY.

Profile caps: quick can never exceed NO_REGRESSION; standard and strict can reach READY (which always requires the history scan); strict additionally requires the structured A-Z audit evidence (`audit-az.json`, covering every line of the audit inventory, every final item `pass`) and the release checks (`release.json`, every item `pass`), otherwise it stays UNVERIFIED. The A-Z identity is the requirement text (`slug(requirement)` name; area/order presentation), duplicates are refused, and extra/changed/missing requirements keep the verdict `UNVERIFIED`; legacy evidence without a fingerprint is compared by requirements multiset. The baseline must be fresh (same HEAD/dirty state) or explicitly re-baselined; a stale baseline keeps the report honest but does not by itself block the verdict - new commits move HEAD constantly, so re-baseline when the toolchain/dependencies change, not for every commit. A broad `ignorePaths` exclusion (`**`, `*`, `**/*`, `.`, empty) also keeps the verdict at UNVERIFIED.

The core computes a verdict from the machine evidence (it is what `FINALIZZZE-REPORT.json` records). The agent may lower it with a written reason - a test that proves nothing, a check that cannot run - and never raise it: the Verdict line carries the final (lowest) verdict and says which one the core computed.
