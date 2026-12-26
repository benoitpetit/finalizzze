#!/usr/bin/env bash
# Install the finalizzze skills into AI agent skills directories.
#
# Usage: install.sh [options]
#   --dest DIR        install into DIR only (no client auto-detection)
#   --agents LIST     clients to install into (comma-separated, see --list)
#   --all             install into every supported client
#   --copy            copy skills instead of symlinking them
#   --force           replace existing non-symlink entries
#   --dry-run         show the plan, change nothing
#   --bundle DIR      build Claude Desktop / claude.ai upload ZIPs in DIR
#   --list            list supported clients, paths and detection status
#   -h, --help        show this help
#   -V, --version     show the version
#
# Exit codes: 0 success or nothing to do, 1 install/preflight error,
#             2 usage error.
set -euo pipefail

: "${HOME:?HOME is not set}"

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$SCRIPT_DIR/.." && pwd)

# Single source of truth for the version: package.json.
VERSION="dev"
if [ -f "$ROOT/package.json" ]; then
  VERSION=$(sed -n 's/^[[:space:]]*"version": *"\([^"]*\)".*/\1/p' "$ROOT/package.json" | head -n1)
  VERSION=${VERSION:-dev}
fi

PROG="install.sh"

mode=symlink
force=0
dry_run=0
dest=""
agents_opt="auto"
agents=""
custom_dest=""
bundle_dir=""
list_only=0

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
die_usage() { printf 'error: %s\n\n' "$*" >&2; usage >&2; exit 2; }
info() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

usage() {
  cat <<EOF
finalizzze installer $VERSION

Install the finalizzze skills into AI agent skills directories.

Usage:
  bash $PROG [options]

Options:
  --dest DIR          Install into DIR only; skip client auto-detection.
  --agents LIST       Clients to install into, comma-separated (see --list),
                      or "all" / "auto" alone. Default: auto.
  --all               Install into every supported client.
  --copy              Copy skill directories instead of symlinking them.
  --force             Replace existing non-symlink skill entries.
  --dry-run           Show what would happen; change nothing.
  --bundle DIR        Build Claude Desktop / claude.ai upload ZIPs in DIR.
  --list              List supported clients, paths and detection status.
  -h, --help          Show this help.
  -V, --version       Show the version.

Clients: agents (shared), hermes, opencode, pi, codex, claude, cursor,
copilot, gemini, goose, amp, roo, kiro, factory, junie, letta, mistral,
tabnine, openhands, openclaw. Aliases: opencode-desktop, codex-desktop,
chatgpt, claude-code, hermes-desktop, vscode, vibe, universal.
Claude Desktop / claude.ai installs by ZIP upload; use --bundle DIR.

Without options the installer validates the suite, detects installed clients,
and symlinks the seven skills into each. If no client is detected, it installs
into the shared ~/.agents/skills directory.

Examples:
  bash $PROG --list
  bash $PROG --dry-run
  bash $PROG
  bash $PROG --agents opencode,claude,hermes
  bash $PROG --all
  bash $PROG --bundle ~/Desktop/finalizzze-claude

Restart the agent session after installing so the skills are picked up.
EOF
}

