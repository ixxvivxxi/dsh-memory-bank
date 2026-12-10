# TASK ARCHIVE: TD-022 + TD-023 — the harness that could not see the dictionary

## Metadata
- **Task ID:** `td-022` (TD-023 folded in at the user's request)
- **Completed:** 2026-12-10
- **Complexity:** Level 1 — Quick Fix (mode `quick`)

## Summary

Two gaps left by TD-017, both in the client test harness: a dead `locale` option, and a checks
verdict tested only for the passing case. Closing the second properly required replacing how the
harness supplies a language — injecting a copy of the two words could never reveal a key renamed in
the dictionary the plugin actually ships.

## Requirements

- Remove the dead `locale` option.
- Assert the failing verdict in both languages, so a rename of the `failed` key fails a test.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `dsh-plugin/test/client.test.mjs` | `locale = 'en'` removed; `mountPanel` now takes `language`. The `locale.register` stub **captures the tables the bundle registers** (`ctx.locale.register(NS, { ru: RU, en: EN })`) and `bind` reads `captured.dicts[language]`. The verdict block is a 2x2 loop over {en, ru} x {passed, failed} asserting the extracted verdict text. |
| `memory-bank/*` | Task record (with the superseded plan kept visible), backlog, lessons, archive. |

### Architecture Decisions

- **Bind the shipped tables, not an injected copy.** Round 1 passed a `dict` from the test, which
  proved only that the panel asks for the right *key*. The reviewer showed that a key renamed in the
  shipped dictionary stays invisible that way — the exact gap TD-023 names.
- **Assert the extracted value, not a regex.** `verdictOf(html)` reads the verdict out of the span;
  a loose `/>failed</` match was satisfied by the fallback rendering the key itself.

### Testing

- `scripts/test-all.sh`: **189/189**, exit 0, 2026-12-10, recorded as `source: executed`.
- Mutations (restored, reproduced independently by the reviewer): swapping the branches fails all 4
  verdict tests; renaming the RU `упали` key fails exactly 1; renaming **or deleting** the EN
  `failed` key leaves 189/189 green.
- Round 1 was rejected: the reviewer filed two blockers and both were reproduced before the rewrite.

## Documentation

- `dsh-plugin/test/COVERAGE.md` — not updated: it already says the verdict is labelled per language;
  this task changed how that is proven, not what is claimed.
- `memory-bank/tasks.md` — the plan is marked superseded with the reason, so the two rounds the design
  went through stay visible.

## Lessons Learned

1. **A test that injects its own dictionary cannot see the shipped one.** Proving that the code asks
   for key `X` is not proving the table has `X`; the gap is only closed by binding what the panel
   actually ships.
2. **`activeDict[key] ?? key` makes a value that equals its key undetectable.** An entry
   `failed: 'failed'` renders identically whether it exists or not, so no value-based assertion can
   protect it — filed as TD-024 with the sentinel-fallback fix.

## Tech Debt & Follow-ups Added to Backlog

- **TD-024** — an entry whose value equals its key is invisible to value-based tests.
- **TD-025** — the harness silently accepts an unknown `language` tag.

## References

- Reflection: none (mode `quick`: the route ends at review)
- Creative: not applicable