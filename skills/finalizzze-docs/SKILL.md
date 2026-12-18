---
name: finalizzze-docs
description: "Documentation triage and end-user docs for a repo about to be finalized: README, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. Use when the finalizzze run needs its docs phase, or to turn design notes into real user documentation."
---

# finalizzze-docs

The user is the reader now, not the developer. Separate what the user needs from what the agents wrote for themselves, rewrite the README as the product's front door, and file the essentials.

## Doc classification

Give every text doc in the project's own tree a class (rules and signals in `references/doc-classification.md`). Skip vendored trees (`node_modules`, `vendor`, `.venv`, `dist`, `build`, `target`, `.git`): a README inside a dependency is not the project's doc. Skip gitignored docs too (the ignore rules handle them) unless the user explicitly asks to triage them. Skip `.finalizzze/` (quarantine) and `FINALIZZZE-REPORT.md` (the run ledger).

- **USER**: README, install, usage, FAQ, API reference for users.
- **DESIGN**: specs, plans, architecture notes, agent outputs, decision logs, design rationale.
- **DEV**: build notes, scratch files, TODO dumps, debugging notes.

USER docs stay (and get cleaned). DESIGN and DEV docs go to quarantine by default; if the user wants to keep them, `docs/archive/`. Content that is still useful to contributors moves to `CONTRIBUTING.md` or `docs/` only after verifying it still matches the code. A README that is half design gets split: user part in the README, the rest quarantined. Never leave a design, plan or spec reference in user docs.

Moves go through the quarantine protocol: `.finalizzze/quarantine/<timestamp>/<original-path>`, one `MANIFEST.md` entry per move (path, reason, phase, disposition). Quote every path: `mv -- "$src" "$dst"`.

## README gate

Draft first, show it, get approval, then write. The README is end-user documentation only (skeleton and examples in `references/readme-template.md`):

- what it is, who it is for, status
- install, quickstart, usage, configuration
- troubleshooting / FAQ, contributing pointer, license pointer

Not in the README: architecture, design decisions, design rationale, plan/spec references, build instructions beyond user-level install, implementation details, agent plans, TODO lists. Visual assets the user wants in the README (banner, logo) are USER-facing and may stay; the design rationale behind them goes to quarantine, never into the README.

## README matches reality

Every command, flag, env var, file path, client name and count claimed in the README is checked against the source of truth, not memory or the old README:

- run the documented `--help` / CLI command where safe, or read the script or manifest that implements it;
- verify every file path exists (`test -e`, `ls`);
- verify every client, option, alias, skill and ZIP name against the installer / skill directories;
- verify every count (`all seven skills`, etc.) against the actual tree.

Unverifiable claim → removed, not kept "because it was there before". Missing feature → documented only if it works. Record how many claims were checked in the report's Verification section.

## Language

Keep the project's existing README language. If there is none, ask (default English).

## CHANGELOG

Keep a Changelog format (`Added`, `Changed`, `Fixed`, `Removed`). Bootstrap from `git log` when history exists, else `## [Unreleased]` with an `Initial release` section. Never invent entries.

## LICENSE

Always ask which license, offering MIT as the default; short guide in `references/license-guide.md`. Write the full standard text with the correct year and holder, and add the pointer line at the end of the README.

## The other essentials

- `SECURITY.md`: how to report a vulnerability (concise). For any public repo.
- `CONTRIBUTING.md`: setup, checks to run, commit/PR rules (concise, from what the repo actually does).
- `CODE_OF_CONDUCT.md`: optional, ask. Default to a short one or the Contributor Covenant.

## Commit and checks

Group doc changes into small `docs:` commits. Re-run the project checks after docs edits (some tests and CI read the README) and compare with the Baseline: no new failure. If a docs check exposes a code bug, list it for the code phase through the router; do not silently patch code in the docs phase.

## Anti-slop pass

No marketing fluff, no invented features, no emoji forests, no "elevate your workflow" prose. Delegate to `humanizer` when installed; otherwise apply its rules by hand: concrete sentences, no sales language.

## Done

Every doc classified and dispositioned, README approved and every claim verified against source, CHANGELOG/LICENSE/essentials in place, docs batches committed, checks showing no new failure vs the Baseline, report section updated.