display_path() {
  case "$1" in
    "$HOME") printf '~\n' ;;
    "$HOME"/*) printf '%s/%s\n' '~' "${1#"$HOME"/}" ;;
    *) printf '%s\n' "$1" ;;
  esac
}

normalize_agent() {
  case "$1" in
    universal|shared) printf 'agents\n' ;;
    opencode-desktop|opencode-desktop-app) printf 'opencode\n' ;;
    codex-desktop|codex-cli|chatgpt|chatgpt-desktop) printf 'codex\n' ;;
    claude-code|claude-cli) printf 'claude\n' ;;
    hermes-desktop|hermes-agent|hermes-cli) printf 'hermes\n' ;;
    vscode|vs-code|copilot-cli) printf 'copilot\n' ;;
    vibe|mistral-vibe) printf 'mistral\n' ;;
    roo-code|roocode) printf 'roo\n' ;;
    *) printf '%s\n' "$1" ;;
  esac
}

is_client_name() {
  case "$1" in
    agents|hermes|opencode|pi|codex|claude|cursor|copilot|gemini|goose|amp|roo|kiro|factory|junie|letta|mistral|tabnine|openhands|openclaw) return 0 ;;
  esac
  return 1
}

agent_dir() {
  case "$1" in
    custom) printf '%s\n' "$custom_dest" ;;
    agents|openhands) printf '%s\n' "$HOME/.agents/skills" ;;
    hermes) printf '%s\n' "${HERMES_HOME:-$HOME/.hermes}/skills" ;;
    opencode) printf '%s\n' "$HOME/.config/opencode/skills" ;;
    pi) printf '%s\n' "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/skills" ;;
    codex) printf '%s\n' "${CODEX_HOME:-$HOME/.codex}/skills" ;;
    claude) printf '%s\n' "$HOME/.claude/skills" ;;
    cursor) printf '%s\n' "$HOME/.cursor/skills" ;;
    copilot) printf '%s\n' "$HOME/.copilot/skills" ;;
    gemini) printf '%s\n' "$HOME/.gemini/skills" ;;
    goose|amp) printf '%s\n' "$HOME/.config/agents/skills" ;;
    roo) printf '%s\n' "$HOME/.roo/skills" ;;
    kiro) printf '%s\n' "$HOME/.kiro/skills" ;;
    factory) printf '%s\n' "$HOME/.factory/skills" ;;
    junie) printf '%s\n' "$HOME/.junie/skills" ;;
    letta) printf '%s\n' "$HOME/.letta/skills" ;;
    mistral) printf '%s\n' "$HOME/.vibe/skills" ;;
    tabnine) printf '%s\n' "$HOME/.tabnine/agent/skills" ;;
    openclaw) printf '%s\n' "$HOME/.openclaw/skills" ;;
  esac
}

agent_label() {
  case "$1" in
    custom) printf 'Custom' ;;
    agents) printf 'Shared (.agents)' ;;
    hermes) printf 'Hermes Agent' ;;
    opencode) printf 'OpenCode (CLI/desktop)' ;;
    pi) printf 'Pi' ;;
    codex) printf 'Codex / ChatGPT' ;;
    claude) printf 'Claude Code' ;;
    cursor) printf 'Cursor' ;;
    copilot) printf 'Copilot / VS Code' ;;
    gemini) printf 'Gemini CLI' ;;
    goose|amp) printf 'Goose / Amp' ;;
    roo) printf 'Roo Code' ;;
    kiro) printf 'Kiro' ;;
    factory) printf 'Factory Droid' ;;
    junie) printf 'Junie' ;;
    letta) printf 'Letta Code' ;;
    mistral) printf 'Mistral Vibe' ;;
    tabnine) printf 'Tabnine' ;;
    openhands) printf 'OpenHands' ;;
    openclaw) printf 'OpenClaw' ;;
  esac
}

is_detected() {
  case "$1" in
    hermes) [ -d "${HERMES_HOME:-$HOME/.hermes}" ] ;;
    opencode) [ -d "$HOME/.config/opencode" ] || [ -d "$HOME/.config/ai.opencode.desktop" ] ;;
    pi) [ -d "${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}" ] ;;
    codex) [ -d "${CODEX_HOME:-$HOME/.codex}" ] || [ -d "$HOME/.config/Codex" ] ;;
    claude) [ -d "$HOME/.claude" ] ;;
    cursor) [ -d "$HOME/.cursor" ] ;;
    copilot) [ -d "$HOME/.copilot" ] || [ -d "$HOME/.config/Code" ] || [ -d "$HOME/.vscode" ] || [ -d "$HOME/Library/Application Support/Code" ] ;;
    gemini) [ -d "$HOME/.gemini" ] ;;
    goose|amp) [ -d "$HOME/.config/goose" ] || [ -d "$HOME/.config/amp" ] || [ -d "$HOME/.config/agents" ] ;;
    roo) [ -d "$HOME/.roo" ] ;;
    kiro) [ -d "$HOME/.kiro" ] ;;
    factory) [ -d "$HOME/.factory" ] ;;
    junie) [ -d "$HOME/.junie" ] ;;
    letta) [ -d "$HOME/.letta" ] ;;
    mistral) [ -d "$HOME/.vibe" ] ;;
    tabnine) [ -d "$HOME/.tabnine" ] ;;
    openhands) [ -d "$HOME/.openhands" ] ;;
    openclaw) [ -d "$HOME/.openclaw" ] ;;
    *) return 1 ;;
  esac
}

add_agent() {
  case ":$agents:" in
    *":$1:"*) return 0 ;;
  esac
  if [ -z "$agents" ]; then
    agents=$1
  else
    agents="$agents,$1"
  fi
}

dedupe_agents() {
  local seen="|"
  local out=""
  local a d
  local old_ifs=$IFS
  IFS=,
  for a in $agents; do
    d=$(agent_dir "$a")
    case "$seen" in
      *"|$d|"*) continue ;;
    esac
    seen="$seen$d|"
    if [ -z "$out" ]; then
      out=$a
    else
      out="$out,$a"
    fi
  done
  IFS=$old_ifs
  agents=$out
}

resolve_agents() {
  case "$agents_opt" in
    auto)
      agents=""
      for a in hermes opencode pi codex claude cursor copilot gemini roo kiro factory junie letta mistral tabnine goose amp openhands openclaw; do
        if is_detected "$a"; then add_agent "$a"; fi
      done
      if [ -z "$agents" ]; then add_agent agents; fi
      ;;
    all)
      agents="agents,hermes,opencode,pi,codex,claude,cursor,copilot,gemini,goose,amp,roo,kiro,factory,junie,letta,mistral,tabnine,openhands,openclaw"
      ;;
    *)
      old_ifs=$IFS
      IFS=,
      for raw in $agents_opt; do
        a=${raw# }
        a=${a% }
        [ -n "$a" ] || continue
        a=$(normalize_agent "$a")
        case "$a" in
          claude-desktop|claude-ai)
            IFS=$old_ifs
            die_usage "Claude Desktop / claude.ai uses ZIP upload: run 'bash $PROG --bundle DIR'"
            ;;
        esac
        if ! is_client_name "$a"; then
          IFS=$old_ifs
          die_usage "unknown client '$a' (see --list)"
        fi
        add_agent "$a"
      done
      IFS=$old_ifs
      if [ -z "$agents" ]; then die_usage "--agents needs at least one client"; fi
      ;;
  esac
  dedupe_agents
}

check_writable() {
  local d=$1
  while [ ! -e "$d" ]; do
    d=$(dirname "$d")
    if [ "$d" = "/" ]; then break; fi
  done
  if [ ! -d "$d" ]; then
    die "destination is not a directory: $1"
  fi
  if [ ! -w "$d" ]; then
    die "destination is not writable: $1"
  fi
}

same_dir() {
  [ -d "$1" ] && [ -d "$2" ] && [ "$(cd "$1" && pwd -P)" = "$(cd "$2" && pwd -P)" ]
}

inside_source() {
  local p=$1
  case "$p" in
    /*) ;;
    *) p="$PWD/$p" ;;
  esac
  if [ -d "$p" ]; then
    p=$(cd "$p" && pwd -P)
  fi
  case "$p/" in
    "$(cd "$SRC" && pwd -P)"/*) return 0 ;;
  esac
  return 1
}

plan_action() {
  local name=$1
  local target=$2/$1
  if [ -L "$target" ]; then
    if [ "$mode" = symlink ] && [ "$(readlink "$target")" = "$SRC/$1" ]; then
      printf 'ok\n'
    elif [ "$force" -eq 1 ]; then
      printf 'replace\n'
    elif [ "$(readlink "$target")" = "$SRC/$1" ]; then
      printf 'replace\n'   # our own link, other mode
    else
      printf 'conflict\n'  # foreign link: never replaced without --force
    fi
  elif [ -d "$target" ]; then
    if [ "$mode" = copy ] && diff -qr "$SRC/$1" "$target" >/dev/null 2>&1; then
      printf 'ok\n'
    elif [ "$force" -eq 1 ]; then
      printf 'replace\n'
    else
      printf 'conflict\n'
    fi
  elif [ -e "$target" ]; then
    if [ "$force" -eq 1 ]; then printf 'replace\n'; else printf 'conflict\n'; fi
  else
    if [ "$mode" = copy ]; then printf 'copy\n'; else printf 'link\n'; fi
  fi
}

install_one() {
  local name=$1 target=$2
  if [ "$mode" = copy ]; then
    cp -R -- "$SRC/$name" "$target" || die "cannot copy $name to $target"
  else
    ln -s -- "$SRC/$name" "$target" || die "cannot link $name to $target"
  fi
}

zip_into() {
  local out=$1 base=$2
  shift 2
  rm -f -- "$out" || die "cannot remove: $out"

  # Stage the paths so mtimes can be normalized without touching the source:
  # with SOURCE_DATE_EPOCH set, two bundles of the same content are identical.
  local stage rel
  stage=$(mktemp -d "${TMPDIR:-/tmp}/finalizzze-zip.XXXXXX") || die "cannot create a staging directory"
  for rel in "$@"; do
    mkdir -p -- "$stage/$(dirname "$rel")"
    cp -R -- "$base/$rel" "$stage/$rel" || { rm -rf -- "$stage"; die "cannot stage: $rel"; }
  done
  if [ -n "${SOURCE_DATE_EPOCH:-}" ]; then
    local stamp
    stamp=$(date -u -d "@$SOURCE_DATE_EPOCH" +%Y%m%d%H%M.%S 2>/dev/null || date -u -r "$SOURCE_DATE_EPOCH" +%Y%m%d%H%M.%S)
    find "$stage" -exec touch -h -t "$stamp" {} +
  fi

  if command -v zip >/dev/null 2>&1; then
    ( cd "$stage" && zip -Xqr "$out" "$@" ) || { rm -rf -- "$stage"; die "zip failed: $out"; }
  elif command -v python3 >/dev/null 2>&1; then
    python3 - "$out" "$stage" "$@" <<'PY' || { rm -rf -- "$stage"; die "zip failed: $out"; }
import os
import sys
import zipfile

out, base = sys.argv[1], sys.argv[2]
rels = sys.argv[3:]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
    for rel in rels:
        path = os.path.join(base, rel)
        if os.path.isdir(path):
            for root, _dirs, files in os.walk(path):
                for fname in files:
                    full = os.path.join(root, fname)
                    zf.write(full, os.path.relpath(full, base))
        else:
            zf.write(path, rel)
PY
  else
    rm -rf -- "$stage"
    die "zip or python3 is required for --bundle"
  fi
  rm -rf -- "$stage"
}

bundle_claude() {
  local out=$1
  local name dir plugin_root
  mkdir -p -- "$out" || die "cannot create bundle directory: $out"
  out=$(cd "$out" && pwd -P)

  for dir in "$SRC"/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    zip_into "$out/$name.zip" "$SRC" "$name"
    info "  wrote $(display_path "$out/$name.zip")"
  done

  plugin_root=$(mktemp -d "$out/.finalizzze-plugin.XXXXXX") || die "cannot create a temporary plugin directory"
  mkdir -p "$plugin_root/.claude-plugin" "$plugin_root/skills"
  cp -R -- "$SRC"/. "$plugin_root/skills/" || die "cannot copy skills into the plugin bundle"
  cat > "$plugin_root/.claude-plugin/plugin.json" <<EOF
{
  "name": "finalizzze",
  "displayName": "finalizzze",
  "version": "$VERSION",
  "description": "Repository finalization skills for AI coding agents.",
  "author": { "name": "benoitpetit" },
  "license": "MIT",
  "skills": ["./skills/"]
}
EOF
  cat > "$plugin_root/README.md" <<'EOF'
# finalizzze

A suite of seven skills that finalizes a repository before its first public push or production cut. It audits the project, cleans the tree, fixes proven bugs with tests, rewrites the user documentation, sets up the essential files, organizes git, and leaves a verified report behind. The router `finalizzze` is the entry point; each sub-skill also works alone with a narrower mandate. The suite is interactive and never pushes.
EOF
  zip_into "$out/finalizzze-plugin.zip" "$plugin_root" ".claude-plugin" "skills" "README.md"
  rm -rf -- "$plugin_root"

  cat > "$out/README.txt" <<'EOF'
Claude Desktop / claude.ai - finalizzze upload bundles
======================================================

Option A - all seven skills in one upload (recommended):
  1. Open claude.ai/plugins (or click Plugins in the Claude sidebar).
  2. Click Add, then Upload plugin.
  3. Choose finalizzze-plugin.zip.
  4. Enable the plugin or its skills if Claude asks.

Option B - one skill at a time:
  1. Open Customize > Skills (claude.ai/customize/skills), click + then
     Create skill, and choose Upload a skill.
  2. Upload each <skill>.zip (one ZIP per skill).
     If your UI only shows Plugins: Plugins > Add > Upload plugin -> <skill>.zip.

Skills uploaded to your Claude account also load in Claude Code when you sign
in with the same account. Claude Desktop does not read a local skills folder.
EOF

  info ""
  info "Claude Desktop / claude.ai bundles: $(display_path "$out")"
  info "  all skills in one upload: claude.ai/plugins -> Add -> Upload plugin -> finalizzze-plugin.zip"
  info "  one skill per upload: Customize > Skills -> Upload a skill -> <skill>.zip"
}

list_clients() {
  local a d st
  info "Supported clients:"
  info ""
  printf '  %-12s %-34s %s\n' "CLIENT" "SKILLS DIRECTORY" "STATUS"
  for a in agents hermes opencode pi codex claude cursor copilot gemini goose amp roo kiro factory junie letta mistral tabnine openhands openclaw; do
    d=$(agent_dir "$a")
    if is_detected "$a"; then st="detected"; else st="-"; fi
    printf '  %-12s %-34s %s\n' "$a" "$(display_path "$d")" "$st"
  done
  printf '  %-12s %-34s %s\n' "claude-desktop" "upload ZIP (--bundle DIR)" "n/a"
  info ""
  info "Aliases: opencode-desktop=opencode, codex-desktop/chatgpt=codex, claude-code=claude,"
  info "hermes-desktop=hermes, vscode=copilot, vibe=mistral, universal=agents."
  info ""
  info "Desktop/shared surfaces: Claude Code desktop uses ~/.claude/skills; Claude Desktop"
  info "and claude.ai use ZIP upload; ChatGPT desktop uses Codex (~/.codex/skills); OpenCode"
  info "desktop uses ~/.config/opencode/skills; Hermes desktop uses \$HERMES_HOME/skills."
}

# ---- parse ----------------------------------------------------------------

while [ $# -gt 0 ]; do
  case "$1" in
    --copy) mode=copy ;;
    --force) force=1 ;;
    --dry-run) dry_run=1 ;;
    --all) agents_opt="all" ;;
    --dest)
      [ $# -ge 2 ] || die_usage "--dest needs a directory"
      dest=$2
      shift
      ;;
    --dest=*) dest=${1#--dest=} ; [ -n "$dest" ] || die_usage "--dest needs a directory" ;;
    --agents)
      [ $# -ge 2 ] || die_usage "--agents needs a value"
      agents_opt=$2
      shift
      ;;
    --agents=*) agents_opt=${1#--agents=} ;;
    --bundle)
      [ $# -ge 2 ] || die_usage "--bundle needs a directory"
      bundle_dir=$2
      shift
      ;;
    --bundle=*) bundle_dir=${1#--bundle=} ; [ -n "$bundle_dir" ] || die_usage "--bundle needs a directory" ;;
    --list) list_only=1 ;;
    -h|--help) usage; exit 0 ;;
    -V|--version) printf 'finalizzze installer %s\n' "$VERSION"; exit 0 ;;
    --) shift; break ;;
    *) die_usage "unknown argument: $1" ;;
  esac
  shift
done

if [ $# -gt 0 ]; then die_usage "unexpected argument: $1"; fi

if [ "$list_only" -eq 1 ]; then
  list_clients
  exit 0
fi

if [ -n "$bundle_dir" ]; then
  if [ -n "$dest" ] || [ "$agents_opt" != auto ] || [ "$dry_run" -eq 1 ] || [ "$mode" = copy ] || [ "$force" -eq 1 ]; then
    die_usage "--bundle cannot be combined with install options"
  fi
fi

# ---- preflight ------------------------------------------------------------

SRC="$ROOT/skills"

[ -d "$SRC" ] || die "no skills/ directory at: $SRC"

skill_count=0
for dir in "$SRC"/*/; do
  [ -d "$dir" ] || continue
  name=$(basename "$dir")
  if [ ! -f "$dir/SKILL.md" ]; then
    die "skill '$name' has no SKILL.md"
  fi
  skill_count=$((skill_count + 1))
