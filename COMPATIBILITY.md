# Compatibility

Where the skills were installed and whether they were actually loaded. The installer tests cover every client path and alias automatically; loading is checked by hand, client by client, and recorded here with the client version and the date.

Status legend: `not yet` - never checked by hand; `<client version> - YYYY-MM-DD` - skills listed by the client.

| Client | Loading verified | Notes |
|---|---|---|
| `agents` | not yet | shared `~/.agents/skills`, read by many clients |
| `hermes` | not yet | CLI, desktop, gateway; per-profile installs |
| `opencode` | 2.5.1 - 2026-12-18 | CLI and desktop; the seven skills load in an OpenCode session |
| `pi` | not yet | |
| `codex` | not yet | CLI, ChatGPT desktop, IDE extension |
| `claude` | not yet | Claude Code CLI, IDE and desktop |
| `cursor` | not yet | |
| `copilot` | not yet | CLI, app, VS Code |
| `gemini` | not yet | Gemini CLI |
| `goose` | not yet | |
| `amp` | not yet | shares `~/.config/agents/skills` with Goose |
| `roo` | not yet | |
| `kiro` | not yet | |
| `factory` | not yet | |
| `junie` | not yet | |
| `letta` | not yet | |
| `mistral` | not yet | Mistral Vibe CLI and desktop |
| `tabnine` | not yet | |
| `openhands` | not yet | shares `~/.agents/skills` |
| `openclaw` | not yet | |

Claude Desktop / claude.ai installs by ZIP upload (`--bundle`), not through a skills directory: its loading is verified through the plugin upload UI, not this table.

## skills.sh and the skills CLI

Distribution uses the standard `skills/` layout, so `npx skills add benoitpetit/finalizzze` discovers every skill without an extra manifest.

| Check | Command | Result |
|---|---|---|
| Discovery | `npx skills add benoitpetit/finalizzze -l` | 7/7 listed, 0 skipped |
| Install | `npx skills add benoitpetit/finalizzze -g -y` | 7/7 installed into `~/.agents/skills`, 0 skipped |

Verified 2026-12-26 with the skills CLI (latest). The skills.sh registry page is populated by install telemetry; a brand-new repository can 404 or show an empty list until the first installs are counted. That is indexing lag, not a skills defect - the CLI resolves the repository from GitHub directly.

Before that verification, `finalizzze-git` was skipped: its frontmatter description contained an unquoted `: `, which is invalid YAML. It is quoted now, and `npm run validate` rejects the pattern so a skill cannot silently disappear again.
