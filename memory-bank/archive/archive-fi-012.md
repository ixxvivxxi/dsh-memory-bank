# TASK ARCHIVE: FI-012 — the panel can start the next stage

## Metadata
- **Task ID:** `fi-012`
- **Completed:** 2026-12-10
- **Complexity:** Level 2 — Simple Enhancement (mode `task`)

## Summary

The panel could not start a stage: at a boundary it offered only `Resume stage`, `Reread` and
`Capture screen`, so a person standing at `reflect` had to go back to the chat to learn what to do —
which is why the plugin felt redundant beside the chat. The run payload now carries `next` and
`nextTitle`, and a `Continue → <stage>` button calls a new `/mb-gate continue` verb that wakes the
agent with the stage named. The verb never moves the run itself.

## Requirements

From the backlog item and the conversation: give the panel a way to begin the next stage, with the
target stage named so the agent knows which procedure to follow. Two choices were made by the user:
a **separate** button (not an extension of `Resume stage`), and **option B** — when the next stage is
a gate the button is still shown, and the agent is told to open the gate and ask the person, never to
decide.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `dsh-plugin/index.js` | The run payload carries `next` and `nextTitle`. A new `continue` verb in the `/mb-gate` handler reads `status --json` and wakes the agent: "carry on with the `<stage>` stage" for a stage, "open that gate and put the question to the person — do not decide it yourself" for a gate. `GATE_KINDS` is built from `schemas/routes.json`, the same source the runner uses. |
| `dsh-plugin/client.js` | A `Continue → <stage>` button, rendered when `run.next` is set and no gate is open, beside the untouched `Resume stage` (which keeps its own meaning: the agent has stopped answering). |
| dictionaries | `continueTo` in RU and EN. |
| `dsh-plugin/test/client.test.mjs` | 3 tests: the button names the next stage; it is absent for a finished run; it stays out of the way while a gate is open. |
| `dsh-plugin/test/host.test.mjs` | 4 tests: the payload names the next stage; the verb wakes without moving the run; at a gate it tells the agent to ask, not decide; a finished run is refused and nothing is woken. |
| `dsh-plugin/test/COVERAGE.md` | The panel-actions line now covers `Continue`. |
| `memory-bank/*` | Task record, lessons, backlog, reflection, archive. |

### Architecture Decisions

- **The verb wakes, it does not move.** Moving the run from the panel would let a press skip the
  procedure for that stage; the stage is the agent's work, and `mb-run.py enter` stays the only way
  to change the stage.
- **Option B (ask at a gate) instead of hiding the button.** Hiding would leave the person with
  nothing to press at exactly the moment the chain would otherwise break. Showing it and constraining
  the agent keeps the chain and keeps the decision with the person.
- **`Resume stage` was left alone.** It answers a different question ("the agent is stuck") and
  merging the two would make one label mean two things.

### Testing

- `scripts/test-all.sh`: **183/183** — exit 0, 2026-12-10, recorded in the run as `source: executed`.
- Mutations (all restored): removing the `GATE_KINDS` branch fails the ask-not-decide test; dropping
  `!gate` fails the open-gate test; deleting the whole verb fails 3 tests; nulling `next` in the
  payload fails the payload test. The reviewer reproduced these independently.
- **Live verification** (2026-12-10, Chrome DevTools Protocol on the running DSH, after a Host
  restart — a Host edit is invisible without one): the panel rendered `Continue → Review`
  (165×34 px, enabled). Pressing it produced `fi-012: continuing → review` + "The agent received the
  task and is starting the stage"; the agent received "carry on with the review stage, following its
  procedure"; the run stage stayed `checks`, confirming the press starts the stage without moving
  state.

## Documentation

- `dsh-plugin/test/COVERAGE.md` — the panel-actions line covers `Continue` and its two absences.
- `README.md` / `dsh-plugin/README.md` — not updated: neither enumerates the panel's actions.

## Lessons Learned

1. **Hiding a control is not a refusal.** The button hides at an open gate, but the verb it calls
   checks nothing — a typed command, an older panel or a second tab still reaches it.
2. **`next` is set while a gate is open.** `mb-run.py gate` writes the gate and leaves `next` alone,
   so "next exists" and "the run may proceed" are different facts.

## Tech Debt & Follow-ups Added to Backlog

- **TD-018** — The `continue` verb does not refuse while a gate is open (reproduced).
- **TD-019** — The refusal message conflates "finished" and "gate open".
- **TD-020** — The ask-not-decide test does not assert `woken.length`.

## References

- Reflection: [`reflection/reflection-fi-012.md`](../reflection/reflection-fi-012.md)
- Creative: not applicable (Level 2)