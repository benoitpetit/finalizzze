---
name: finalizzze-report
description: Final A-Z re-audit, report and quarantine disposition for a finalized repo. Use when the finalizzze run needs its report phase, or to close any cleanup session with a proven summary instead of a feeling.
---

# finalizzze-report

Close the run with evidence, not a feeling. This phase re-runs the full A-Z audit on the final tree, proves the repo is in the promised state, finalizes the report, and disposes of the quarantine.

## Final verification walk

Run each check and read its output; a claim without a fresh run is not a result:

- **Checks**: the project's tests/build/typecheck/lint pass, or fail exactly as the Baseline did (same count, same names - no new failure, no silently fixed one). With the core available: `node <finalizzze-skill-dir>/core/cli.js checks compare --baseline .finalizzze/checks-baseline.json --current .finalizzze/checks-current.json --json` (per component in a monorepo; exit 1 on a new failure). Also check `checks baseline --baseline .finalizzze/checks-baseline.json`: a stale baseline is reported, not silently treated as a pass.
- **A-Z re-audit**: re-run the complete checklist from `../finalizzze-audit/references/inventory.md` on the final tree (structure, git, docs, code/deps, tests/CI, build health) and compare with the initial audit. Record `A-Z re-audit: clean` or list the findings: new parasites or untracked junk, design/plan/spec docs left, dead-code/TODO/debug-comment counts, README claims, secrets. Any new or remaining finding goes back to its phase owner; do not close until it is clean or explicitly listed in Remaining with the user's agreement. For `strict`, the evidence must come from `audit-az init` / `audit-az update` / `audit-az seal` and cover every line of `../finalizzze-audit/references/inventory.md`; a reduced or non-pass final phase keeps the verdict `UNVERIFIED`.
- **README matches reality**: every command, flag, env var, path, client name and count it claims is verified against the source (`--help`, script, manifest, file existence), with the core `docs check --strict` for links, `npm run` names, script flags and path examples; record how many claims were checked and any remaining manual check.
- **No secrets** in tracked files - or in the scanned tree when there is no git (`scanned N files (no git)`); write `n/a` only if the scan was skipped, and say why.
- **Quarantine**: every manifest entry has a disposition; read-only mode: `n/a (read-only)`. With the core available: `node <finalizzze-skill-dir>/core/cli.js quarantine verify` checks the hashes.
- **Verdict**: compute it from the checks, the Baseline, the secrets (tree and history), the quarantine and the A-Z re-audit with the rules in `references/report-template.md` (`READY` / `NO_REGRESSION` / `UNVERIFIED` / `BLOCKED`); every reason for a non-READY verdict is written next to it. With the core available: `node <finalizzze-skill-dir>/core/cli.js verdict --json`. The core verdict is a ceiling: the agent may lower it with a reason, never raise it.
- **Git**: `git status` clean on the working branch; the commit list reads like a story, not a dump; no-git: `n/a (no git)`.
- **Docs**: LICENSE present, README pointer, CHANGELOG entry, no design/plan/spec doc left at the root or in user docs.

Any failed check goes back to its phase owner (or is fixed here if trivial and safe, with its own commit), never swept under the report. Re-run the full walk after every fix; never close on a red check.

## Report structure

Finalize `FINALIZZZE-REPORT.md` (template in `references/report-template.md`): initial state, plan vs done per phase, skipped phases/checks, final A-Z re-audit, quarantine table, functional fixes (commit, what, test), remaining items ("à corriger", "à décider"), verification results. If the file does not exist, `node <finalizzze-skill-dir>/core/cli.js report init --md FINALIZZZE-REPORT.md` creates the skeleton from the machine evidence; never overwrite an existing report. Update the existing report in place (append), never regenerate it from scratch. Commit the finalized report in git full mode. With the core available, also produce the machine report: `node <finalizzze-skill-dir>/core/cli.js report --json-out .finalizzze/report.json --md-append FINALIZZZE-REPORT.md`.

## Quarantine disposition

If no quarantine exists (or read-only mode), say so and skip the gate. Otherwise present the manifest summary (count, total size, the notable items) and ask: **purge / restore / keep**. In non-interactive mode (CI), never purge and never restore: keep, and record it in the report.

- Purge: only on explicit confirmation, then remove this run's timestamp dir.
- Restore: put each chosen item back at its original path; in git full mode commit the restoration.
- Keep: the quarantine stays gitignored and the report says where.

Update each entry's disposition in `manifest.json` (`purged` / `restored` / `kept`) through the core `restore` / `purge` commands; `MANIFEST.md` is regenerated - never edit it by hand. The manifest is the record the report points to. Never touch a timestamp dir from a previous run without presenting it separately and getting its own confirmation.

## Report disposition

Ask what to do with `FINALIZZZE-REPORT.md` itself: keep it on the branch, move it to `docs/`, or delete it (its content lives in the chat summary anyway). Apply the choice and commit it in git full mode so the working branch ends clean. In read-only mode or without git, leave it at the repo root.

## Chat summary

End with: mode, branch name, commit list (one line each), final A-Z re-audit result, skipped phases/checks, what changed, what remains, and the suggested next actions (push, open a PR) - without doing them.

Use `verification-before-completion` when installed; otherwise this walk is it.

## Done

Every check run and green (or Baseline-equal), final A-Z re-audit recorded, report finalized, quarantine dispositioned (or n/a), report dispositioned, summary given.
