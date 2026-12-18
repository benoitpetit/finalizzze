# File categories

Per category: typical patterns, the decision rule, and what the manifest reason should say.

## Build artifacts and caches

- Patterns: `dist/`, `build/`, `out/`, `.next/`, `.turbo/`, `coverage/`, `*.tsbuildinfo`, `__pycache__/`, `*.pyc`, `.pytest_cache/`, `.mypy_cache/`, `.ruff_cache/`, `target/`, `bin/` (Go binaries), `*.o`, `*.so` when generated.
- Rule: tracked build output (`dist/`, `build/`, `out/`, `target/`...) is a generated tree and is never quarantined wholesale: report it to the git phase (untrack + ignore) or regenerate it. Quarantine only individual parasite artifacts inside it (a stale sourcemap, a committed cache file) when clearly safe. If a checked-in `dist/` is served to consumers, ask first.
- Reason: `generated artifact, rebuildable`.

## Temp, backup and editor files

- Patterns: `*.bak`, `*.old`, `*.orig`, `*~`, `*.tmp`, `*.swp`, `.DS_Store`, `Thumbs.db`, `*.log`, `nohup.out`, `*.rej`.
- Rule: quarantine, no question, unless the file is clearly a user's deliberate backup of something unique (then ask).
- Reason: `temp/backup file`.

## Duplicates

- Patterns: `file 2.ts`, `file(1).ts`, `file copy.ts`, `file-final.ts` next to `file.ts`, same content different name.
- Rule: diff them. Identical or strictly older → quarantine the loser. Different content → ask which one wins.
- Reason: `duplicate of <path>`.

## Empty directories

- Rule: remove via quarantine after checking they contain nothing tracked (git does not track empty dirs, so they are often leftovers).
- Reason: `empty directory`.

## Stray scripts and one-off files

- Patterns: `test.sh`, `run.py`, `fix.js`, `tmp.ts`, `a.ts` at the root with no reference from the docs or the manifest.
- Rule: referenced anywhere (README, package.json, CI) → keep. Unreferenced → ask (it may be a personal tool).
- Reason: `one-off script, unreferenced`.

## Unused assets

- Patterns: images/fixtures not referenced by any source, doc or config file.
- Rule: grep the basename across the repo (skipping vendored trees and quarantine). Zero hit → quarantine. One hit in a comment or a dead doc → ask.
- Reason: `asset unreferenced`.

## Misplaced files

- Patterns: a test in `src/`, a markdown spec in the code tree, a fixture at the root, a config in the wrong folder.
- Rule: move to the conventional location the project already uses (mirror the existing layout), never invent a new one; record the move in the report Clean section and commit it. A design / plan / spec document in the code tree belongs to the docs phase, not here. Destination ambiguous → ask.
- Reason: none in the quarantine manifest (direct move, not a removal).

## Manifest example

```markdown
| Path | Reason | Phase | Disposition |
|---|---|---|---|
| debug.log | temp file | clean | kept |
| src/utils-old.ts | duplicate of src/utils.ts | clean | kept |
| dist/stale.map | generated artifact, rebuildable | clean | purged |
```
