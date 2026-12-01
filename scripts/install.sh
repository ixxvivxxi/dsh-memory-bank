#!/usr/bin/env bash
# Link this plugin's mb-* skills into a project's .agents/skills/.
#
# Symlinks, not copies: one edit here is live in every linked project and in every
# harness that scans .agents/skills (DSH, Claude Code, Cursor, Codex, ...).
#
#   scripts/install.sh ~/projects/ster-hotels ~/projects/profmed
#   scripts/install.sh --check ~/projects/ster-hotels     # report drift, change nothing
#   scripts/install.sh --unlink ~/projects/ster-hotels    # remove only our own symlinks
#
# A real directory at the target is never overwritten: it is reported so you can
# diff it against the plugin and remove it deliberately.

set -euo pipefail

PLUGIN_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SKILLS_SRC="$PLUGIN_ROOT/skills"

# Relative link target, so a committed symlink survives a clone at another path.
# Both arguments must be absolute; the result is relative to the link's directory.
relative_path() {
  python3 - "$1" "$2" <<'PY'
import os, sys
print(os.path.relpath(sys.argv[2], sys.argv[1]))
PY
}

mode=install
case "${1:-}" in
  --check)  mode=check;  shift ;;
  --unlink) mode=unlink; shift ;;
  --help|-h)
    sed -n '2,13p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0 ;;
esac

if [ "$#" -eq 0 ]; then
  echo "usage: scripts/install.sh [--check|--unlink] <project-dir>..." >&2
  exit 2
fi

exit_code=0

for target in "$@"; do
  if [ ! -d "$target" ]; then
    echo "!! $target: not a directory" >&2
    exit_code=1
    continue
  fi
  project="$(cd "$target" && pwd)"
  dest="$project/.agents/skills"
  echo "== $project"

  if [ "$mode" = unlink ]; then
    for src in "$SKILLS_SRC"/mb-*; do
      name="$(basename "$src")"
      link="$dest/$name"
      if [ -L "$link" ]; then
        resolved="$(readlink -f "$link" || true)"
        case "$resolved" in
          "$SKILLS_SRC"/*) rm "$link"; echo "   removed $name" ;;
          *) echo "   kept $name — points outside this plugin ($resolved)" ;;
        esac
      fi
    done
    continue
  fi

  mkdir -p "$dest"

  for src in "$SKILLS_SRC"/mb-*; do
    name="$(basename "$src")"
    link="$dest/$name"

    if [ -L "$link" ]; then
      current="$(readlink -f "$link" || true)"
      if [ "$current" = "$(readlink -f "$src")" ]; then
        [ "$mode" = check ] && echo "   ok       $name"
        continue
      fi
      if [ "$mode" = check ]; then
        echo "   DRIFT    $name → $current (expected this plugin)"
        exit_code=1
      else
        rm "$link"
        ln -s "$(relative_path "$dest" "$src")" "$link"
        echo "   relinked $name (was → $current)"
      fi
      continue
    fi

    if [ -e "$link" ]; then
      # A real directory: possibly a diverged local copy. Never clobber it.
      if diff -rq "$src" "$link" >/dev/null 2>&1; then
        if [ "$mode" = check ]; then
          echo "   COPY     $name — identical to plugin, safe to replace with a symlink"
          exit_code=1
        else
          echo "   SKIP     $name — real directory, identical content; remove it and re-run to link"
          exit_code=1
        fi
      else
        echo "   DIVERGED $name — real directory differs from the plugin:"
        { diff -rq "$src" "$link" 2>/dev/null || true; } | sed 's/^/            /' | head -20
        exit_code=1
      fi
      continue
    fi

    if [ "$mode" = check ]; then
      echo "   MISSING  $name"
      exit_code=1
    else
      ln -s "$(relative_path "$dest" "$src")" "$link"
      echo "   linked   $name"
    fi
  done

  if [ "$mode" = install ] && [ ! -f "$project/memory-bank/workflow.md" ]; then
    echo "   note: no memory-bank/workflow.md — copy templates/workflow.md and fill it in"
  fi

  # Files created by an editor/agent often land mode 600. A container reading the repo
  # as another user (www-data) then cannot open them, and a test that reads SKILL.md or
  # a rule file fails with "Permission denied" rather than anything about the content.
  for f in "$project/memory-bank/workflow.md" "$SKILLS_SRC"/mb-*/SKILL.md; do
    [ -f "$f" ] || continue
    if [ ! -r "$f" ] || [ "$(stat -c '%a' "$f" 2>/dev/null | cut -c3)" = "0" ]; then
      echo "   UNREADABLE $f — mode $(stat -c '%a' "$f"); chmod 644 so other users/containers can read it"
      exit_code=1
    fi
  done
done

exit "$exit_code"