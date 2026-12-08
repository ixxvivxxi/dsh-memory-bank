# Reflection: the panel did not scroll

**Task:** `bug` · **Date:** 2026-12-04 · **Complexity:** Level 1 · **Mode:** `bug`

## What was done

The bottom of the Memory Bank panel was cut off: with a finished run the backlog list and the «В работу» ("Take into work") button were
unreachable. There were two causes, and both were in the CSS.

1. The sidebar host gives the tab a fixed height with `overflow: hidden`. The panel's root was
   `height: 100%` **without** `overflow`, so whatever did not fit was clipped by the container.
2. `.mb-run__next` and `.mb-run__backlog` both asked for `flex: 1 1 auto`, competed for
   the remaining space, and the list shrank to ~8px.

Now the panel is the only scroll container (`overflow-y: auto`), and the regions take their natural
height (`flex: none`).

## What went well

- I built a stand from the panel's **real** CSS inside a copy of `.tabBody` and measured it in headless Chrome:
  before the edit `maxScroll: 0`, after it — `2096`, the button inside the visible area.
- An intermediate option (a limited list with `max-height: 40vh` and its own scroll) I rejected by
  measurement: a second scroll intercepts the wheel and leaves an empty strip.

## What could have been better

- **I repeated a lesson already recorded.** A comment with backticks inside a CSS template string produced
  a `SyntaxError` and took down the whole bundle. The rule was in `lessons.md` — I did not re-read it before
  the CSS edit. Now `node --check` is in the rule.
- The first version of the tests read `STYLES` from the source: deleting `el.textContent = STYLES` left
  the suite green. The reviewer caught it; I extracted `attachStyles()` and check the attachment for real.

## Outcome

One CSS edit plus three tests, each verified by deleting the rule. There is no clipping of the content, and a second
scroll did not appear.