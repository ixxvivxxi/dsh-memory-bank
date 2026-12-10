# TASK ARCHIVE: TD-018 — the continue verb refuses at an open gate

## Metadata
- **Task ID:** `td-018`
- **Completed:** 2026-12-10
- **Complexity:** Level 2 — Simple Enhancement (mode `task`)

## Summary

`/mb-gate continue` woke the agent with "carry on with the build stage" while a gate was open and
undecided. The guard lived only in the panel, where the Continue button hides; the verb it calls
checked nothing, so a typed command, an older panel or a second tab walked past a decision nobody
made. The verb now refuses with the runner's own condition, and TD-019's misleading message was
folded into the same change.

## Requirements

From the backlog item: make `/mb-gate continue` refuse while a gate is undecided, so the guard sits
where the action runs and not only where the button is drawn. The user asked for TD-019 to be taken
together, since both are message/guard defects in the same branch.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `dsh-plugin/index.js` | The `continue` branch refuses when `run.gate && !run.gate.decision` — the same condition `scripts/mb-run.py` uses — placed **before** the `!run.next` check so the refusal does not depend on `next`. A closed run (`active: null`) reports that instead of guessing; the old "it is finished, or a gate is already open" wording is gone. |
| `dsh-plugin/test/host.test.mjs` | Two tests: refusal at an undecided gate (wakes nothing), and success once the gate is answered — the second is what proves the guard tests `decision`, not the presence of `gate`. A `runScript` helper drives `mb-run.py` directly, matching the existing pattern in the same file. |
| `memory-bank/*` | Task record, backlog (TD-018 and TD-019 closed, TD-021 filed), lessons, reflection, archive. |

### Architecture Decisions

- **Reuse the runner's condition rather than invent a third phrasing.** `scripts/mb-run.py` already
  asks `run["gate"] and not run["gate"].get("decision")`; source and panel now ask one question.
- **The gate refusal goes first.** With a gate undecided, `next` is always set, so a later check
  would still be correct — but ordering it first makes the refusal independent of what `next`
  happens to hold.
- **Two tests, one per side.** A guard tested only on the refusal side can be turned into a blanket
  refusal and still pass; the "after the answer" test is the one that fails when `!decision` becomes
  a presence test.

### Testing

- `scripts/test-all.sh`: **185/185**, exit 0, 2026-12-10, recorded in the run as `source: executed`.
- Mutations (restored): guard removed → only the refusal test fails; `!run.gate.decision` weakened
  to a presence test → only the answered test fails. The reviewer reproduced both independently and
  probed all four gate kinds through both entry points.
- Deviation found while writing the tests: `/mb-gate` has no `gate` verb — opening a gate is an
  `mb_run` *tool* action — so the first version sent a usage error that nothing asserted and the
  gate never opened. The tests now drive the runner directly.

## Documentation

- `dsh-plugin/test/COVERAGE.md` — not updated: it already records that Continue hides at an open
  gate, and this change makes the host agree with it rather than adding behaviour.
- `README.md` / `dsh-plugin/README.md` — not updated: neither describes the command's refusals.

## Lessons Learned

1. **A guard needs a test on both sides** — the refusal and the state it must still allow.
2. **A test can pass for the wrong reason when its setup silently fails.** An unchecked usage error
   meant the test exercised a state it never created; one diagnostic printing the real `status`
   found it.

## Tech Debt & Follow-ups Added to Backlog

- **TD-021** — `cmd_answer` leaves `next` stale after a `question`/`limit` gate is answered, so
  `continue` sends the agent to re-open a decided gate. In the runner, not the plugin.

## References

- Reflection: [`reflection/reflection-td-018.md`](../reflection/reflection-td-018.md)
- Creative: not applicable (Level 2)