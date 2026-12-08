# TASK ARCHIVE: FI-001 — links to the task's artifacts

## Metadata
- **Task ID:** FI-001 · **Completed:** 2026-12-07 · **Complexity:** Level 2

## Summary

The finished run's card now shows the paths to the task's reflection and archive.

## Implementation

### Changes Made
- `dsh-plugin/index.js` — `artifactsOf()` + the `artifacts` field in `describe()`; the lookup is by the item's ID and the
  run name's prefix.
- `dsh-plugin/client.js` — the «Рефлексия» ("Reflection") and «Архив» ("Archive") lines on a finished run.
- `dsh-plugin/test/host.test.mjs` — 52 → 54 (the artifacts are found; absence gives `null`), the fixture
  learned to create nested directories.
- `dsh-plugin/test/client.test.mjs` — 80 → 82 (the lines exist on a finished run, not on a running one).

### Testing
- `scripts/test-all.sh`: 46 Python + 136 plugin, 0 fail.
- Mutation: remove `artifacts` from `describe()` → 2 tests fail.

## Documentation
- `memory-bank/backlog.md` — the item moved to `## Closed`.

## Lessons Learned
- The run name and the artifact name diverge: link by ID, not by filename.
- A fixture must create the directories it writes into.

## References
- Reflection: [`reflection/reflection-fi-001.md`](../reflection/reflection-fi-001.md)

## Verification (2026-12-07, live DSH through CDP)

Read **from the DOM**, not from a frame: the finished run's card contains
`Рефлексия memory-bank/reflection/reflection-…md` ("Reflection …") and `Архив memory-bank/archive/archive-…md` ("Archive …").
Before that there were three wrong conclusions from cropped screenshots — corrected when
`--remote-debugging-port` appeared.