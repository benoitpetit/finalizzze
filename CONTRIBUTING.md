# Contributing

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

- Node.js 20+.
- Nothing to install: zero dependencies.

## Checks

Run both before sending anything:

```bash
npm test          # validator + installer tests (node --test)
npm run validate  # structural check of skills/
```

## Changing a skill

- Each skill lives in `skills/<name>/SKILL.md`; the frontmatter `name` must equal the directory name.
- The `description` is one line, ends with what it is for, and contains "Use when ..." - that is what the agent harness matches on.
- Keep SKILL.md under ~500 lines; long checklists and templates go in `skills/<name>/references/`.
- The router `skills/finalizzze/SKILL.md` must reference exactly the sub-skills that exist: the validator fails on a dangling or an orphan reference.
- English content; the agent speaks the user's language at runtime.

## Tests

`tests/validate-skills.test.js`, `tests/install.test.js`, `tests/skill-content.test.js` and `tests/readme.test.js` run with `node --test`. Every behavior change comes with a test (write it first, watch it fail). The installer tests cover every supported client path, aliases, auto-detection, conflicts and the Claude Desktop bundles; the README test checks its claims against the installer and the source tree.

## Client compatibility

`COMPATIBILITY.md` records which clients actually load the skills (the installer tests already cover every path and alias). To verify one:

1. `HOME=$(mktemp -d) bash scripts/install.sh --agents <client>` (or `--dest <dir>`)
2. Start the client, open its skills list (or ask it to list its skills), and check that the seven `finalizzze*` skills appear.
3. Record the client version and the date in `COMPATIBILITY.md`.

Clients read skills at startup: restart the session after installing.

## Commits

Small and logical, prefixed like `feat:`, `fix:`, `docs:`, `chore:`, `clean:`. One concern per commit.

## Release

1. Write the `## [X.Y.Z] - YYYY-MM-DD` section in `CHANGELOG.md` and bump `version` in `package.json` (the installer and the Claude plugin bundle read it from there).
2. Commit, tag `vX.Y.Z`, push the tag: the Release workflow checks the tag against `package.json` and the CHANGELOG, builds the reproducible bundles (`SOURCE_DATE_EPOCH`) and publishes the GitHub release with `sha256sums.txt`.
3. Publish the npm package: `npm publish` (the package ships `bin/`, `skills/` and the installer; `npm pack --dry-run` shows exactly what goes out).

## Never

- Commit a secret (`.env`, tokens). The suite flags them; do the same.
- Push to someone else's branch or rewrite shared history.
