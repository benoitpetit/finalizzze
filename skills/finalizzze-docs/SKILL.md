---
name: finalizzze-docs
description: "Documentation triage and end-user docs for a repo about to be finalized: README, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. Use when the finalizzze run needs its docs phase, or to turn design notes into real user documentation."
---

# finalizzze-docs

The user is the reader now, not the developer. Separate what the user needs from what the agents wrote for themselves, rewrite the README as the product's front door, and file the essentials.

## Doc classification

Give every text doc in the project's own tree a class (rules and signals in `references/doc-classification.md`). Skip vendored trees (`node_modules`, `vendor`, `.venv`, `dist`, `build`, `target`, `.git`): a README inside a dependency is not the project's doc. Skip gitignored docs too (the ignore rules handle them) unless the user explicitly asks to triage them. Skip `.finalizzze/` (quarantine) and `FINALIZZZE-REPORT.md` (the run ledger).

- **USER**: README, install, usage, FAQ, API reference for users.
- **MAINTAINER**: ADRs, contractual specs, ops runbooks, security docs, migrations/restore procedures, AGENTS.md and agent instructions, architecture notes maintained for contributors.
- **DESIGN**: specs, plans, architecture notes, agent outputs, decision logs, design rationale.
- **DEV**: build notes, scratch files, TODO dumps, debugging notes.

USER docs stay (and get cleaned). MAINTAINER docs stay in place (or `docs/` for maintainers) and are listed in the report. DESIGN and DEV docs go to quarantine by default; if the user wants to keep them, `docs/archive/`. Content that is still useful to contributors moves to `CONTRIBUTING.md` or `docs/` only after verifying it still matches the code. A README that is half design gets split: user part in the README, the rest quarantined. Never leave a design, plan or spec reference in user docs.

Moves go through the quarantine protocol: `.finalizzze/quarantine/<timestamp>/<original-path>`, one `MANIFEST.md` entry per move (path, reason, phase, disposition). Quote every path: `mv -- "$src" "$dst"`. With the core available: `node <finalizzze-skill-dir>/core/cli.js quarantine move <path...> --reason R --phase docs`.

## README gate

Draft first, show it, get approval, then write. A general request to update all documentation, or a later "continue" without approval of the concrete draft, does not waive this gate. If approval is skipped, timed out, or unanswered, leave `README.md` unchanged, record the unresolved README findings, continue with the other docs, and do not repeat the same prompt unless the user reopens that decision. The README is end-user documentation only (skeleton and examples in `references/readme-template.md`):

- what it is, who it is for, status
- install, quickstart, usage, configuration
- troubleshooting / FAQ, contributing pointer, license pointer

Not in the README: architecture, design decisions, design rationale, plan/spec references, build instructions beyond user-level install, implementation details, agent plans, TODO lists. Visual assets the user wants in the README (banner, logo) are USER-facing and may stay; the design rationale behind them goes to quarantine, never into the README.

## README matches reality

Every command, flag, env var, file path, client name and count claimed in the README is checked against the source of truth, not memory or the old README:

- run the documented `--help` / CLI command where safe, or read the script or manifest that implements it; check every documented flag against the actual argument parser, not just the help prose;
- verify every file path exists (`test -e`, `ls`); parse relative Markdown links and confirm each target resolves;
- verify every client, option, alias, skill and ZIP name against the installer / skill directories;
- verify every count (`all seven skills`, etc.) against the actual tree.

Do not eyeball coverage when the repo has registries, manifests, or scripts. Run a small read-only audit that cross-checks:

- documented tool/command names and counts against the registry/test list/source extraction (report missing and extra names);
- every `process.env`/`env.*` key in source against all docs (grep `HERMES_`-only misses generic vars like `CHROME_PATH`, `REA_CLI`, or test overrides);
- every `package.json` script and every file under `scripts/` against the docs; put developer-only entries in `CONTRIBUTING.md` rather than bloating user pages;
- contradictory stale phrases after new features land (`not exposed yet`, `there is no ...`, old ports, old counts, `profile-wide` after scoping was added).

- Unverifiable claim → removed, not kept "because it was there before". Missing feature → documented only if it works. Record how many claims were checked in the report's Verification section.
- If tests or capability checks assert README content (tool-name coverage, counts, a contract row), keep a collapsed index or a minimal contract row when moving a table out, and run those checks before committing; moving the table alone can break them.

