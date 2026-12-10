# Reflection: TD-014 — the checks stage accepted a reported result as proof

**Task ID:** `td-014`
**Date:** 2026-12-10
**Complexity:** Level 2 (mode `bug`)

## Summary

`done --stage checks` closed the checks stage on a check recorded as `source: reported` —
a result nobody ran, which the schema itself describes as "nothing proves it was run". The gate
at `cmd_done` read only `passed` and never looked at `source`.

Found while diagnosing why deploys fail after nearly every task in a separate project: across 12
run files **every** task recorded `reported` and **none** recorded `executed`. The task that shipped
the defect which then failed CI had `build` 286 ms and `checks` 535 ms with a full-suite command in
`checks.command`.

The fix: `check --manual` declares a check genuinely unwrappable; the gate refuses a `reported`
result without that declaration; `status` and the panel name which of the three origins applies.

## What Went Well

- **The cause was read from the code, not guessed.** `cmd_done:540` was found by reading the
  guard, and the reproduction (`check --exit-code 0` then `done`) confirmed it before any edit.
- **The trap was identified during VAN, not during BUILD.** `test_a_reported_exit_code_is_recorded_
  as_reported_not_executed` asserted that a reported check *may* complete the stage, so a blunt ban
  would have broken a legitimate case (a watched browser). The plan predicted the test would need
  `--manual`, and it did.
- **Three mutation checks, all reproducing:** gate disabled → 1 failure; `manual` forced to `false`
  → 2 failures (reproduced independently by the reviewer); client branch removed → the new
  rendering test is the only failure.
- **The evidence for this very task was recorded as `executed`**, not `reported` — the fix was
  applied to its own record.
- The independent reviewer drove live routes, reproduced every mutation claim, and read the run
  file itself rather than trusting the build report.

## Challenges

- **I closed `checks` before the change was finished.** The stage was completed on a 175-test run,
  then the panel half was added on the user's request, taking the suite to 176. The state machine
  correctly refuses to re-record a check outside the `checks` stage, so the only honest path was
  cancelling the run and repeating it with `--reopen` (the cancelled record kept as `.2.json`).
  This cost a full re-pass of the route.
- **The plan did not include the panel at first.** The project lesson "a record nobody reads does
  not exist" was already in `lessons.md` and I did not apply it while writing the plan — the panel
  half was added only when the user pushed.
- The reviewer's notes 1 and 4 are the same class of defect this task exists to fix: a check that
  cannot fail (`manual` deleted from the Host payload leaves 176/176 green) and an assertion weaker
  than it reads (`--command` appears in both refusal strings, so it does not pin the new message).

## Lessons Learned

1. **Do not close a stage while the person can still widen the change.** `checks` is a one-shot
   record: once written, the state machine refuses to re-record it outside the `checks` stage, and
   the only way back is cancelling and repeating the run. Ask whether the change is final before
   `done --stage checks`.

2. **A gate that reads one field of a two-field fact is not a gate.** The record carried both
   `passed` and `source` from the day it was written; the guard read `passed`. When a record
   distinguishes a fact from a claim, every consumer of it must read the distinguishing field —
   otherwise the distinction exists only in the JSON.

## Process Improvements

- The restart itself worked cleanly: `finish --cancelled` + `start --reopen` kept the previous
  record beside the new one, and the timeline of the abandoned attempt stayed readable. Worth
  remembering as the prescribed recovery, not a workaround.

## Technical Improvements / Follow-ups

- **`manual` in the Host payload has no test** (reviewer note 1). Deleting the `manual:` line from
  `dsh-plugin/index.js` leaves the plugin suite at 176/176. A `/mb-run/status` assertion on
  `body.run.checks.manual` would close it. *Verified by the reviewer by mutation.*
- **One test assertion is weaker than it reads** (reviewer note 4):
  `test_a_reported_check_without_the_manual_flag_cannot_complete_the_stage` asserts `--command`
  appears in stderr, but both refusal strings contain it. The fixture (`passed: true`) is what
  actually keeps the assertion meaningful.
- **Hardcoded Russian in an otherwise translated panel** (`dsh-plugin/client.js:685`):
  `run.checks.passed ? 'пройдены' : 'упали'` instead of `T('passed')`/`T('failed')`. Observed on the
  live panel in an EN session: `Checks | пройдены`. Confirmed present at `HEAD:685` before this
  task — a regression from the localization task, not from TD-014.

## Feature Ideas

- **The panel is not self-sufficient at a stage boundary.** At `reflect` the panel offers only
  `Resume stage`, `Reread`, `Capture screen`; there is no button that starts the stage, so the
  person must return to the chat to know what to do next. A "Continue" button that wakes the agent
  with the concrete stage ("run the reflect procedure") would close the gap with the existing
  `wake()` mechanism. *Stated by the user as the reason the plugin feels redundant.*

## Next Steps

- ARCHIVE: close TD-014, file the three technical follow-ups as TD entries and the panel gap as an
  FI, commit the task's work locally.
- Then take on the "Continue" button (feature idea above) as the next task.