# Reflection: TD-018 — the continue verb refuses at an open gate

**Task ID:** `td-018`
**Date:** 2026-12-10
**Complexity:** Level 2 (mode `task`)

## Summary

`/mb-gate continue` woke the agent with "carry on with the build stage" while a gate was open and
undecided. The guard lived only in the panel, where the button hides; the verb it calls checked
nothing, so a typed command, an older panel or a second tab walked past a decision nobody made.

The verb now refuses with the runner's own condition, `gate && !decision`, placed before the
`!run.next` check so the refusal does not depend on what `next` happens to hold. TD-019 was folded
in: the "no next stage" message no longer claims a gate as a possible cause.

## What Went Well

- **The guard reuses the runner's condition instead of inventing one.** `scripts/mb-run.py` already
  asks `run["gate"] and not run["gate"].get("decision")`; the plugin now asks the same thing.
- **The decisive fact was found before writing the guard, not after.** `answer` leaves the `gate`
  object in place with a non-null `decision`, so a test on the presence of `gate` would refuse every
  run that had ever opened one. The second test exists solely to nail that down, and it is the one
  that fails when the guard is weakened to a presence test.
- **Each mutation kills a different test.** Removing the guard fails the refusal test; weakening it
  to a presence test fails the answered test. Neither test is decorative, and the reviewer
  reproduced both.
- The reviewer probed all four gate kinds, reached through both `done` and `mb-run.py gate`, with
  `next` pointing at a gate and past it — and found no remaining wake path.

## Challenges

- **My first tests silently proved nothing.** `/mb-gate` has no `gate` verb — opening a gate is an
  `mb_run` *tool* action — so `run(root, 'gate --kind question …')` fell into the
  `approve|reject|continue|stop` branch, returned a usage error my assertions never checked, and the
  gate never opened. The test then passed for the wrong reason in one case and failed confusingly in
  the other. Found only by adding a temporary diagnostic that printed the actual `status`.
- The first fix also changed behaviour nobody asked about: after `finish`, `status` returns
  `active: null`, so the new `!run` branch fired before the finished branch and the message stopped
  mentioning "finished". Caught by the existing test, not by me.
- The reviewer found a real pre-existing defect on the adjacent path: `cmd_answer` leaves `next`
  pointing at an already-decided `question`/`limit` gate, so `continue` then sends the agent to
  re-open a gate that was answered. Filed as TD-021 — it is the runner's to fix, not this diff's.

## Lessons Learned

1. **A test can pass for the wrong reason when the setup command silently fails.** The gate-opening
   call returned a usage error that nothing asserted, so the test exercised a state it never
   created. Assert the setup, or read the state back before the assertion that matters — a
   diagnostic that prints the real `status` found it in one run.

2. **The mitigation and the fact it guards must be discovered in the same place.** The `decision`
   field, not the presence of `gate`, is what makes a gate open; the runner had known that for a
   long time, and the panel branch that copied the logic dropped it.

## Process Improvements

- The mutation pairs are worth keeping as a habit: for a guard, write the test for the state it
  *allows* as well as the state it *refuses*. A guard tested only on the refusal side can be turned
  into a blanket refusal and still pass.

## Technical Improvements / Follow-ups

- **TD-021** — `cmd_answer` leaves `next` stale after a `question`/`limit` gate is answered, so the
  agent is sent to re-open a decided gate. In the runner, not the plugin.

## Feature Ideas

None.

## Next Steps

- ARCHIVE: close TD-018, file TD-021 (done in the review round), commit locally.
- Remaining panel batch: TD-015, TD-016, TD-017, TD-019 (folded in here), TD-020, TD-021.