For a repo-wide docs-to-source audit, use this order:

1. Treat the canonical registry/schema as the source of truth; compare tool/command sets, not prose. Keep prompts, MCP resources, and CLI commands in separate sets so a prompt name is never reported as a missing tool.
2. Check each operation's schema and handler separately. A combined "import/export bounded" claim is suspect when only imports have an item cap; inspect defaults, maxima, units, and file-write side effects for each side.
3. Sweep env vars in both directions, then classify them as user-facing runtime config versus installer/check/test overrides. Document the former; do not force internal overrides into user docs.
4. Verify flags from the parser or `--help`, paths with `test -e`, and relative links; a documented flag the parser rejects is a defect even if the prose sounds plausible.
5. Report file:line, source evidence, and proposed wording. An audit request asks for findings, not blanket edit approval: apply user-facing doc changes only on explicit go-ahead unless the user asked for a correction.

Pitfalls: a prompt/resource name is not a tool; "import/export" is not one contract; a public env var and a test override can share a prefix; a doc can be true for one command and false for its sibling; a green coverage check does not prove every documented limit.

## README length and legibility

The README is a front door, not the manual. If it carries more than the first screen of setup, usage, and troubleshooting, move depth to `docs/` and keep the README skimmable. Use one guide per topic and do not duplicate long commands across README/docs. When moving content, check every relative link/anchor and any test/capability check that asserts README text or a table; update the check or keep a minimal contract row rather than breaking it.

## Language and code-facing text

Keep the project's existing README language, or `docsLanguage` from `finalizzze.config.json` when set. If there is none, ask (default English).

When the user requires the whole repository to be in one language, audit source strings, comments, logs, prompts, and test fixtures as well as Markdown. Accent/Unicode grep catches accented text but misses ASCII-only foreign labels (`Nom`, `Courriel`, `Envoyer`); follow it with a short targeted word-list search. Remove design/debug residue and meta statements from user docs (`end-user only`, `not exposed yet`, planned/future notes).

## CHANGELOG

Keep a Changelog format (`Added`, `Changed`, `Fixed`, `Removed`). Bootstrap from `git log` when history exists, else `## [Unreleased]` with an `Initial release` section. Never invent entries.

When the repo has a release/version guide (tags, changelog, assets, installer), keep install/update/rollback commands in that one guide, update version examples and any version-asserting tests on every bump, and link the guide from README/CONTRIBUTING instead of duplicating procedures. See `release-versioning` for the workflow.

## LICENSE

Always ask which license: offer the `license` value from `finalizzze.config.json` when set, else MIT as the default; short guide in `references/license-guide.md`. Write the full standard text with the correct year and holder, and add the pointer line at the end of the README.

## The other essentials

- `SECURITY.md`: how to report a vulnerability (concise). For any public repo.
- `CONTRIBUTING.md`: setup, checks to run, commit/PR rules (concise, from what the repo actually does).
- `CODE_OF_CONDUCT.md`: optional, ask. Default to a short one or the Contributor Covenant.

## Code source has priority

Standing rule: the code source is authoritative. If documentation contradicts code and the user says the code is right, correct the documentation or report the gap; do not change code to satisfy prose. Change code only when the documented behavior is the intended contract and the user asks for it (or it is a real bug), and cover the fix with a test.

## Commit and checks

Group doc changes into small `docs:` commits. Re-run the project checks after docs edits (some tests and CI read the README) and compare with the Baseline: no new failure. If a docs claim exposes a code bug, report it. Apply the Code source has priority rule: correct the documentation or report the gap unless the user asks for a code fix or the mismatch is a real bug in the intended contract; cover any code fix with a test. Never leave a claim describing behavior the code does not implement.

## Anti-slop pass

No marketing fluff, no invented features, no emoji forests, no "elevate your workflow" prose. Delegate to `humanizer` when installed; otherwise apply its rules by hand: concrete sentences, no sales language.

## Done

Every doc classified and dispositioned, README approved and every claim verified against source, CHANGELOG/LICENSE/essentials in place, docs batches committed, checks showing no new failure vs the Baseline, report section updated.
