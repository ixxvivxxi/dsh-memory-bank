# Reflection: FI-001 — the task's artifacts in the card

**Task ID:** FI-001 · **Date:** 2026-12-07 · **Complexity:** Level 2

## Summary

A finished run now shows not only the route and the lessons but also the **result**: `reflection-*.md`
and `archive-*.md`. The lookup goes by the item's ID, and if the run name is longer — by its prefix
(`td-001-memory-bank-dsh` → `td-001`), because the run name and the artifact name do not match.

## What it was and what it is now

- `describe()` returned only the lessons and the attempts; the files existed alongside, but the panel did not know about them.
- Now `artifacts: { reflection, archive }` or `null`, and the card shows the path to each.

## Lessons

- **The run name is not the artifact name.** A run from the panel is named after the item's title, while the files are
  named by ID. Any link between them must look up by ID, not by an exact match.
- **A test fixture must create nested directories.** `project({...})` wrote only into
  `memory-bank/`, and the first version of the test failed on `memory-bank/reflection/`.
- **Coordinates only from a full screenshot.** In this task I stopped missing when I began
  taking the coordinates from `1920x1080` rather than counting them from a cropped frame.

## Next

`FI-002` — lessons behind a disclosure; `FI-003` — the decision history.