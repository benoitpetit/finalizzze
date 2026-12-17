#!/usr/bin/env bash
# Install the finalizzze skills into an agent skills directory.
# Usage: install.sh [--copy] [--force] [--dest DIR]
set -euo pipefail

mode=symlink
force=0
dest="$HOME/.config/opencode/skills"

while [ $# -gt 0 ]; do
  case "$1" in
    --copy) mode=copy ;;
    --force) force=1 ;;
    --dest)
      [ $# -ge 2 ] || { echo "--dest needs a directory" >&2; exit 2; }
      dest=$2
      shift
      ;;
    --dest=*) dest=${1#--dest=} ;;
    -h|--help)
      echo "usage: install.sh [--copy] [--force] [--dest DIR]"
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      exit 2
      ;;
  esac
  shift
done

src="$(cd "$(dirname "$0")/.." && pwd)/skills"
[ -d "$src" ] || { echo "no skills/ directory at: $src" >&2; exit 1; }
mkdir -p "$dest"

for dir in "$src"/*/; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  target="$dest/$name"

  if [ -e "$target" ] && [ ! -L "$target" ] && [ "$force" -ne 1 ]; then
    echo "skip $name: $target exists and is not a symlink (use --force to replace it)" >&2
    exit 1
  fi

  if [ "$mode" = copy ]; then
    if [ -e "$target" ] || [ -L "$target" ]; then rm -rf -- "$target"; fi
    cp -R -- "$dir" "$target"
    echo "copied $name"
  else
    if [ -e "$target" ] && [ ! -L "$target" ]; then rm -rf -- "$target"; fi
    ln -sfn -- "$dir" "$target"
    echo "linked $name -> $dir"
  fi
done

echo "done: $dest"
echo "restart the agent session to pick the new skills up"
