# Contributing

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

- Node.js 22+.
- Nothing to install: zero dependencies.

## Checks

Run these before sending anything:

```bash
npm test               # node --test: installer, README claims, core commands, evals scoring, npm package
npm run validate       # structural check of skills/
npm run evals:validate # the eval fixtures are well formed
npm pack --dry-run     # the npm tarball ships only the intended files
```

## Changing a skill

- Each skill lives in `skills/<name>/SKILL.md`; the frontmatter `name` must equal the directory name.
- The `description` is one line, ends with what it is for, and contains "Use when ..." - that is what the agent harness matches on.
- Keep SKILL.md under ~500 lines; long checklists and templates go in `skills/<name>/references/`.
- The router `skills/finalizzze/SKILL.md` must reference exactly the sub-skills that exist: the validator fails on a dangling or an orphan reference.
- English content; the agent speaks the user's language at runtime.

## Tests

All `tests/*.test.js` files run with `node --test`. Every behavior change comes with a test (write it first, watch it fail). The installer tests cover every supported client path, aliases, auto-detection, conflicts and the Claude Desktop bundles; the README test checks its claims against the installer and the source tree; the core tests spawn the real CLI on real fixtures; the eval scoring is tested on synthetic worktrees.

The core CLI can be driven by hand: `npm run core -- --help` (or `node skills/finalizzze/core/cli.js <command>`).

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
3. Publish the npm package (manual step, by the maintainer who cuts the release; the Release workflow does not publish): once the tag is pushed and the GitHub release is green, run `npm publish --access public` from the tagged commit. The version published must match the tag (`package.json` version and CHANGELOG section are checked by `scripts/release-check.js`); `npm pack --dry-run` shows exactly what goes out (the package ships `bin/`, `skills/`, the installer, the validator and `scripts/install.sh`). Confirm parity after publishing with `npm view finalizzze@<version> version`.

## Never

- Commit a secret (`.env`, tokens). The suite flags them; do the same.
- Push to someone else's branch or rewrite shared history.
- Add a `Co-authored-by` trailer whose email belongs to someone else: GitHub matches that email to a GitHub account and shows it as a contributor.
