#!/usr/bin/env bash
# Install the finalizzze skills into agent skills directories.
#
# Usage: install.sh [options]
#   --dest DIR        install into DIR instead of auto-detecting agents
#   --copy             copy skills instead of symlinking them
#   --force            replace existing non-symlink entries
#   --dry-run          show the plan, change nothing
#   --agents LIST      comma-separated opencode/claude/codex, or all/auto alone
#   -h, --help         show this help
#   -V, --version      show the version
#
# Exit codes: 0 success or nothing to do, 1 install/preflight error,
#             2 usage error.
set -euo pipefail

: "${HOME:?HOME is not set}"

VERSION="1.0.0"
PROG="install.sh"

mode=symlink
force=0
dry_run=0
dest=""
agents_opt="auto"
agents=""
custom_dest=""

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
die_usage() { printf 'error: %s\n\n' "$*" >&2; usage >&2; exit 2; }
info() { printf '%s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }

usage() {
  cat <<EOF
finalizzze installer $VERSION

Install the finalizzze skills into an agent skills directory.

Usage:
  bash $PROG [options]

Options:
  --dest DIR          Install into DIR instead of auto-detecting agents.
  --copy              Copy skills instead of symlinking them.
  --force             Replace existing non-symlink entries.
  --dry-run           Show what would happen; change nothing.
  --agents LIST       Comma-separated opencode/claude/codex, or all/auto alone.
                      Default: auto (all detected; OpenCode if none).
  -h, --help          Show this help.
  -V, --version       Show the version.

Without options the installer validates the suite, detects the agent skills
directories it finds (OpenCode, Claude Code, Codex), and symlinks the seven
skills into each. If none exists, it uses the OpenCode directory.

Examples:
  bash $PROG --dry-run
  bash $PROG
  bash $PROG --copy --force
  bash $PROG --dest ~/my-agent/skills
  bash $PROG --agents opencode,claude
  bash $PROG --agents codex

Restart the agent session after installing so the skills are picked up.
EOF
}

display_path() {
  case "$1" in
    "$HOME") printf '~\n' ;;
    "$HOME"/*) printf '~/%s\n' "${1#"$HOME"/}" ;;
    *) printf '%s\n' "$1" ;;
  esac
}

agent_dir() {
  case "$1" in
    custom) printf '%s\n' "$custom_dest" ;;
    opencode) printf '%s\n' "$HOME/.config/opencode/skills" ;;
    claude) printf '%s\n' "$HOME/.claude/skills" ;;
    codex) printf '%s\n' "$HOME/.codex/skills" ;;
  esac
}

agent_label() {
  case "$1" in
    custom) printf 'Custom' ;;
    opencode) printf 'OpenCode' ;;
    claude) printf 'Claude Code' ;;
    codex) printf 'Codex' ;;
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

resolve_agents() {
  case "$agents_opt" in
    auto)
      agents=""
      for a in opencode claude codex; do
        if [ -d "$(agent_dir "$a")" ]; then add_agent "$a"; fi
      done
      if [ -z "$agents" ]; then add_agent opencode; fi
      ;;
    all)
      agents="opencode,claude,codex"
      ;;
    *)
      old_ifs=$IFS
      IFS=,
      for a in $agents_opt; do
        a=${a# }
        a=${a% }
        case "$a" in
          opencode|claude|codex) add_agent "$a" ;;
          *) IFS=$old_ifs; die_usage "unknown agent '$a' (expected: opencode, claude, codex, or all/auto alone)" ;;
        esac
      done
      IFS=$old_ifs
      if [ -z "$agents" ]; then die_usage "--agents needs at least one agent"; fi
      ;;
  esac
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
    else
      printf 'replace\n'
    fi
  elif [ -d "$target" ]; then
    if [ "$mode" = copy ] && diff -qr "$SRC/$1" "$target" >/dev/null 2>&1; then
      printf 'ok\n'
    elif [ "$force" -eq 1 ]; then
      printf 'replace\n'
    else
      printf 'conflict\n'
    fi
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

# ---- parse ----------------------------------------------------------------

while [ $# -gt 0 ]; do
  case "$1" in
    --copy) mode=copy ;;
    --force) force=1 ;;
    --dry-run) dry_run=1 ;;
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
    -h|--help) usage; exit 0 ;;
    -V|--version) printf 'finalizzze installer %s\n' "$VERSION"; exit 0 ;;
    --) shift; break ;;
    *) die_usage "unknown argument: $1" ;;
  esac
  shift
done

if [ $# -gt 0 ]; then die_usage "unexpected argument: $1"; fi

# ---- preflight ------------------------------------------------------------

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$SCRIPT_DIR/.." && pwd)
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
  if [ -f "$ROOT/scripts/validate-skills.mjs" ]; then
    if ! validation=$(node "$ROOT/scripts/validate-skills.mjs" 2>&1); then
      printf '%s\n' "$validation" >&2
      die "skills failed validation; fix them before installing"
    fi
  fi
elif [ -f "$ROOT/scripts/validate-skills.mjs" ]; then
  warn "Node.js not found; skipping skill validation (the skills themselves have no dependencies)"
fi

if [ -n "$dest" ]; then
  case "$dest" in
    "~") dest="$HOME" ;;
    "~/"*) dest="$HOME/${dest:2}" ;;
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
      printf 'conflict: %s exists and is not a symlink (use --force to replace)\n' "$target_dest/$name" >&2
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