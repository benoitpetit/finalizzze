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
