---
name: finalizzze-docs
description: Documentation triage and end-user docs for a repo about to be finalized: README, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. Use when the finalizzze run needs its docs phase, or to turn design notes into real user documentation.
---

# finalizzze-docs

The user is the reader now, not the developer. Separate what the user needs from what the agents wrote for themselves, rewrite the README as the product's front door, and file the essentials.

## Doc classification

Give every text doc in the project's own tree a class (rules and signals in `references/doc-classification.md`). Skip vendored trees (`node_modules`, `vendor`, `.venv`, `dist`, `build`, `target`, `.git`): a README inside a dependency is not the project's doc. Skip gitignored docs too (the ignore rules handle them) unless the user explicitly asks to triage them.

- **USER**: README, install, usage, FAQ, API reference for users.
- **DESIGN**: specs, plans, architecture notes, agent outputs, decision logs.
- **DEV**: build notes, scratch files, TODO dumps, debugging notes.

USER docs stay (and get cleaned). DESIGN and DEV docs go to quarantine by default; if the user wants to keep them, `docs/archive/`. Content that is still useful to contributors moves to `CONTRIBUTING.md` or `docs/`. A README that is half design gets split: user part in the README, the rest archived.

Moves go through the quarantine protocol: `.finalizzze/quarantine/<timestamp>/<original-path>`, one `MANIFEST.md` entry per move (path, reason, phase, disposition). Quote every path: `mv -- "$src" "$dst"`.

## README gate

Draft first, show it, get approval, then write. The README is end-user documentation only (skeleton and examples in `references/readme-template.md`):

- what it is, who it is for, status
- install, quickstart, usage, configuration
- troubleshooting / FAQ, contributing pointer, license pointer

Not in the README: architecture, design decisions, build instructions beyond user-level install, implementation details, agent plans, TODO lists.

## README matches reality

Every command, flag, env var and file path claimed in the README is checked against the source. Unverifiable claim → removed, not kept "because it was there before". Missing feature → documented only if it works.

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

## Anti-slop pass

No marketing fluff, no invented features, no emoji forests, no "elevate your workflow" prose. Delegate to `humanizer` when installed; otherwise apply its rules by hand: concrete sentences, no sales language.

## Done

Docs classified and dispositioned, README approved and truthful, CHANGELOG/LICENSE/essentials in place, report section updated.
