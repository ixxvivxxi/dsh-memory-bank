# CREATIVE — the look of the Memory Bank panel

The task `ui-memory-bank`. The question: what to show in a narrow (~420px) panel so that at a single glance it is
clear "what is happening right now", and so that closing a run does not fight the heading.

## What the screenshot showed (a fact, not an opinion)

- The cross — **on the second line on the left, under the heading**, as a separate element. In the CSS `.mb-run__head-row`
  is absent entirely, so `justify-content: space-between` does not work and the button stands in a
  `flex-direction: column`.
- The status — **a "done" pill** in a row of equally grey pills (`task`, `уровень 2` — "level 2"). A finished run
  is visually indistinguishable from a running one: a live route of 8 ✓ chips, a timeline, the facts.
- The timeline: **8 rows, 5 of them "0 s" with a tick** at 0.6 % of the width. The only real bar —
  "Refinement 38 s". "3 min in total" on the axis against 38 s in the only bar.
- The second half of the panel — three paragraphs of lessons that do not answer "now" at all.

## Three options

The proposals were given independently by three design models (Qwen 3.7 Max, DeepSeek V4 Pro, GLM 5.3 — the third
failed, there are two options, their ideas below).

### A. "The now line" (heartbeat / Now card)

One block right under the heading, always. In it: the state verb, the current stage's name, the time in it
(`иду на «Реализации» · 2 мин` — "I am on 'Implementation' · 2 min" / `нужно ваше решение · Приёмка · ждёт 3 мин` — "your decision is needed · Acceptance · waiting 3 min" / `завершено за 3 мин` — "finished in 3 min"),
for a gate — the question and the buttons. Motion (a dot/bar) — only for the "running" and "waiting" states.

**Pros.** It answers exactly the question asked, on the first screen.
**Cons.** It adds a third status element to the pill and the chips — a risk of "three sources of truth";
the percentage — a new colour (amber) in the theme, which DSH does not have in its set; motion is questionable for a gate
(a gate is not a process, it is static, and blinking reads as "something is crashing").

### B. "The heading = the state" (header carries the state)

The status moves out of the pill into **a line under the heading**: `<marker> <state> · <where> · <how long>`.
With `waiting`/`blocked` the line gets an accent frame on the left and the buttons right in it. With `finished`
it is green, the whole run block fades (a neutral card), and "what's next" becomes the first thing.
One source of status, no new colour and no animation.

**Pros.** Clean, cheap, and it rests on what already exists (`.mb-run__meta`).
**Cons.** "Running" and "finished" differ by colour and word, not by shape — weaker in peripheral vision.

### C. "Phase and state separately" (current stage as the anchor)

A two-level header: a <mark>state</mark> line + separately a line for the **current phase** with progress
("Stage 5 of 8 · Checks"), while the route collapses into a compact strip of nodes (dots/icons, not
names). The timeline becomes a "spine" of nodes, and a full Gantt remains only when there are
≥ 3 real stages.

**Pros.** The route and the timeline stop duplicating each other.
**Cons.** Collapsing the stage names into dots requires new icons and tooltips — a big edit
in a narrow panel; "Phase 5 of 8" is a second line competing with the state; below 420px the dots lose
their meaning.

## Decision

Take **B as the basis, with one idea from A and one from C**:

1. From B — the status moves into the header as one line, `waiting` gets an accent frame and the buttons, `finished`
   fades the run card. One source of status: the `mb-run__pill` pill for the status is no longer needed.
2. From A — **the time** is added to the state line: "on the stage for 2 min" exists already, but is output
   as a pill; it becomes part of the same phrase.
3. From C — **the route and the timeline no longer repeat each other** on one screen: the route keeps
   the names (all the value is in them), while the timeline **collapses into a summary** ("6 stages · 3 s", a "legend
   bar") when almost everything is zero, and remains a full Gantt when there are ≥ 2 stages with real
   time. The empty ticks at 0.6 % are removed: a stage with no measured time is drawn as a dash, not
   as a ghost bar.

Why not A in full: a new colour and animation in a theme that has none, plus it is a third place with the status.
Why not C in full: dots instead of stage names at 420px — a loss of meaning for the sake of form.

## What this choice does NOT solve

- A gate still has to be answered in the chat if pressing the button does not wake the agent — that is the flow, not the look.
- The timeline remains useless for very short runs (then just the summary).