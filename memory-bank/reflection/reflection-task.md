# Reflection: the task timeline

**Task:** `task` · **Date:** 2026-12-04 · **Complexity:** Level 3 · **Mode:** `task`

## What was done

The panel draws the run as a Gantt chart: a row per stage, the duration, a bar per attempt,
a red bar on a failure, hatching while waiting for a person's decision, an axis and a legend.

The root of the work is in the state machine: `mb-run.py` **never recorded `ms`**, although the field was in the schema.
The duration had to be derived from the timestamps, while closing a stage and opening the next one record the same
second — so everything closed got a zero width. Now the runner records the measured time, and the panel
puts exactly that on the axis.

## What went well

- The reviewer was a separate process and found five real defects, including the one I considered fixed
  ("a decided gate is not drawn": the host simply did not return the opening time).
- A mutation check: after the second review I reverted the host line and made sure the host test fails.
  Without that, the test for a decided gate passed on a fixture that never occurs in real life.
- `design_audit` caught an offset of a fraction of a percent from `margin-left: auto` that is invisible to the eye.

## What was harder than expected

**Assembling a long `h(...)` tree by hand.** Three times an error in a closing bracket did not fail but silently
dropped part of the tree — the axis and the legend were computed but not rendered. It was discovered only because
I was looking at the screenshot rather than at the tests. The cure was extracting the parts into variables.

**Separating "the file's record" from "the live measurement".** A stage's progress is `Date.now()`, while the chart is the
file's records. Twice I tried to reconcile them, and both times I spoiled one for the other. The right answer:
these are different quantities, and a divergence between them is legitimate.

## What is left (recorded in the review)

- The `×2` on a stage does not account for the last attempt still running: a stage with one open attempt
  will show "×1" without a mark.
- The panel does not redraw itself while a stage is running: the age updates on the next reading of the file.

## Lessons → `lessons.md`

Four rules were recorded (time as a fact; a client test does not prove the host's data; assemble long markup
piece by piece; backticks inside a CSS template string break JS).

## The check "through the entry point"

**Not performed.** The panel was checked by rendering and by a screenshot of real data, but **it was never opened in a live DSH**: edits to the Host
part require a restart, and this session has no access to the page. This is
a recorded gap, not a "checked": before the task can be considered closed for people, the tab has to be
opened in the application.