# Reflection: TD-008 — a repeat start must not erase the run

**Task ID:** TD-008
**Date:** 2026-12-07
**Complexity:** Level 1 (the run mode `task`, three review rounds)

## Summary

A second start of the same item from the panel no longer overwrites the run file: `start` refuses,
naming the file, the status and the stage, and a repeat is done with the **«Ещё раз»** ("Once more") button on the card (or
`/start <ID> --reopen`) — the previous record is renamed to `<slug>.<n>.json` and stays alongside.
The panel passes the flag on both start paths, and `mb_run` declares it in `parameters`.

## The bug, the fix, whether it was checked

- **The bug** — `cmd_start` checked only **active** runs and wrote to `<slug>.json` over everything;
  a finished and a cancelled one did not get in its way. `.run/` is not in git, so the record vanished without a trace.
- **The fix** — a refusal on a taken name + an explicit `--reopen`, which keeps the previous file alongside.
- **Checked** — 43 Python + 119 plugin green (`source: executed`); three mutations (remove
  the rename, remove the flag from the button, remove the flag from the panel's argv) each fail their test; an end-to-end
  pass through the `mb-gate` handler: "Take into work" → success, a repeat → a refusal, "Once more" → success and two files,
  the saved record `cancelled`.

## Plan vs. reality

The plan ("a refusal, the repeat — under another name") **was wrong in essence**, and this became clear at
the very first review: the panel starts an item by its title, and it offers no other name. The scope had to
be revised after the edit already — instead of "name it differently" came `--reopen`, which loses nothing
and is workable in one press.

## What went well

- The reviewer caught not a defect of the code but **a defect of the design**: my guard cut off the path for which the panel
  exists. That is more expensive than any typo.
- A test that reaches into the button's action itself (walking the React tree), not only into the rendered text.

## What was harder than expected

- Three rounds instead of one: the "refusal" edit → a scope revision → "refusal + reopen" → finishing the panel.
  Every round required rewriting the checks, because the executable code changed.
- **My own counters went stale twice**: the task record claimed 117 tests when there were already 119 —
  the third-round reviewer caught it. Recording a number without re-reading the run is a habit that lies.

## Lessons

See `memory-bank/lessons.md` — two added.

## Process improvements

- After every review round re-read `scripts/test-all.sh` **and** reconcile the numbers in the task record
  before handing the gate to the person. Once I handed over a tree with stale counters for acceptance.
- Keep the status records in one place: `tasks.md` stayed at "VAN complete → PLAN" while the run was in
  review, and the reviewer noticed that.

## Technical improvements / debt

Only observations with a reproduction:

- **A paired ID bypasses the hold check.** `- **TD-3 / TD-4**` gives `item.id = "TD-3 / TD-4"`, `idOnly`
  does not recognise such an id, and the "⏸ on hold" check does not fire — an item marked "needs a decision"
  starts. Reproduced by the reviewer through the `mb-gate` handler; in HEAD it is the same byte-for-byte, that is,
  the defect **precedes** this task. I did not file it in the backlog — your decision is needed on whether to file it.
- **A crash between the rename and the write** leaves the project without `<slug>.json`: the record is alive in
  `<slug>.2.json`, but `status` will say "no active run". It does not lose data, but it misleads.
- **A directory `<slug>.2.json`** in `.run/` gives an unhandled `IsADirectoryError` instead of a refusal.
- **A Cyrillic title** still gives the slug `task`: `/start Продолжить работу` ("Continue the work") → `task.json`.
  Now this is a refusal instead of a silent overwrite, but there are still no names.

## Feature ideas

- The run filename as the key for a repeat start is not described in `workflow.md § Policies` — this rule is worth
  recording where the other run rules are described.

## Next steps

`/mb-archive`: TD-008 into `## Closed`, a local commit; decide whether to file the paired-ID defect as an item.