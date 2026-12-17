# finalizzze

A suite of skills for AI coding agents that finalizes a repository before its first public push or a production cut: it cleans the structure, the code and the docs, rewrites the README for end users, sets up the essential files and leaves a verified report behind.

It exists for the end of a vibe-coding session: the project works, but files are everywhere, the README is a design journal, the license is missing and half the docs are agent notes. finalizzze puts it back in order interactively - it proposes, you confirm at the gates that matter.

## Requirements

- An agent harness that supports skills (OpenCode, Claude Code, Codex, ...).
- Node.js 20+ (for the repository's own validator/tests), bash (for the installer).

## Install

```bash
git clone <this repo> ~/workspace/finalizzze
bash ~/workspace/finalizzze/scripts/install.sh
```

The installer symlinks each skill into `~/.config/opencode/skills/` by default. Options: `--copy` (real copies instead of symlinks), `--dest <dir>` (another skills directory), `--force` (replace an existing non-symlink entry). Restart the agent session afterwards.

## The skills

| Skill | What it does |
|---|---|
| `finalizzze` | Entry point. Sets up the working branch, runs the phases, holds the gates, keeps the report. |
| `finalizzze-audit` | Read-only inventory: stack, git state, docs, red baseline, secrets, prioritized plan. |
| `finalizzze-clean` | Parasite files, structure, naming - everything quarantined, never deleted. |
| `finalizzze-code` | Dead code, unused deps, comment noise, and real bug fixes proven by tests. |
| `finalizzze-docs` | Doc triage, README for end users, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. |
| `finalizzze-git` | Ignore rules, untracking, attributes, commit organization. Never pushes. |
| `finalizzze-report` | Final verification walk, report, quarantine disposition. |

Each skill also works alone with a narrower mandate; the router is the normal entry point.

## How a run works

Ask your agent to finalize the project ("finalizzze", "prêt à publier", "clean the repo before pushing"). The router:

1. checks git (no repo: proposes `git init`; if you decline, read-only mode) and creates a `finalizzze/<date>` working branch;
2. runs the audit and shows you the plan - you decide the scope, and whether pre-existing failures get repaired or only "not made worse" (the default);
3. cleans, fixes and documents, phase by phase, with small commits;
4. stops at the gates: ambiguous fixes, the README draft, the license choice, the final quarantine purge;
5. leaves `FINALIZZZE-REPORT.md` on the branch: what was found, what was done, what remains.

Nothing is pushed: the push stays your decision.

## Safety

- Removed files go to `.finalizzze/quarantine/<timestamp>/` with a manifest; they are purged only on explicit confirmation.
- Git history is never rewritten; secrets are flagged, not purged.
- The repo is never left red: the project's own checks run after every batch.
- The suite never pushes, deploys or publishes.

## Development

```bash
npm test        # validator + installer tests (node --test)
npm run validate   # structural check of skills/
```

Design and implementation notes: `docs/`.

## License

MIT - see LICENSE.
