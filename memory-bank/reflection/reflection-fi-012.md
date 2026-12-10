# Reflection: FI-012 — the panel can start the next stage

**Task ID:** `fi-012`
**Date:** 2026-12-10
**Complexity:** Level 2 (mode `task`)

## Summary

The Memory Bank panel could not start a stage. At a boundary it offered only `Resume stage`,
`Reread` and `Capture screen`, so a person standing at `reflect` had to return to the chat to find
out what to do — the reason the plugin felt redundant next to the chat.

The run payload now carries `next`/`nextTitle`, and a `Continue → <stage>` button calls a new
`/mb-gate continue` verb. The verb reads the run state and wakes the agent with the stage named.
When that stage is a gate it tells the agent to **open the gate and ask**, never to decide it.
The verb does not move the run itself: the stage belongs to the agent.

## What Went Well

- **The live check caught what tests could not.** After the Host restart the button rendered as
  `Continue → Review` (165×34, enabled); pressing it produced `fi-012: continuing → review` and the
  agent received "carry on with the review stage, following its procedure". A rendering test alone,
  as the project lesson warns, would have proven only that the markup exists.
- **The chosen option was implemented literally and guarded by a mutation.** Option B (show the
  button at a gate, tell the agent to ask) has its own test, killed when the `GATE_KINDS` branch is
  removed.
- **Four mutations, all reproducing** (three of them reproduced independently by the reviewer):
  gate branch removed; `!gate` dropped; the whole verb deleted (3 failures); payload `next`
  nulled. The new tests can fail.
- **The root cause was one missing field, not a missing feature.** `status --json` had returned
  `next` all along; only the panel payload dropped it.

## Challenges

- **I guarded only the client.** The button hides when a gate is open (`!gate && run.next`), but the
  host verb has no such check. The reviewer found it, and I reproduced it: with a `question` gate
  open, `status` shows `stage: gate1`, `next: build`, so a direct `/mb-gate continue` would wake the
  agent with "carry on with the build stage" past an undecided gate. Control is not lost — `enter`
  still refuses while a gate is undecided — but the plan asked for the refusal and the code lacks it.
- **The panel's own prompt went stale within seconds.** Its message said "run is at stage checks"
  while the run had already moved to `review`, because `check` and `done --stage checks` ran between
  the status read and the prompt being assembled. A snapshot taken for a prompt is a claim about
  the past by the time anyone reads it.
- The refusal message names two states it cannot tell apart ("no next stage — it is finished, or a
  gate is already open"), and is false for the gate case, where `next` is set.

## Lessons Learned

1. **Guard the verb as well as the button.** Hiding a control in the UI is not a refusal: the same
   command is reachable by typing it, by an older panel, and by a second tab. When an action must not
   happen in a state, the guard belongs where the action is performed, and the UI hiding is only a
   courtesy on top.

2. **`next` is set while a gate is open.** `mb-run.py gate` writes the gate but leaves `next` as it
   was, so "next exists" and "the run can proceed" are different facts. Code that treats a non-null
   `next` as permission will walk past an undecided gate.

## Process Improvements

- The run reached `checks` before the user's decision on the host-side guard, and the state machine
  then refused to take the fix without a full restart. This is the second time the same shape cost a
  route: the lesson "do not close a stage while the person can still widen the change" was written
  two tasks ago and I hit it again from a different side — the widening was not the user's request
  but the **reviewer's** remark. The question to ask before `done --stage checks` is broader than
  "is the change final?": it is "has anything that could still change it been consulted — the person
  and the reviewer?"

## Technical Improvements / Follow-ups

- **The host verb does not refuse while a gate is open** (reviewer note 1, reproduced). Add the
  `state.active.gate && !state.active.gate.decision` check and a message that names it.
- **The refusal message conflates two states** (reviewer note 2): "no next stage — it is finished, or
  a gate is already open" is false for the gate case, where `next` is set.
- **One test does not assert `woken.length`** (reviewer note 3): a regression that records nothing
  still fails, but through a throw rather than a clear message.

## Feature Ideas

- The panel could carry the stage it read into the prompt and the agent could reconcile, rather than
  the prompt quoting a stage that may already be stale. *Observed: the prompt said `checks` while
  the run was at `review`.*

## Next Steps

- ARCHIVE: close FI-012, file the three follow-ups as TD entries, commit locally.
- The follow-ups plus TD-015/016/017 are one coherent "panel hardening" batch, better taken
  together than as four separate routes.