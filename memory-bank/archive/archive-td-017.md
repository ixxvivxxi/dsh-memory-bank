# TASK ARCHIVE: TD-017 — the checks verdict follows the interface language

## Metadata
- **Task ID:** `td-017`
- **Completed:** 2026-12-10
- **Complexity:** Level 1 — Quick Fix (mode `quick`)

## Summary

The panel rendered the checks verdict from hardcoded Russian literals, so an English session read
`Checks | пройдены`. The dictionaries already carried `passed`/`failed` in both languages; the
verdict was the last string the localization task had left behind. It now uses those keys.

## Requirements

From the backlog item: stop hardcoding the verdict, and make the panel follow the interface language
the way the rest of the panel already does.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `dsh-plugin/client.js` | The verdict uses `T('passed')` / `T('failed')` — existing keys, no new dictionary entries. |
| `dsh-plugin/test/client.test.mjs` | `mountPanel` gained an opt-in `dict` option that installs `locale.bind`; without it no binding is provided, so all prior tests keep the panel's own dictionary. Two tests: EN says `passed`, RU says `пройдены`. |
| `memory-bank/*` | Task record, backlog (TD-017 closed; TD-022/TD-023 filed), lessons, reflection, archive. |

### Architecture Decisions

- **No new dictionary keys.** `passed`/`failed` existed in both `EN` and `RU` and were already used by
  the neighbouring facts — the defect was a literal, not a missing translation.
- **The harness change is opt-in.** Installing `bind` unconditionally made the panel render raw keys
  and broke 98 tests; it now appears only when a test supplies a dictionary.

### Testing

- `scripts/test-all.sh`: **187/187**, exit 0, 2026-12-10, recorded in the run as `source: executed`.
- Mutations (restored): restoring the literal fails the EN test; forcing an English literal fails the
  RU test. Each mutation kills a different test, so neither direction is decorative.
- The reviewer independently re-scanned for Cyrillic literals with its own tokenizer (0 outside the
  dictionaries), rendered both languages through the real bundle, and confirmed that with the literal
  restored and the new block removed all 98 prior client tests stay green — the defect was invisible.

## Documentation

- `dsh-plugin/test/COVERAGE.md` — not updated: it describes what the panel shows, not which language
  source each string comes from.
- `README.md` / `dsh-plugin/README.md` — not updated: neither documents the translation mechanism.

## Lessons Learned

1. **A rendering test that never binds the translator cannot see a hardcoded string** — the panel falls
   back to `EN`, so the suite ran in English while the source held Russian.
2. **A two-word verdict needs both words asserted**: renaming the failing key shipped green.

## Tech Debt & Follow-ups Added to Backlog

- **TD-022** — `mountPanel` destructures an unused `locale` option (leftover from the first attempt).
- **TD-023** — the failing verdict is untested; `T('failedX')` would ship green.

## References

- Reflection: [`reflection/reflection-td-017.md`](../reflection/reflection-td-017.md)
- Creative: not applicable (Level 1)