# TASK ARCHIVE: What you are approving — the subject of the gate in the sidebar

## Metadata
- **Task ID:** gate-subject
- **Completed:** 2026-12-07
- **Complexity:** Level 2 — Simple Enhancement (mode `task`, two gates)

## Summary

The Memory Bank panel asked for a decision blind: the gate's heading named the action but not the subject.
Now, in the decision block above the question, stands the "what we are approving" line, assembled only from the run file,
and the buttons are named by the action. Found and fixed along the way: the silent `mb-run.py start` (the form from the
README, the procedures and the panel was not parsed and exited with 0), a backtick in `STYLES` that broke the whole
client bundle, and route stages without glyphs.

## Requirements

When the panel asks for approval, show at least the minimum of what is being approved; `gate2` — the checks and the
review inside the decision block; `limit` — not to call it "Approve" but to name it by the action.

## Implementation

### Changes Made

**The panel's behaviour — `dsh-plugin/client.js`**
- the `mb-run__subject` line in the decision block: on `gate2` — the checks and the review verdict, on `gate1` — the fact
  that the plan was recorded; on a divergence the fact that answers the question goes first
  («ревью не принято: 3 блокирующих · проверки пройдены» — "review not accepted: 3 blocking · checks passed"); when a fact is absent — "not recorded" /
  "not performed", not silence;
- `approveLabel(kind)`: "Approve plan" / "Accept work" / "Allow one more attempt"; the refusal on the limit —
  "No, stop it";
- the decision block renders **only with an open gate** — a regression from this same diff, caught by the review;
- the route stages' glyphs moved from the CSS into the markup (`RouteStep`: ✓ / ▸ / ✕ / ○ / —), a passed
  gate is marked as a decision (`mb-run__chip--mark-decision`) and differs in colour;
- the duplicating "To the decision" in the card's footer and its `revealGate` were removed;
- the command's answer keeps its own line breaks (`mb-run__answer`, `white-space: pre-wrap`).

**The launching layer — `dsh-plugin/index.js`**
- an empty `/start` asks for a title ("Name the task…") before calling the script: `--title` is required,
  and a nameless run is no longer created.

**The state machine — `scripts/mb-run.py`**
- `split_project`: the project is accepted both before the subcommand and after it (the form from the README/procedures
  used to be parsed into nothing and exited with code 0);
- `--title` is required; dead guards and an unused import removed; the docstring describes both orders.

**The procedures and the documents**
- `skills/mb-go`, `skills/mb-review` — the start with `--title`;
- `README.md`, `dsh-plugin/README.md`, `docs/plugin-flow.md`, `dsh-plugin/test/COVERAGE.md`.

**The tests**
- `scripts/test-mb-run.py` 38 → 41 (`PipelineIntegrityTests`: both argument orders, the refusal without
  `--title`);
- `dsh-plugin/test/host.test.mjs` 43 → 45 (`mb_run` advances the run; an empty `/start` asks for a title);
- `dsh-plugin/test/client.test.mjs` 51 → 69: the subject line in the block before the buttons, all seven combinations
  of the facts, "not recorded"/"reported"/"self-check", the button names, the absence of the block without a gate,
  the bundle parses as in a browser (`new Function`), every stage with a glyph, a decision ≠ work,
  the answer's line breaks.

### Architecture Decisions
- **Do not invent the content.** The plan's goal from `tasks.md` was not brought into the panel: that is a new Host route
  that was not in the agreed direction. The line says only what is in the run file.
  This is the only deviation from the plan agreed at GATE1; everything else — beyond the plan (parsing
  `mb-run.py`'s arguments, `--title`, the route glyphs, the answer's line breaks) — was found on the screen and in the review.
- **The order of the facts is part of the meaning.** Acceptance begins with what prevents accepting; otherwise "checks
  passed" reads as the answer to "Accept the result?".
- **Glyphs are markup, not CSS.** `content: '✓'` inside a template literal broke the bundle; besides that,
  half the stages had no glyph at all.

### Testing
- `scripts/test-all.sh`: **41 Python + 114 plugin, 0 fail** — `source: executed`, the run record
  2026-12-06 22:54 UTC (trace state) and the final run on 2026-12-07 after the ARCHIVE edits
  (the documents + the docstring), a local tree; the checked suite's fingerprint — in `tasks/gate-subject.md`.
- Mutations (every new guard must fail): remove `gate &&` → 18; the decision colour as for done → 1;
  return the old `/start` → 1; "always the checks first" → 2; an optional `--title` → 1;
  `split_project` always `None` → 15 py + 8 host.
- **Verification on screen:** a live DSH, the Memory Bank tab, a capture through the `dsh-computer-use`
  plugin helper (`xw.py screenshot`, KDE Wayland portal), 2026-12-07: before the edit — the empty
  state and a route without glyphs; after — every stage marked, the acceptance gate with "checks passed ·
  review accepted" and the "Accept work" button. Screenshots: `.audit/panel.png`, `.audit/panel2.png`
  (gitignored).
- **Not checked:** hover, focus, polling every 4 s and pressing the gate with the button — `TD-001`.

## Documentation

- `README.md` — the gate buttons named by the action, the "what we are approving" line, a required `--title`, both
  argument orders.
- `dsh-plugin/README.md` — the same for the plugin.
- `docs/plugin-flow.md` — flow B describes the new line and the buttons.
- `dsh-plugin/test/COVERAGE.md` — the coverage and the counters (41 / 45 / 69).
- `scripts/mb-run.py` docstring — both argument orders and the required `--title`.
- `memory-bank/lessons.md` — 5 lessons of this task.

## Lessons Learned

1. "The screen is unreachable" is a conclusion after exhausting the means: `dsh-computer-use` has its own helper with
   a portal capture, which is what found the real defect.
2. The live screen sees states that are not in the fixtures: a markup edit silently removed `gate &&`.
3. A backtick in `STYLES` is caught by `new Function(source)`, not by a string test (that one is tautological).
4. The `start <project>` form, which every document writes, needs its own test.
5. A multi-line `str.replace` — by indices with verification; in this task that technique maimed
   files twice (the second time — the backlog itself during archiving; I had to revert it from git).

## Tech Debt & Follow-ups Added to Backlog

- **TD-005** — a foreign JSON in `.run/` breaks the run's status.
- **TD-006** — `skipped | attempt budget raised by user` draws "Implementation" struck through.
- **FI-003** — the decision history in the panel.
- The round 3 review notes were not filed as separate items: the blue colour of the decision marker and "a reported
  check counts as green" — product decisions, recorded in the reflection.

## References

- Reflection: [`reflection/reflection-gate-subject.md`](../reflection/reflection-gate-subject.md)
- Task record: [`tasks/gate-subject.md`](../tasks/gate-subject.md)