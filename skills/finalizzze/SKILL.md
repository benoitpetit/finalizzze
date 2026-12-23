---
name: finalizzze
description: Use when the user wants to finalize, clean or align a repo before a first public push or production release, or do an end-of-session cleanup (finalizzze, finaliser, "prêt à publier", "before push", "clean the repo").
---

# finalizzze

Run a repository through the complete finalizzze flow, from the first full audit to the final A-Z re-audit, without skipping a phase or silently dropping a finding. You are the router: you own setup, phase order, gates, the report ledger and the completeness check. The sub-skills do the work. The deterministic core (`core/cli.js`, see `references/core.md`) performs the mechanical checks and records the evidence when Node is available.

## When to use

- The repo is about to be pushed publicly for the first time, or shipped to production.
- The end of a vibe-coding session: the user wants the project put back in order ("prêt à publier", "range le projet", "clean the repo").
- The user says "finalizzze" / "finalise le projet".

When not to use:

- Deploying, pushing to a remote, publishing a package: never part of this suite (the suite never pushes).
- Feature work or redesign: do the normal work first, finalizzze after.

## Setup (always first)

1. Check git: `git rev-parse --is-inside-work-tree`.
   - Not a repo: propose `git init` plus a baseline commit. If the user declines, switch to read-only mode: run phase 1 (audit) and the read-only parts of phase 6 (report), write `FINALIZZZE-REPORT.md` at the repo root, and mutate nothing else. No working branch, no WIP commit, no quarantine; mark git checks `n/a (no git)`. Read-only mode skips steps 2-6 (there is no snapshot).
2. Read the working tree (read-only): `git status --short --branch`, `git diff --stat`, the untracked list, and the diff of modified tracked files.
3. **Pre-snapshot secret scan** (read-only, before any commit): scan the tracked files and every untracked file that would enter the snapshot with `finalizzze-audit/references/secrets-patterns.md` (plus `gitleaks` when installed); with the core available, `node <skill-dir>/core/cli.js secret-scan` does the same deterministically (see `references/core.md`). Report `file:line` and a truncated value only. Any hit stops the snapshot: ask to exclude the file (gitignore or leave it uncommitted), rotate the credential, or abort. Never commit a flagged file.
4. Ignore coverage before the snapshot: if a sensitive untracked file (`.env*`, keys) is not gitignored, propose the ignore rule first.
5. Snapshot scope: show the exact file list that will be committed (tracked changes + selected untracked files) and get a one-line confirmation.
6. Full mode only: Create the working branch `finalizzze/<YYYY-MM-DD>` (git allows it from a dirty tree; reuse it if it already exists) and **commit the WIP** on it - never a silent stash.
7. Previous run: if `FINALIZZZE-REPORT.md` or `.finalizzze/` already exists, read it first; append to the report, never overwrite it or an old quarantine; previous remaining items are audited first.
8. Start the ledger: create `FINALIZZZE-REPORT.md` at the repo root from the report template with the initial state (mode, branch, base commit, date, stack placeholder). Ensure `.gitignore` contains `.finalizzze/` before phase 1 (add the rule in the ledger commit when it is missing): the core writes `checks-config.json`, `checks-baseline.json`, `secrets.json` and quarantine there during the run, and evidence committed before the ignore rule becomes tracked-but-ignored in phase 5 and forces an untracking gate. Never `git add .finalizzze`; only the report is tracked. In git full mode, commit the ledger (`chore: start finalizzze report`).
9. Tell the user in one short message: mode, branch, report path, and that all phases run in order. Then load `finalizzze-audit` and start phase 1.

## Phases

| # | Phase | Sub-skill | Purpose | Gate |
|---|-------|-----------|---------|------|
| 1 | Audit | finalizzze-audit | Full A-Z inventory, red Baseline, prioritized plan | Show the plan; confirm scope; decide on pre-existing failures (default: no regression) |
| 2 | Clean | finalizzze-clean | Parasite files, structure, naming, quarantine | Only for ambiguous files |
| 3 | Code | finalizzze-code | Dead code, deps, design/debug comments, bug fixes with tests | On an ambiguous fix |
| 4 | Docs | finalizzze-docs | Doc triage, README checked against source, CHANGELOG, LICENSE, SECURITY... | README draft + license choice |
| 5 | Git | finalizzze-git | Ignore rules, untracking, attributes, commit organization | Before untracking anything |
| 6 | Report | finalizzze-report | Final A-Z re-audit, report, quarantine disposition | Purge / restore / keep the quarantine |

Phases run in order 1 to 6. The default scope is the complete run: all phases and every plan item. Skip or reorder a phase only on the user's explicit request; record each skipped phase and its reason in the report's Skipped section. Read-only mode runs only phase 1 and the read-only parts of phase 6 (no branch, no quarantine, no mutation except the report).

## Profiles

`quick`, `standard` (default) or `strict`, from `finalizzze.config.json` or the user's request (details and config keys in `references/config.md`): `quick` limits the audit to the working tree and the touched areas and can never certify beyond `NO_REGRESSION`; `standard` runs the full A-Z; READY always requires the secret history scan; `strict` keeps every gate and requires the release checks. A quick run never claims production readiness.

## Completeness rules

