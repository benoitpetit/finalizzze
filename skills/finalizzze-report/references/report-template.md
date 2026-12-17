# FINALIZZZE-REPORT.md template

```markdown
# finalizzze report - <repo name>

Run: <YYYY-MM-DD> - branch `<branch>` - mode: <full / read-only> - stack: <detected>

## Initial state

<From the audit: git state, structure summary, docs present, Baseline. 5-10 lines.>

Baseline: `<command>` → <exit code>, <N> failing (<names>), <first error>

## Plan

- [x] P0 <item> (<phase>)
- [ ] P1 <item> (<phase>)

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
| `dist/` | generated artifact | clean | purged |

Quarantine dir: `.finalizzze/quarantine/<timestamp>/`

## Remaining

### To fix
- <item - why it was left - where>

### To decide
- <question for the user - options>

## Verification

- tests: `<command>` → <result>
- build: <result>
- README claims checked: <n> - <result>
- secrets: <none / files flagged>
- git status: clean / <what remains>
- commits: <n> since `<base>`
```

Fill every section, even with "nothing found" - an empty section is a silent lie, "nothing found" is a checked claim.
