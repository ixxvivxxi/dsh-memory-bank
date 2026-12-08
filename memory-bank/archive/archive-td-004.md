# TASK ARCHIVE: TD-004 — `--level -1` in the start line

## Metadata
- **Task ID:** TD-004
- **Completed:** 2026-12-07
- **Complexity:** Level 1 — Quick Fix (the run mode `task`, GATE1 and GATE2 passed)

## Summary

`start <task> --level -1` from the panel no longer swallows the flag: the minus reaches the existing
range check, and the panel refuses with "the complexity level is 1, 2, 3 or 4, not -1" — for three
spellings of the flag. No run is created, the agent is not woken; the values 1–4 work as before.

## Requirements

From the backlog record: `--level -1` is not parsed — the level silently stays 2, and "--level -1" lands
in the task name (and the run gets the name `level-1`). The reproduction — the same start line in the panel,
in the run file `title` contains the flag.

## Implementation

### Changes Made

| File | What |
|---|---|
| `dsh-plugin/index.js` | the `--level` pattern — `(-?\d+)`, and cutting out the flag — with the same pattern. The minus reaches the 1–4 range check (the `run.schema.json` schema), which already existed |
| `dsh-plugin/test/host.test.mjs` | 45 → 47: the refusal in three spellings (`… --level -1`, `--level -1 …`, `--level=-1`) without a run file and without a wake-up; a safety check `--level 3` with the flag before and after the title |
| `dsh-plugin/README.md` | one caveat: a level outside 1–4 is a refusal, not a silent default |
| `dsh-plugin/test/COVERAGE.md` | the counter 47 and the new coverage |
| `memory-bank/*` | the task, the reflection, the lessons, the backlog |

The runner (`scripts/mb-run.py`) and the schema did not change: argparse already rejects a negative level.

### Architecture Decisions

**A refusal, not a "default".** Per the schema `level` is an integer 1–4. `-1` has no meaning one can fall
back to, so the only honest answer is to name the range. The same behaviour already existed for
`--level 9`.

**One form for reading and cutting out the flag.** The first version left the cutting out without `-?` with the
comment "the minus does not reach here"; the reviewer pointed out that this is true only thanks to the check above.
The code is brought to one form — a test for this branch stays green with either of them, so guarding
it twice would mean keeping untestable code.

### Testing

- `scripts/test-all.sh`: **41 Python + 116 plugin, 0 fail** — `source: executed`, the record
  `2026-12-07 05:38:02 UTC`; nothing executable changed for this tree after the check
  (verified with `find -newer` and the hashes of six files).
- Review: `approved`, 0 blocking, 7 notes. The reviewer reproduced the refusal in three spellings himself,
  ran 22 input variants before and after the edit (only negative values change the behaviour),
  checked by mutation: remove `-?` → exactly the new test fails.
- An end-to-end check through the same `mb-gate` handler the panel calls: three refusals →
  **0 run files, 0 wake-ups**; `--level 3` → success, `level: 3`, a clean title.

## Documentation

- `dsh-plugin/README.md` — a level outside 1–4 is rejected.
- `dsh-plugin/test/COVERAGE.md` — 47 host tests and a description of the new coverage.
- `memory-bank/lessons.md` — three lessons of this task.

## Lessons Learned

1. Edit memory files in place, do not overwrite them wholesale: `tasks.md` lost the
   "Recently Completed" table and was restored from git (the second such case in the project).
2. "The gate is open" is a command's statement: without the `GATE OPEN` line from `mb-run.py status` the phrase is false.
3. Start flags: only the **first** is parsed (see TD-007).

## Tech Debt & Follow-ups Added to Backlog

- **TD-007** — only the first `--level` is parsed (found by the reviewer, reproduced).
- **TD-008** — a repeat start overwrites a finished run's file (observed on the repeat of TD-004
  from the panel).
- **FI-004** — keep the task's original text in the run, not just `title`.

## References

- Reflection: [`reflection/reflection-td-004.md`](../reflection/reflection-td-004.md)
- Task record: [`tasks/td-004.md`](../tasks/td-004.md)