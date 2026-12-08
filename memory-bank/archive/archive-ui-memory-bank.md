# TASK ARCHIVE: Rework the Memory Bank panel UI

## Metadata
- **Task ID:** `ui-memory-bank`
- **Completed:** 2026-12-06
- **Complexity:** Level 3 — Feature (UI)

## Summary

The Memory Bank panel shows not a "run log" but an answer to the question "what is happening now":
the state line first, the cross in the top right corner in any state, a finished run
dimmed and putting "what's next" first, the timeline honestly saying how many stages are actually
measured.

## Requirements

From a screenshot of a closed run (the task "a deliberate choice of the verification instrument"):

1. the close cross is not in the right corner but an orphan under the heading;
2. it is unclear whether the task is in progress or not;
3. it is not visually apparent what is happening now (the timeline is almost empty).

The person additionally agreed: lower UI edits of this size to `quick`/`bug` — carried out to
`TD-002`, not part of this task.

## Implementation

### Changes Made

| File | What changed |
|---|---|
| `dsh-plugin/client.js` | The `.mb-run__head-row` rule (the component set the class but there was no style — that is why the cross fell into a column under the heading); the state line `data-state` with a glyph, a verb, the place and the age of the stage, the state is taken **from the gate**; the cross in any state with an honest label on an open gate; `mb-run__run--over` for finished/cancelled; the "what's next" block moved **before** the card; the timeline summary "N of M stages with a time"; a stage with no measured time draws no bar; the legend only over the actual colours; the axis and the legend without the 176px offset; the route as a caption (✓ instead of ✓ in a circle, `▸` on the current one); the dead `.mb-run__pill--live` removed |
| `dsh-plugin/test/client.test.mjs` | 34 → 46 checks: the cross in the header row **and** the CSS rule, `data-state` for each state (including `cancelled` and `blocked` on the limit), the three "what's next" cases before the card/lessons, "a stage without a time draws no bar", an honest legend, the state from the gate rather than from the status word |
| `dsh-plugin/test/COVERAGE.md` | The list of client checks updated |
| `dsh-plugin/README.md` | What the tab shows |
| `docs/plugin-flow.md` | Flow C rewritten for the new look + a "What changed visually" section |
| `memory-bank/tasks.md`, `context.md`, `backlog.md`, `lessons.md` | The task's memory, four lessons, the reflection |

The Host (`dsh-plugin/index.js`), the state machine (`scripts/mb-run.py`) and the schemas **did not change**.

### Architecture Decisions

The decision from [creative-panel-ui.md](../creative/creative-panel-ui.md): the status moves into the header as one
line (option B), plus the time from option A and the separation of the route from the timeline from option C.
The proposals were given independently by two models (Qwen 3.7 Max, DeepSeek V4 Pro); the third (GLM 5.3) failed without a
result. Rejected: a separate "now" card (a third source of status and a new colour in the theme) and
collapsing the stage names into dots (a loss of meaning at 420px).

### Testing

- `scripts/test-all.sh` — **exit 0**, 86 plugin tests (was 74) + 35 Python, 2026-12-06, the working
  tree with an uncommitted edit; again — after the reviewer's notes, also exit 0.
- Mutation check: each new guard was disabled separately and the suite failed (the cross only
  for `finished`, `data-state` from the status word, the gate not affecting the state, "what's next" after
  the card, the summary removed, the legend always full, bars on unprocessed stages, the absence of the
  header's CSS rule, `cancelled` as `running`, the limit as `waiting`).
- An independent review (a separate subagent, DeepSeek V4 Pro): **approved**, 0 blocking, 6 notes;
  two notes were closed by code (guards for `cancelled` and for the attempt limit).
- **A manual check — a proxy, not the live application:** the panel components were rendered in headless Chrome at
  420px in three states (finished / waiting / running). Polling every 4 s, hover, pressing the cross and the
  loop "button → command → redraw" were **not checked** — `TD-001`.

## Documentation

- `docs/plugin-flow.md` — flow C rewritten; a "What changed visually" section added.
- `dsh-plugin/README.md` — a description of the tab.
- `dsh-plugin/test/COVERAGE.md` — the composition of the client checks.

## Lessons Learned

See [reflection-ui-memory-bank.md](../reflection/reflection-ui-memory-bank.md). Four went to `lessons.md`:
`/g` in text checks breaks the match; a mutation with a syntax error prints
`tests 0 / fail 0` and does not fail; a class in the markup without a rule in the styles — an invisible layout bug;
the panel can be rendered without DSH through `instance.components` and `instance.styles.STYLES`.

## Tech Debt & Follow-ups Added to Backlog

- `TD-001` — the panel has not been checked in a live DSH (polling, hover, the cross, the loop "button → command").
- `TD-002` — lower UI edits of this size to `quick`/`bug` (agreed with the person).
- `FI-001` — a link to the task's artifacts (reflection/archive) in the run card.
- `FI-002` — "Lessons of this task" behind a disclosure in a finished run.

## References

- Reflection: [`reflection/reflection-ui-memory-bank.md`](../reflection/reflection-ui-memory-bank.md)
- Creative: [`creative/creative-panel-ui.md`](../creative/creative-panel-ui.md)
- Run state: `memory-bank/.run/ui-memory-bank.json`