---
name: finalizzze
description: Use when the user wants to finalize, clean or align a repo before a first public push or production release, or do an end-of-session cleanup (finalizzze, finaliser, "prêt à publier", "before push", "clean the repo").
---

# finalizzze

Run a repo through the finalizzze suite: clean, align, document and verify it before it goes public. You are the router: you own the setup, the phase order, the gates and the report ledger. The sub-skills do the work.

## When to use

- The repo is about to be pushed publicly for the first time, or shipped to production.
- The end of a vibe-coding session: the user wants the project put back in order ("prêt à publier", "range le projet", "clean the repo").
- The user says "finalizzze" / "finalise le projet".

When not to use:

- Deploying, pushing to a remote, publishing a package: never part of this suite (the suite never pushes).
- Feature work or redesign: do the normal work first, finalizzze after.

## Setup (always first)

1. Check git: `git rev-parse --is-inside-work-tree`.
   - Not a repo: propose `git init` plus a baseline commit. If the user declines, switch to read-only mode: run only the finalizzze-audit phase (read-only), write the report, mutate nothing. In read-only mode: no working branch, no WIP commit, no quarantine; the report stays at the repo root and git checks are marked `n/a (no git)`.
2. Create the working branch `finalizzze/<YYYY-MM-DD>` first (git allows it from a dirty tree); reuse it if it already exists.
3. Dirty tree: commit the WIP on that working branch, never a silent stash.
4. Previous run: if `FINALIZZZE-REPORT.md` or `.finalizzze/` already exists, read it and append to it. Never overwrite the report or an old quarantine.
5. Start the ledger (see below) with the initial state.

## Phases

| # | Phase | Sub-skill | Purpose | Gate |
|---|-------|-----------|---------|------|
| 1 | Audit | finalizzze-audit | Read-only inventory, red baseline, prioritized plan | Show the plan; confirm scope; decide on pre-existing failures (default: do not make it worse) |
| 2 | Clean | finalizzze-clean | Parasite files, structure, naming, quarantine | Only for ambiguous files |
| 3 | Code | finalizzze-code | Dead code, deps, comments, bug fixes with tests | On an ambiguous fix |
| 4 | Docs | finalizzze-docs | Doc triage, README, CHANGELOG, LICENSE, SECURITY... | README draft + license choice |
| 5 | Git | finalizzze-git | Ignore rules, untracking, commit organization | Before untracking anything |
| 6 | Report | finalizzze-report | Final verification, summary, quarantine disposition | Purge / restore / keep the quarantine |

Phases can be skipped or reordered on request ("juste le README ce soir"). Read-only mode runs only phase 1 and 6 (their read-only parts).

## Gates protocol

A gate is a short message plus one specific question. Show: what was found (2-3 lines), what you propose, what it costs or risks. Then ask the exact question and wait.

- Audit gate: plan summary, then "on prend tout, ou tu veux couper des items ?" plus the red-state decision: repair pre-existing failures or only guarantee no regression (default: no regression).
- Fix gate: the ambiguous behavior, the options with their consequences, your recommendation.
- Docs gate: the README draft and the license question (always ask which license, offer MIT as default).
- Quarantine gate: the manifest summary, then purge / restore / keep.

Never ask "should I continue?" between phases: the plan was validated. Only the gates stop you.

## Handoff contract

Invoke a sub-skill through the harness skill mechanism (the same one that loaded this skill), one phase at a time, with:

- the **scope**: the plan items owned by that phase;
- the **mode**: read-only or mutating;
- the **repo state**: branch, report path, quarantine path.

Expect back: the updated report section and the next step (gate, next phase, or a stop). If a sub-skill is unavailable, say so and fall back to doing that phase's checklist yourself, or skip it with the user's agreement.

## Ledger

`FINALIZZZE-REPORT.md` at the repo root, on the working branch:

- created at setup with the initial state;
- updated by each phase (append, never regenerate);
- finalized by the finalizzze-report phase;
- its disposition (keep / move to docs / delete) is asked at the end.

## Reuse when present

Delegate instead of reimplementing when these skills are installed: `humanizer` (final docs pass), `verification-before-completion` (before the final report), `finishing-a-development-branch` (merge/PR decision after the run), `ponytail-audit` (optional deep code audit input). Absent: skip silently.

## Done definition

The run is done when: every phase is done or explicitly skipped, the report is finalized, the quarantine disposition is decided, and `git status` on the working branch is clean (or the remaining changes are listed in the report).

## Red flags

| Thought | Reality |
|---------|---------|
| "The repo is small, skip the audit" | The audit is what makes the plan; without it you clean blind. |
| "I'll delete instead of quarantine, it's obviously junk" | Quarantine costs nothing and keeps the run reversible. Delete only at the final gate. |
| "The README is fine, just a typo" | Check it against the source: claims, commands, flags. Design notes in the README are the norm, not the exception. |
| "I'll fix this bug quickly without a test" | A fix without a failing test is a guess with a commit. |
| "I'll push to show the result" | Never push. The push is the user's decision. |
| "The phase is long, I'll skip the gate" | Gates exist for irreversible or identity decisions only; the rest you decide. If it is a gate, stop. |
