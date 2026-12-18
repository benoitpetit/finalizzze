---
name: finalizzze-clean
description: Structure and parasite-file cleanup with quarantine for a repo about to be finalized. Use when the finalizzze run needs its clean phase, or to tidy a messy project tree without losing anything.
---

# finalizzze-clean

Put the project tree back in order: parasite files out, structure sane, names consistent. Nothing is lost: every removed file goes to quarantine first.

## Quarantine protocol

- Run directory: `.finalizzze/quarantine/<timestamp>/` (timestamp = `YYYY-MM-DDTHH-MM-SS`, one per run).
- A directory is quarantined as one entry only when every file in it shares the disposition; otherwise file by file.
- Every removed item keeps its original path under that run directory: `.finalizzze/quarantine/<timestamp>/<original-path>` (create parent directories as needed).
- `MANIFEST.md` lives at the root of the timestamp directory (`.finalizzze/quarantine/<timestamp>/MANIFEST.md`). It lists, as a table: original path, reason, phase, disposition (`kept` / `purged` / `restored`). Append one entry for every move.
- `.finalizzze/` is gitignored. If it is not, add the rule to `.gitignore` in the same commit.
- Never delete here. Purge only at the end of the run, on explicit confirmation from the user.
- A timestamp directory from a previous run is never reused or overwritten: create a new one.
- Prefer the core when available: `node <finalizzze-skill-dir>/core/cli.js quarantine move <path...> --reason R --phase clean` writes `manifest.json` and regenerates `MANIFEST.md`; the manual protocol above stays the fallback.

## Categories

For each category (details and patterns in `references/file-categories.md`): build the list, quarantine the clear ones, ask about the doubtful ones, commit per batch (`clean: remove build artifacts`, `clean: drop editor junk`...). Work from the audit plan: plan items owned by another phase stay there.

- Build artifacts and caches
- Temp, backup and editor files
- Duplicates (`file 2.ts`, `file copy.ts`, `file-final.ts`)
- Empty directories
- Stray scripts and one-off files at the root
- Unused assets
- Misplaced files (a test in `src/`, a doc in the code tree...)

## Reorganization rules

- Follow the project's existing conventions. A flat project stays flat; never impose `src/` on a project that does not use it.
- Rename for consistency only when the convention is unambiguous (e.g. `MyFile.ts` next to ten `my-file.ts`); otherwise ask.
- Move files with `mv --`, never rewrite their content in this phase.
- Direct moves inside the repo are listed in the report's Clean section and committed; they are not quarantine entries.
- One batch = one commit. Re-run the project checks after each batch.

## Never touched

- `.git/`
- `.finalizzze/` (the quarantine is managed only through this protocol)
- Vendored trees: `node_modules`, `vendor`, `.venv`, `dist`, `build`, `target` (their content is regenerated, not cleaned by hand)
- Anything already gitignored (ignore rules handle it; untracking belongs to the git phase)
- User data dirs (uploads, databases, fixtures) unless the user says so
- Anything the audit flagged as "to decide"

## Quoting

Every path quoted, always: `mv -- "$src" "$dst"`, `find ... -print0 | while IFS= read -r -d '' f`. Spaces, accents and unicode are the norm, not the exception.

## Ambiguity

A file whose role is unclear goes to the "to decide" list of the report with a one-line question, not to quarantine. Guessing wrong on a file the user still needs costs more than one question.

## Checks after every batch

Run the project's checks (test/build/typecheck as available) after each batch and compare with the Baseline: no new failure, the same failing tests at most. A pre-existing failure is not a batch failure - never repair unrelated Baseline failures the user declined to repair. New failure: fix the batch or revert only that batch's files before moving on. No Baseline recorded: any red counts as new.

## Done

The tree is clean, each batch is committed, the manifest lists everything quarantined, every plan item is done or listed in the report's Remaining / "to decide" list, checks show no new failure vs the Baseline, and the report section is updated.