done
[ "$skill_count" -gt 0 ] || die "no skills found in $SRC"

if command -v node >/dev/null 2>&1; then
  if [ -f "$ROOT/skills/finalizzze/core/lib/skills-lint.js" ]; then
    if ! validation=$(node "$ROOT/skills/finalizzze/core/cli.js" skills lint --root "$ROOT/skills" 2>&1); then
      printf '%s\n' "$validation" >&2
      die "skills failed validation; fix them before installing"
    fi
  elif [ -f "$ROOT/scripts/validate-skills.js" ]; then
    if ! validation=$(node "$ROOT/scripts/validate-skills.js" --root "$ROOT/skills" 2>&1); then
      printf '%s\n' "$validation" >&2
      die "skills failed validation; fix them before installing"
    fi
  fi
elif [ -f "$ROOT/scripts/validate-skills.js" ]; then
  warn "Node.js not found; skipping skill validation (the skills themselves have no dependencies)"
fi

if [ -n "$bundle_dir" ]; then
  if same_dir "$bundle_dir" "$SRC" || inside_source "$bundle_dir"; then
    die "refusing: bundle directory is the skills source or inside it: $(display_path "$bundle_dir")"
  fi
  bundle_claude "$bundle_dir"
  exit 0
fi

if [ -n "$dest" ]; then
  case "$dest" in
    "~"*) dest="$HOME${dest#"~"}" ;;
  esac
  if [ "$agents_opt" != auto ]; then
    die_usage "--dest and --agents are mutually exclusive"
  fi
  agents="custom"
  custom_dest="$dest"
