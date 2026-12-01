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
ENTRY = re.compile(r"^- \*\*([A-Z]{2,6}-\d+)\*\*(.*)$")
SECTION = re.compile(r"^## (.+)$")
# A completion marker, not any mention of the words: "_Closed: TD-051_" in a discovery
# footer is provenance, and an item may discuss closing another one in its body.
DONE_MARK = re.compile(r"✅|resolved-as-stale|\bDone\s*\(|\*\*Done\*\*|—\s*Done\b", re.I)
# A queue pointer ends by sending the reader to ## Closed; anything else is body text.
POINTER = re.compile(r"(see|см\.?)\s*`?##\s*Closed", re.I)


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
            bucket.append((ident, line, "\n".join(body)))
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
            pending = (entry.group(1), n, [entry.group(2)])
            continue
        if pending is not None:
            pending[2].append(line)
    flush()
    return sections, starts


def is_closed_section(name: str) -> bool:
    return name.strip().lower().startswith("closed")


def check(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    sections, _ = parse(text)

    closed_ids: set[str] = set()
    for name, entries in sections.items():
        if is_closed_section(name):
            closed_ids.update(i for i, _, _ in entries)

    problems: list[str] = []

    for name, entries in sections.items():
        if is_closed_section(name):
            continue
        # A queue keeps a pointer line by design; Tech Debt / Feature Ideas must not
        # retain a finished record at all (mb-archive Step 3).
        is_queue = "queue" in name.lower()
        for ident, line, rest in entries:
            if not DONE_MARK.search(rest):
                continue
            if is_queue:
                # mb-archive keeps a one-line pointer in a queue by design, and the
                # bracket may name a task id, a commit, or a user confirmation. Only
                # a pointer that still carries the task body is a violation.
                if not POINTER.search(rest):
                    problems.append(
                        f"{path}:{line}: {ident} done in queue '{name}' but the line still "
                        f"carries the task body — reduce it to a pointer at ## Closed."
                    )
                continue
            if ident in closed_ids:
                problems.append(
                    f"{path}:{line}: {ident} marked done but still listed under "
                    f"'{name}' AND present in Closed — remove the open copy."
                )
            else:
                problems.append(
                    f"{path}:{line}: {ident} marked done under '{name}' with no record "
                    f"in Closed — move the full record there, then delete this line."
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