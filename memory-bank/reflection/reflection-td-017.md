# Reflection: TD-017 — the checks verdict follows the interface language

**Task ID:** `td-017`
**Date:** 2026-12-10
**Complexity:** Level 1 (mode `quick`)

## Summary

`dsh-plugin/client.js:694` rendered the checks verdict from hardcoded Russian literals
(`run.checks.passed ? 'пройдены' : 'упали'`), so an English session read `Checks | пройдены`. The
dictionaries already carried `passed`/`failed` in both languages, and the neighbouring facts in the
same block already went through `T(...)` — the verdict was the one string left behind by the
localization task. It now uses the existing keys; no dictionary entry was added.

## What Went Well

- **A scan found the real scope before any edit.** Enumerating Cyrillic string literals outside the
  `EN` (939–1101) and `RU` (1103–1265) objects returned exactly two hits, both on one line. The
  reviewer repeated the scan with its own tokenizer and got the same answer.
- **The tests now prove both directions.** EN says `passed`, RU says `пройдены`. Each is falsified by
  its own mutation: restoring the literal fails the EN test; forcing an English literal fails the RU
  test. A fix that merely translated the literal to English would have passed an EN-only test.
- **The reason the bug survived was identified, not just fixed.** The panel's translator falls back to
  `EN` when the host provides no `locale.bind`, and the test stub provided none — so every rendering
  test ran in English while the literal was Russian. That is why a green suite hid it.

## Challenges

- **My first harness change broke 98 tests.** I made `bind` unconditional and falling back to the key,
  so the whole panel rendered raw keys (`finishedAfter`, `stageVan`). The fix was to install `bind`
  only when a test passes a `dict`, leaving every existing test on the panel's own dictionary.
- **I left dead code in the diff.** `mountPanel` still destructures `locale = 'en'` from the earlier
  attempt; nothing reads it. The reviewer caught it (TD-022).
- **I tested only the passing verdict.** `checks.passed` is `true` in the fixture, so renaming the
  failing key would leave the suite green (TD-023). The success criterion named both words; I covered
  one.

## Lessons Learned

1. **A test that never binds the translator cannot see a hardcoded string.** The panel falls back to
   `EN` when no layer speaks up, so a rendering test runs in English while the source says otherwise.
   When a UI is translated, the harness must be able to *choose* the language — otherwise the whole
   translation layer is untested and a missing `T(...)` is invisible.

2. **Cover both words of a two-word verdict.** `passed`/`failed` is one behaviour with two branches;
   testing the true branch leaves the false branch free to be renamed into a missing key.

## Process Improvements

- The `quick` route still ran an independent review, and it was worth it: both findings came from a
  reviewer reading a two-line diff. "Small diff" is not "no review".

## Technical Improvements / Follow-ups

- **TD-022** — `mountPanel` destructures an unused `locale` option (my leftover).
- **TD-023** — the failing verdict is untested; `T('failedX')` would ship green.

## Feature Ideas

None.

## Next Steps

- ARCHIVE: close TD-017, file TD-022/TD-023 (done during the review round), commit locally.
- Remaining: TD-015, TD-016, TD-020, TD-021, TD-022, TD-023.