else
  resolve_agents
fi

dest_count=0
old_ifs=$IFS
IFS=,
for _ in $agents; do dest_count=$((dest_count + 1)); done
IFS=$old_ifs

has_codex=0
has_shared_agents=0
old_ifs=$IFS
IFS=,
for a in $agents; do
  case "$a" in
    codex) has_codex=1 ;;
    agents|openhands) has_shared_agents=1 ;;
  esac
done
IFS=$old_ifs
if [ "$has_codex" -eq 1 ] && [ "$has_shared_agents" -eq 1 ]; then
  warn "Codex reads both ~/.codex/skills and ~/.agents/skills; installing to both can show duplicate skills in Codex."
fi

conflicts=0
old_ifs=$IFS
IFS=,
for a in $agents; do
  target_dest=$(agent_dir "$a")
  if same_dir "$target_dest" "$SRC" || inside_source "$target_dest"; then
    die "refusing: destination is the skills source or inside it: $(display_path "$target_dest")"
  fi
  check_writable "$target_dest"
  for dir in "$SRC"/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    action=$(plan_action "$name" "$target_dest")
    if [ "$action" = "conflict" ]; then
      printf 'conflict: %s exists and is not an installed skill (use --force to replace)\n' "$target_dest/$name" >&2
      conflicts=$((conflicts + 1))
    fi
  done
