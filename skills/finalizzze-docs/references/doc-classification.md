# Doc classification: USER, MAINTAINER, DESIGN, DEV

Only the project's own docs: never walk vendored trees (`node_modules`, `vendor`, `.venv`, `dist`, `build`, `target`, `.git`) - a markdown file inside a dependency is not a project doc.

Read the document, not its name. A `docs/architecture.md` can be user-facing (if users integrate it); a `README.md` can be pure design.

## Signals

| Signal in the doc | Class |
|---|---|
| Install / usage / configuration / FAQ for end users | USER |
| Architecture rationale, "how we built", trade-offs, rejected options | DESIGN |
| Specs, plans, task lists, agent-generated plans or summaries | DESIGN |
| "TODO: implement X", scratch notes, debugging logs, build notes | DEV |
| API reference that consumers use | USER |
| Internal API notes ("the handler calls the service which...") | DESIGN |
| Roadmap, changelog (in CHANGELOG format) | USER (roadmap optional) |
| ADRs, contractual specs, ops runbooks, security docs, migrations and restore procedures, AGENTS.md/CLAUDE.md and agent instructions, architecture notes maintained for contributors | MAINTAINER |

## Mixed documents

Split by section, not by file: copy the USER sections into the README (or the user doc), archive the rest. Keep the original in quarantine so nothing is lost.

## Destinations

- USER → cleaned, kept in place (README at the root, others in `docs/` or as the convention dictates).
- MAINTAINER → kept in place (or `docs/` for maintainers when the project has one); never auto-quarantined; the report lists them.
- DESIGN / DEV → `.finalizzze/quarantine/...` by default; `docs/archive/` if the user wants to keep them; `CONTRIBUTING.md` / `docs/` if useful to contributors.
- Unknown → the "to decide" list with a one-line question.

## Never

- Never delete a doc in this phase (quarantine only).
- Never rewrite a DESIGN doc into a USER doc by inventing content: only what the source supports.
- Never keep a design doc at the root where users land first.
- Never quarantine a MAINTAINER document (ADR, contractual spec, runbook, security doc, migration/restore procedure, AGENTS.md): it is kept and listed in the report.
