# Reflection: Rework the Memory Bank panel UI

**Task ID:** `ui-memory-bank`
**Date:** 2026-12-06
**Complexity:** Level 3

## Summary

The Memory Bank panel stopped being a "run log" and became an answer to the question "what is happening
now". What changed in `dsh-plugin/client.js`:

- **the close cross is in the top right corner in any state.** The cause was not the layout:
  the component sets the class `.mb-run__head-row`, but there was no rule for it in `STYLES`, so
  `justify-content: space-between` did not work and the button stood in a column under the heading;
- **the state is a line, not a pill**: `● идёт · Реализация · на стадии 7 мин` ("running · Implementation · at the stage for 7 min"),
  `⏸ нужно ваше решение · Утверждение плана` ("your decision is needed · Plan approval"), `✓ завершена за 3 мин` ("finished in 3 min"), `✕ отменена` ("cancelled"). The glyph, the word and
  the colour say the same thing; the state is taken **from the gate**, not from the status word;
- **a finished run fades and puts "what's next" first** — previously the backlog and the new-task field came
  after the timeline, the checks and three paragraphs of lessons;
- **the timeline explains itself**: the summary "1 of 6 stages with a time · 5 with no time", a stage without a
  measured time does not draw a 0.6 % tick bar, the legend names only the actual colours, the axis
  and the legend are no longer shifted by 176px, and the row's duration does not wrap.

The Host (`index.js`) and the state machine (`mb-run.py`) did not change: everything needed was already being returned.

## Plan vs. Reality

- **The plan had three phases; there were four** — the documentation (`docs/plugin-flow.md`, the `README`,
  `COVERAGE.md`) was split out separately, because all three files are listed in the adapter as living docs.
- **Edits beyond the plan, found on the rendered screen:** the legend took three lines because of the 176px offset;
  «Решение» ("Decision") wrapped onto two lines; the checks command broke in the middle of a token; the summary at first
  sounded machine-like ("6 stages · of them with a time 1").
- **The plan item "a summary instead of the Gantt" was done differently:** the Gantt itself remained, the summary was added above it,
  and the non-empty rows were filtered. This follows the decision from `creative-panel-ui.md`, but diverges from the
  plan's brief wording. The reviewer marked this as `partial` in the `plan` block and as a note; the plan
  was corrected after the review.

## What Went Well

- **The design was assembled by three models, not one.** Qwen 3.7 Max and DeepSeek V4 Pro gave independent options,
  and it was precisely the divergence between them ("a line now" against "the heading = the state") that made the choice
  deliberate. GLM 5.3 failed without a result — that is recorded, not kept quiet.
- **A diagnosis by code instead of a guess.** The cross was explained by a missing CSS rule, and the test for it
  asserts both halves: the rule in the styles and the element in the markup.
- **Mutations found the weak tests before the review, not after.** Two guards (`data-state` from the status word;
  the gate does not affect the state) passed with a green suite. The tests were written after the mutation, and both
  mutations now fail.
- **Rendering the panel components in a real Chrome** at 420px found layout defects that are invisible
  in the markup: the three-line legend and the wrapping time.

## Challenges

- **The `gate1` gate held the run for four rounds.** Autonomous rounds do not answer a gate, and recording
  "approved on the person's behalf" is not allowed — that is the whole point of the gate. Reading the status and stopping turned out to be
  the right behaviour, but the cost was an hour and a half of idling.
- **The mutation check at first "did not fail" for an unrelated reason.** The mutation with a wrong bracket broke
  the syntax, and `node --test` reported `tests 0 / fail 0` — the absence of a run looked like success. We
  hit this twice.
- **A regex in the test did not match because of a single `m`.** `/gmkey--failed/` against the class `mb-run__gkey--failed`:
  two asserts were green on unchecked text, and the third failed with the unclear "and a real failure is
  named". Unpicking it took longer than the rest of the test.
- **A variable `failed` in the test shadowed a variable of the same name below** — the test referred to a DOM
  element instead of the rendered markup.

## Lessons Learned

- **The `/…/g` flags in text checks are not "superfluous".** `/gmkey--failed/` does not match `mb-run__gkey--failed`:
  the `g` breaks exactly that, and `assert.match` fails for a reason you cannot see. The suite had
  green `assert.doesNotMatch` and a failing `assert.match` from one wrong character.
- **A mutation that breaks the syntax is not a mutation.** `node --test` on a broken file prints
  `tests 0 / fail 0` and does not fail. After every such "failure" check `node --check` and a non-zero
  `ℹ tests`.
- **A class that is in the markup but forgotten in `STYLES` is an invisible layout bug.** Checking
  the panel by rendering is not enough: the markup is right, but the rule is missing. Assert both halves.
- **The panel can be rendered without DSH.** The components are exposed through `instance.components`, and the CSS through
  `instance.styles.STYLES`: static HTML in headless Chrome at the real panel's width answers
  layout questions in a minute, without a live application.
- **The empty row's worth is greater than the filter's.** Stages without a measured time have nothing to draw: filtering the rows
  plus an honest summary ("N of M with a time") reads better than eight rows of "0 s".

## Process Improvements

- **Comments in tests are statements too.** Two comments were wrong (the Host writes
  `status: waiting` when a gate is open, and `data-state="done"` in the plan). The reviewer caught both; it would have been better
  to check the comment's text with the same code as the test itself.
- **The order "the look first, then saving the screenshot".** The first screenshot looked at three states, and only
  those revealed the layout defects; screenshots are better taken after each phase, not at the end.

## Technical Improvements / Follow-ups

- **TD — a live check of the panel in DSH.** Polling every 4 s, hover, pressing the cross and the loop "button →
  command → redraw" were checked only by proxy rendering. Reproduction: open the Memory Bank
  tab in a live DSH during a running run (`python3 scripts/mb-run.py status .`) and press the gate's button.
- **TD — lowering UI edits to `quick`/`bug`.** Agreed with the person together with the plan; recorded in
  `tasks.md` § Follow-up. The files: `skills/mb-van/SKILL.md` § Step 4.5 and `memory-bank/workflow.md` § Modes.

## Feature Ideas

- **A link to the task's artifacts** (reflection/archive) in a finished run's card. An observation from
  `docs/plugin-flow.md` flow C: the only artifact of the result is currently unreachable from the panel.
- **Hide the lessons behind a disclosure** in a finished run: three paragraphs is the longest text on the screen, and it
  does not answer "what's next".

## Next Steps

1. `/mb-archive` — pick up the two TDs and the two ideas above into `backlog.md` and make a local commit.
2. Separately — lowering UI edits to `quick`/`bug` (agreed).
3. Optionally — a live check in DSH (requires your "yes" to control the screen).