# FINALIZZZE-REPORT.md template

```markdown
# finalizzze report - <repo name>

Run: <YYYY-MM-DD> - branch `<branch>` - mode: <full / read-only> - stack: <detected>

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
