#!/usr/bin/env python3
"""Mechanical invariants for memory-bank/backlog.md.

The archive procedure already states these rules in prose, and real backlogs still
violated them: 29 items in one project sat marked ✅ Done inside the open Tech Debt
section with no twin under ## Closed — one of them literally saying "this top-summary
line just never got removed". A rule the agent must remember is a rule it can skip;
this checks the file instead.

    scripts/check-backlog.py ~/projects/ster-hotels
    scripts/check-backlog.py --quiet ~/projects/profmed   # exit code only, for CI

Exit 0 = clean, 1 = violations found, 2 = usage/IO error.

Reports only what the file itself proves. It does not edit anything: moving an entry
into ## Closed needs the full record merged, which is a judgement call for ARCHIVE.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

# Top-level entries only: a nested "- **ID**" inside another item is a cross-reference,
# not a second record. Queue sections legitimately reference IDs owned elsewhere.
# One record may close several items: "TD-169 + TD-171", "TD-141/TD-142", "TD-151 / TD-208".
ENTRY = re.compile(r"^- \*\*([A-Z]{1,6}-\d+(?:\s*[+/]\s*[A-Z]{1,6}-\d+)*)\*\*(.*)$")
ID = re.compile(r"[A-Z]{1,6}-\d+")
SECTION = re.compile(r"^## (.+)$")
# A completion marker, not any mention of the words. Three traps found on real data:
#   "_Closed: TD-051_" in a discovery footer is provenance, not a status;
#   "was not done (authenticating is out of scope)" is the opposite of done;
#   "Partially done" / "Word part ✅ fixed … PDF part = FI-…" is still open work.
# So: require a ✅ or an explicit Done(…) status, then reject negation and partials.
DONE_MARK = re.compile(r"✅|resolved-as-stale|\bDone\s*\(|\*\*Done\*\*|—\s*Done\b", re.I)
# The Russian alternations are kept on purpose: this checker runs against OTHER projects'
# backlogs, and several of them are written in Russian. Dropping the markers would silently
# stop catching unfinished work there.
NOT_DONE = re.compile(
    r"not\s+done|wasn't\s+done|still\s+pending|partially\s+done|partial\b|"
    r"не\s+завершён|частично|остаётся|ещё\s+не|pending\b",
    re.I,
)
# A pointer sends the reader elsewhere instead of carrying the body: either ## Closed
# or the task's own archive file. Both are legitimate resting places for the record.
# `см.` is the Russian "see": same reason as NOT_DONE above.
POINTER = re.compile(r"(see|см\.?)\s*`?(?:##\s*Closed|archive/[^`\s]+\.md)", re.I)
ARCHIVE_PTR = re.compile(r"see\s*`(archive/[^`]+\.md)`", re.I)


def parse(text: str) -> tuple[dict[str, list[tuple[str, int, str]]], dict[str, int]]:
    """Return {section: [(id, line_no, whole_entry_block)]} and section start lines.

    The block runs to the next top-level entry or section heading, because a marker or
    a pointer often sits several lines below the ID — reading only the first line both
    misses done items and misreads wrapped pointers as missing ones.
    """
    sections: dict[str, list[tuple[str, int, str]]] = {}
    starts: dict[str, int] = {}
    current = "(before first section)"
    sections[current] = []
    pending: tuple[str, int, list[str]] | None = None
    bucket = sections[current]

    def flush() -> None:
        nonlocal pending
        if pending is not None:
            ident, line, body = pending
            text = "\n".join(body)
            # "TD-169 + TD-171" is one record closing both items.
            for one in ID.findall(ident):
                bucket.append((one, line, text))
            pending = None

    for n, line in enumerate(text.splitlines(), 1):
        heading = SECTION.match(line)
        if heading:
            flush()
            current = heading.group(1).strip()
            sections.setdefault(current, [])
            bucket = sections[current]
            starts[current] = n
            continue
        entry = ENTRY.match(line)
        if entry:
            flush()
            pending = (entry.group(1), n, [entry.group(2)])  # IDs split at flush
            continue
        if pending is not None:
            pending[2].append(line)
    flush()
    return sections, starts


def is_closed_section(name: str) -> bool:
    return name.strip().lower().startswith("closed")


def is_done(block: str) -> bool:
    """True only for a finished record.

    The marker must appear in the entry's own status clause — the text before the first
    blank line or metadata footer — not anywhere in the body: an open item may quote
    "TD-NNN — ✅" as an example, or say a sibling task is still pending.
    """
    lines = block.strip().splitlines()
    if not lines:
        return False
    head = lines[0]
    # A quoted example (`TD-NNN — ✅`) is not this entry's status.
    stripped = re.sub(r"`[^`]*`", "", head)
    if not DONE_MARK.search(stripped):
        return False
    return not NOT_DONE.search(stripped)


def check(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    sections, starts = parse(text)

    closed_ids: set[str] = set()
    closed_text = ""
    for name, entries in sections.items():
        if is_closed_section(name):
            closed_ids.update(i for i, _, _ in entries)
    # An item can be closed inside another record: "Closes FI-050 + FI-052", or named
    # only by its task id. Treat any ID mentioned in the Closed section as recorded.
    lines = text.splitlines()
    for name, start_line in starts.items():
        if not is_closed_section(name):
            continue
        # Slice by the parsed heading line, not text.index(): the literal "## Closed"
        # also occurs inside queue prose, which silently widened the slice to the
        # whole file and made every open item look recorded.
        end = min((s for s in starts.values() if s > start_line), default=len(lines) + 1)
        closed_text += "\n".join(lines[start_line - 1 : end - 1])
    closed_ids.update(ID.findall(closed_text))

    problems: list[str] = []

    for name, entries in sections.items():
        if is_closed_section(name):
            continue
        for ident, line, rest in entries:
            if not is_done(rest):
                continue
            # What matters is pointer-vs-body, not the section's name: a grouped bug
            # list keeps pointers just like a phased queue does.
            if POINTER.search(rest):
                arch = ARCHIVE_PTR.search(rest)
                if arch:
                    if not (path.parent / arch.group(1)).is_file():
                        problems.append(
                            f"{path}:{line}: {ident} points at {arch.group(1)}, "
                            f"which does not exist."
                        )
                elif ident not in closed_ids:
                    problems.append(
                        f"{path}:{line}: {ident} points at ## Closed but has no record "
                        f"there — the pointer is broken."
                    )
                continue
            if ident in closed_ids:
                problems.append(
                    f"{path}:{line}: {ident} is closed and recorded in ## Closed, but this "
                    f"entry under '{name}' still carries the body — reduce it to a pointer."
                )
            else:
                problems.append(
                    f"{path}:{line}: {ident} marked done under '{name}' with no record in "
                    f"## Closed — move the full record there, then leave a pointer or delete it."
                )

    # Duplicate top-level records inside one section: the same ID recorded twice.
    for name, entries in sections.items():
        seen: dict[str, int] = {}
        for ident, line, _ in entries:
            if ident in seen:
                problems.append(
                    f"{path}:{line}: {ident} has a second top-level record in '{name}' "
                    f"(first at line {seen[ident]})."
                )
            else:
                seen[ident] = line

    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("projects", nargs="+", help="project roots containing memory-bank/backlog.md")
    ap.add_argument("--quiet", action="store_true", help="print nothing; rely on the exit code")
    args = ap.parse_args()

    total = 0
    for root in args.projects:
        path = Path(root).expanduser() / "memory-bank" / "backlog.md"
        if not path.is_file():
            print(f"!! {path}: not found", file=sys.stderr)
            return 2
        problems = check(path)
        total += len(problems)
        if not args.quiet:
            print(f"== {path.parent.parent.name}: {len(problems)} violation(s)")
            for p in problems:
                print(f"   {p}")

    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())