- **A-Z at the start**: the audit runs every line of `finalizzze-audit/references/inventory.md` against the repository as it is now; no sampling, no "it looks clean". A skipped check is recorded with its reason.
- **No silent drop**: every audit plan item ends either done with its commit, or in the report's Remaining list with the reason. If the user cuts scope at the gate, the cut items move to Remaining; they do not disappear.
- **One phase at a time**: re-read the report ledger before entering a phase, load the phase's sub-skill and pass the scope, mode and repo state. When it returns, verify its Done list, its commits and its report section; do not move to the next phase while an owned item is neither done nor listed in Remaining.
- **Progress**: after each phase, append its report section, send one short line to the user (done, commits, next phase), and continue unless a gate stops you. Never ask "should I continue?".
- **A-Z at the end**: the report phase re-runs the complete inventory and the Baseline on the final tree and sends every failure back to its phase owner. The run is not done until that final A-Z re-audit is clean, or the remaining failure is the unchanged Baseline.
- **Nothing hidden**: the final report lists what was done, what was skipped, what remains, and every quarantine item.

## Gates protocol

A gate is a short message plus one specific question, written in the user's language. Show: what was found (2-3 lines), what you propose, what it costs or risks. Then ask the exact question and wait.

- Audit gate: plan summary (counts and top items), then ask whether to keep the whole plan or cut items, plus the Baseline decision: repair pre-existing failures or only guarantee no regression (default: no regression).
- Fix gate: the ambiguous behavior, the options with their consequences, your recommendation.
- Docs gate: the README draft and the license question (always ask which license, offer MIT as default).
- Quarantine gate: the manifest summary, then purge / restore / keep. If there is no quarantine, say so and skip the gate.
- Report gate: keep / move to docs / delete the finalizzze report.

Never ask "should I continue?" between phases: the plan was validated. Only the gates stop you.

Unanswered gates: if a gate's question times out with no user reply, do not retry it in a loop and do not stall the run. Apply the non-interactive defaults (keep README/LICENSE/CoC decisions unchanged, untrack nothing, keep the quarantine, keep the report), record the timeout and each default in the report, and list the pending choices under Remaining -> To decide with the exact reversal command or option (for example the `git rm --cached -- ...` line when an ignore rule needs untracking). If the user later delegates the pending choices ("tranche pour le reste à décider"), resolve each To decide item with the safest sensible choice, record every decision and its commit in the report, commit them, and re-run the project's full checks before any separate commit/push/release request.

## Non-interactive mode (CI)

With `--non-interactive` (or when the user asks for a CI run), gates never wait. Resolve each one by the safest default and record it in the report:

- ambiguous file or doc: keep it, list it in "to decide";
- ambiguous fix: skip it, list it in Remaining;
- pre-existing failures: never repair them, only guarantee no new regression;
- README draft: write it into the report only, never overwrite the README;
- license: keep the existing one, never choose;
- quarantine purge: never;
- report disposition: keep.

The verdict is printed and `core/cli.js verdict --strict` gives the exit code (0 READY, 1 BLOCKED, 3 otherwise).

## Handoff contract

Invoke a sub-skill through the harness skill mechanism (the same one that loaded this skill), one phase at a time, with:

- the **scope**: all plan items owned by that phase, including items added at a gate;
- the **mode**: read-only or mutating;
- the **repo state**: branch, report path, quarantine directory, Baseline.

Expect back: the updated report section, the commits, and the next step (gate, next phase, or a stop). If a sub-skill is unavailable, say so and follow its checklist yourself; skip it only with the user's agreement, recorded in Skipped.

## Ledger

`FINALIZZZE-REPORT.md` at the repo root, on the working branch:

- created at setup with the initial state and committed in git full mode;
- updated by each phase (append, never regenerate);
- finalized by the finalizzze-report phase: set the run's `Verdict:` line from `PENDING` to the final verdict (mention the core-computed verdict), append a template-structured Final report section (Initial state, Baseline, Plan, Skipped, Done per phase, Functional fixes, Quarantine, Remaining with To fix / To decide, Verification, Pre-push checklist), then run `core/cli.js report --json-out .finalizzze/report.json --md-append FINALIZZZE-REPORT.md`;
- its disposition (keep / move to docs / delete) is asked at the end; apply it and commit the result so the branch ends clean. In read-only mode or without git, the report stays at the repo root.

## Reuse when present

Delegate instead of reimplementing when these skills are installed: `humanizer` (final docs pass), `verification-before-completion` (before the final report), `finishing-a-development-branch` (merge/PR decision after the run), `ponytail-audit` (optional deep code audit input). Absent: skip silently.

## Done definition

The run is done when:

- every phase 1-6 is done, or explicitly skipped by the user and recorded in Skipped;
- every plan item is done, or listed in Remaining with its reason;
- the final A-Z re-audit is clean (or Baseline-equal) and recorded;
- the verdict is computed and recorded in the report;
- the report is finalized, the quarantine disposition is decided, and the report disposition is decided;
- `git status` on the working branch is clean (or the remaining changes are listed in the report; read-only/no-git: `n/a`).

## Red flags

| Thought | Reality |
|---------|---------|
| "The repo is small, skip the audit" | The audit is what makes the plan; without it you clean blind. |
| "I'll sample the repo, the rest is obviously fine" | A-Z means every inventory line gets an answer; skipped checks need a reason. |
| "I'll delete instead of quarantine, it's obviously junk" | Quarantine costs nothing and keeps the run reversible. Delete only at the final gate. |
| "I'll quietly drop this plan item" | Every item ends done or in Remaining; a silent drop is a failed run. |
| "The README is fine, just a typo" | Check it against the source: claims, commands, flags, paths. Design notes in the README are the norm, not the exception. |
| "I'll fix this bug quickly without a test" | A fix without a failing test is a guess with a commit. |
| "I'll push to show the result" | Never push. The push is the user's decision. |
| "The phase is long, I'll skip the gate" | Gates exist for irreversible or identity decisions only; the rest you decide. If it is a gate, stop. |
| "The phases are done, the report is just a summary" | The report phase re-runs the full A-Z audit and sends failures back; the run is not done before that. |
