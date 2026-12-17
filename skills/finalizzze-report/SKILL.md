---
name: finalizzze-report
description: Final verification walk, report and quarantine disposition for a finalized repo. Use when the finalizzze run needs its report phase, or to close any cleanup session with a proven summary instead of a feeling.
---

# finalizzze-report

Close the run with evidence, not a feeling. This phase proves the repo is in the promised state, finalizes the report, and disposes of the quarantine.

## Final verification walk

Run each check and read its output; a claim without a fresh run is not a result:

- **Checks**: the project's tests/build/typecheck/lint pass, or fail exactly as the Baseline did (same count, same names - no new failure, no silently fixed one).
- **README matches reality**: every command, flag, env var and path it claims exists in the repo (`grep`, `--help`, file existence).
- **No secrets** in tracked files - or in the scanned tree when there is no git (`scanned N files (no git)`); write `n/a` only if the scan was skipped, and say why.
- **Quarantine**: every manifest entry has a disposition.
- **Git**: `git status` clean on the working branch; the commit list reads like a story, not a dump.
- **Docs**: LICENSE present, README pointer, CHANGELOG entry, no design doc left at the root.

Any failed check goes back to its phase owner (or is fixed here if trivial and safe), never swept under the report.

## Report structure

Finalize `FINALIZZZE-REPORT.md` (template in `references/report-template.md`): initial state, plan vs done per phase, quarantine table, functional fixes (commit, what, test), remaining items ("à corriger", "à décider"), verification results. Update the existing report in place (append), never regenerate it from scratch.

## Quarantine disposition

Present the manifest summary (count, total size, the notable items) and ask: **purge / restore / keep**.

- Purge: only on explicit confirmation, then remove this run's timestamp dir.
- Restore: put each chosen item back at its original path.
- Keep: the quarantine stays gitignored and the report says where.

Update each entry's disposition in `MANIFEST.md` (`purged` / `restored` / `kept`): the manifest is the record the report points to. Never touch a timestamp dir from a previous run without presenting it separately and getting its own confirmation.

## Report disposition

Ask what to do with `FINALIZZZE-REPORT.md` itself: keep it on the branch, move it to `docs/`, or delete it (its content lives in the chat summary anyway).

## Chat summary

End with: branch name, commit list (one line each), what changed, what remains, and the suggested next actions (push, open a PR) - without doing them.

Use `verification-before-completion` when installed; otherwise this walk is it.

## Done

Every check run and green (or Baseline-equal), report finalized, quarantine dispositioned, report dispositioned, summary given.