done
IFS=$old_ifs
[ "$conflicts" -eq 0 ] || die "resolve the conflicts above, then re-run (or use --force)"

all_ok=1
old_ifs=$IFS
IFS=,
for a in $agents; do
  target_dest=$(agent_dir "$a")
  for dir in "$SRC"/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    [ "$(plan_action "$name" "$target_dest")" = "ok" ] || all_ok=0
  done
done
IFS=$old_ifs

# ---- plan / install -------------------------------------------------------

if [ "$dry_run" -eq 1 ]; then
  info ""
  info "DRY RUN - no changes will be made"
  if [ "$all_ok" -eq 1 ]; then
    info "All $skill_count skills are already up to date in $dest_count destination(s)."
    exit 0
  fi
  old_ifs=$IFS
  IFS=,
  for a in $agents; do
    target_dest=$(agent_dir "$a")
    info ""
    info "$(agent_label "$a") - $(display_path "$target_dest")"
    for dir in "$SRC"/*/; do
      [ -d "$dir" ] || continue
      name=$(basename "$dir")
      printf '  %-8s %s\n' "$(plan_action "$name" "$target_dest")" "$name"
    done
  done
  IFS=$old_ifs
  info ""
  info "Would install/update $skill_count skill(s) in $dest_count destination(s)."
  exit 0
fi

if [ "$all_ok" -eq 1 ]; then
  info ""
  info "All $skill_count skills are already up to date in $dest_count destination(s). Nothing to do."
  exit 0
fi

installed=0
kept=0
replaced=0
checked=0

old_ifs=$IFS
IFS=,
for a in $agents; do
  target_dest=$(agent_dir "$a")
  mkdir -p "$target_dest" || die "cannot create directory: $target_dest"
  info ""
  info "$(agent_label "$a") - $(display_path "$target_dest")"
  for dir in "$SRC"/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    target="$target_dest/$name"
    action=$(plan_action "$name" "$target_dest")
    checked=$((checked + 1))
    case "$action" in
      ok)
        printf '  %-8s %s\n' "ok" "$name"
        kept=$((kept + 1))
        ;;
      replace)
        if [ -L "$target" ]; then
          rm -- "$target" || die "cannot remove: $target"
        else
          rm -rf -- "$target" || die "cannot remove: $target"
        fi
        install_one "$name" "$target"
        if [ "$mode" = copy ]; then
          printf '  %-8s %s\n' "copy" "$name"
        else
          printf '  %-8s %s\n' "link" "$name"
        fi
        replaced=$((replaced + 1))
        ;;
      link|copy)
        install_one "$name" "$target"
        if [ "$mode" = copy ]; then
          printf '  %-8s %s\n' "copy" "$name"
        else
          printf '  %-8s %s\n' "link" "$name"
        fi
        installed=$((installed + 1))
        ;;
      conflict)
        die "target appeared while installing: $target"
        ;;
    esac
  done
done
IFS=$old_ifs

verified=0
old_ifs=$IFS
IFS=,
for a in $agents; do
  target_dest=$(agent_dir "$a")
  for dir in "$SRC"/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    target="$target_dest/$name"
    if [ "$mode" = copy ]; then
      [ -f "$target/SKILL.md" ] || die "verification failed: $target/SKILL.md is missing"
      diff -q "$SRC/$name/SKILL.md" "$target/SKILL.md" >/dev/null 2>&1 || die "verification failed: $target/SKILL.md differs from the source"
    else
      [ -L "$target" ] || die "verification failed: $target is not a symlink"
      [ "$(readlink "$target")" = "$SRC/$name" ] || die "verification failed: $target points to the wrong place"
    fi
    verified=$((verified + 1))
  done
done
IFS=$old_ifs

info ""
info "Summary: $installed installed, $kept already up to date, $replaced replaced."
info "Verified $verified/$checked skill placement(s) across $dest_count destination(s)."
info "Restart your agent session to pick up the skills."
