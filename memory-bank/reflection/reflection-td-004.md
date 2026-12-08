# Reflection: TD-004 — `--level -1` is not parsed in the start line

**Task ID:** TD-004
**Date:** 2026-12-07
**Complexity:** Level 1 (the run mode `task`, the gates passed)

## Summary

`start <task> --level -1` in the panel no longer swallows the flag: the minus reaches the existing
range check, and the panel answers "the complexity level is 1, 2, 3 or 4, not -1" — in three
spellings (the flag at the end, at the start, `--level=-1`). No run is created, the agent is not woken.
The edit is one character in the pattern (`\d+` → `-?\d+`) plus tests; the runner and the schema did not change, because
argparse already rejects a negative level.

## What it was, what I fixed, whether it was checked

- **The bug** — the minus did not get past the `\d+` pattern: the level silently stayed 2, the flag stayed in
  the title, and from the title's Latin letters and digits came the slug **`level-1`**, which is what the run was named.
- **The fix** — `(-?\d+)`; the value goes into the same range check as `--level 9`.
- **Checked** — by tests (`host.test.mjs` 45 → 47), by a mutation (remove the minus → exactly the new
  test fails), and by an end-to-end run through the same `mb-gate` handler the panel calls: three refusals,
  zero files, zero wake-ups; `--level 3` — success, `level: 3`, a clean title.

## Plan vs. reality

The plan and the code agree after the review round. There was one divergence: in the plan I promised "the same pattern when
cutting out", while in the first version I left `\d+` with the comment "the minus does not reach here". The reviewer rightly
said that this is true only thanks to the check 13 lines above — the code is brought to one form with the parsing.

## What went well

- **Check rather than reason.** The task began with my not knowing what it was about (the panel writes only `title` into
  the run) — but the reproduction through the real handler answered in a minute: the symptom,
  the cause, the three guilty lines.
- **The mutation immediately showed the edit's boundary:** the "cutting out" mutation never failed once — so there
  is no code there that can be checked, and that became the reason not to guard it twice.

## What was harder than expected

- **My own memory.** While writing the task I overwrote `tasks.md` wholesale and lost the
  "Recently Completed" table — 8 entries with links to the archives. The reviewer caught it, I restored it from git.
  This is the second time (the first — `backlog.md` when archiving `gate-subject`): a full overwrite of a memory file
  wipes history that nobody asked to touch.
- **A gate that did not exist.** I wrote "the gate is open", having checked it by eye, not with `mb-run.py status`.
  The user saw a panel with no button and asked "which button should I press". A statement of fact
  without a measurement is the same mistake as "checked on the screen" from memory.

## Lessons

See `memory-bank/lessons.md` — three added.

## Process improvements

- **A guard on gates.** If the answer says "the gate is open", it must be confirmed by the
  `GATE OPEN` line from `mb-run.py status`, otherwise the answer is not considered sent. Today it rests only on
  discipline.
- **The task record from the panel loses the description.** Only `title` lands in the run file; the wake-up
  message begins with «Задача <title> взята в работу» ("Task <title> has been taken into work"). In a hidden chat the agent does not see what the task is about.
  I suggest filing a TD (not fixed in this task).

## Technical improvements / debt

Only observations with a command:

- **TD-007 (filed by this review, reproduced).** Only the **first** `--level` is parsed:
  `start Задача --level 4 --level -1` → level 4, title `"Задача --level -1"`, id `level-1` — the same
  symptom, a different cause (a pattern with `^|\s`, the first match is taken).
- **Not debt (checked, deliberate):** cutting out the flag without a test for the minus — the minus does not reach it,
  because the refusal is returned above; the code is brought to one form with the parsing.
- **A review note:** `dsh-plugin/README.md` — a clarification about the refusal was added; I did not write a separate test for
  the README.

## Feature ideas

- A `request` field in the run file: store the task's original line/description, not just `title` —
  then the agent in a hidden chat sees the task without the conversation history.

## Next steps

`/mb-archive`: close TD-004 (move it from `## Tech Debt` to `## Closed` with a note about the commit),
a local commit.