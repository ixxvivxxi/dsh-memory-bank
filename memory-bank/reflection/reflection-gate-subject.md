# Reflection: What you are approving — the subject of the gate in the sidebar

**Task ID:** gate-subject
**Date:** 2026-12-07
**Complexity:** Level 2 (mode `task`, level 2)

## Summary

The Memory Bank panel asked for a decision blind: the gate's heading named the action («Нужно принять
работу» — "The work needs accepting") but not the subject. Now, in the decision block above the question, stands the "what we are approving" line, assembled
only from the run file: at acceptance — the checks and the review verdict, at the plan gate — the fact that the plan was recorded;
on a divergence the fact that answers the question goes first («ревью не принято: 3 блокирующих ·
проверки пройдены» — "review not accepted: 3 blocking · checks passed"). The buttons are named by the action («Утвердить план» ("Approve plan") / «Принять работу» ("Accept work") / «Дать ещё
попытку» ("Allow one more attempt")), and the duplicating «К решению» ("To the decision") was removed.

Found and fixed along the way: `mb-run.py start <project> --title …` — the form from the README and all the
procedures — silently exited with code 0 without writing a run; a backtick in a CSS literal broke the whole
client bundle (the live screen showed the empty state); some stages of the route were drawn without a glyph.

## Plan vs. reality

| Plan | How it turned out |
|---|---|
| The plan's goal from `tasks.md` in the panel | **Not done.** Reading `tasks.md` from the Host is a new route that was not in the agreed direction. The line honestly says "the plan is recorded in the task file" |
| The checks and the review in the decision block | Done; on a divergence the bad fact goes first |
| `limit` → "Allow one more attempt" | Done |
| — | Beyond the plan: parsing `mb-run.py`'s arguments, a required `--title`, the route glyphs in the markup, a hermetic bundle |
| — | Added at REFLECT (by the person's decision): the command's answer in the panel no longer glues to the agent wake-up notification into one line — `mb-run__answer` + `white-space: pre-wrap`. Review round 3 saw the previous version of the tree: without a review, the "leave it as it is" decision was taken by the person explicitly (2026-12-07). |

## What went well

- **Do not invent the content.** Instead of "the plan's goal", which the panel cannot know, the line says
  what the run file really contains, and names the absence directly ("not recorded").
- **A mutation as part of every guard.** Five mutations per review round: remove `gate &&` → 18 failures;
  the decision colour as for done → 1; return the old `/start` → 1; "always the checks first" → 2;
  an optional `--title` → 1.
- **The review caught what the tests missed three times:** the lost `gate &&` (a regression from my own
  edit), a class without a rule, and the documented start without `--title`.

## What was harder than expected

- **Editing multi-line blocks through `str.replace`.** Half a dozen times the replacement did not fire
  (the pattern went stale after the very first edit), once it did — and cut out a line. Almost this entire
  section of the work went on balancing brackets instead of logic.
- **`argparse` and the "project before the subcommand" order.** The first attempt (`nargs='?'` + a custom parse) silently
  broke everything: the documented project went into the subcommand's position. It took a lexical count of
  the bracket balance to understand that the brackets were not the problem.
- **The sensitivity of string checks.** The string test "there is no backtick in STYLES" is tautological
  by construction: the capture stops at the first backtick. Only `new Function(source)` catches it.

## Lessons learned

See `memory-bank/lessons.md` (5 added, the most important — about "the screen said unreachable" and about
`argparse`).

## Process improvements

- **The on-screen check must be declared by fact, not by instrument.** I declared the screen
  unreachable after two failed captures, although the plugin has its own helper with a portal capture.
  The rule: before concluding "the screen is unreachable" — check that you tried the whole set of available means,
  and name them in the report.
- **A regression introduced by one's own edit is a separate class of defect.** The lost `gate &&` appeared
  while rewriting the block for the new line. An edit to existing markup must preserve its
  outer conditions (`gate &&`) and get a test for the state **without** the new condition.

## Technical improvements / debt

Only observations, each with a command. My first two guesses about debt **did not reproduce** —
they are recorded below as checked-and-dismissed, not as debt.

- **TD — a file in `.run/` without a `version` field breaks the status of the whole run.** The observation and the
  reproduction: `echo '{"not":"a run"}' > memory-bank/.run/probe-bad.json &&
  python3 scripts/mb-run.py status .` → `refused: …probe-bad.json: run format version None`.
  Any foreign JSON in `.run/` (a reviewer's verdict, a draft) makes the panel and `status`
  inoperable. The workaround today is the convention of writing the verdict outside `.run/`.
- **TD — the "Implementation" status is struck through (skipped) after the attempt limit is lifted.** Observation on a live
  run after acceptance: `python3 scripts/mb-run.py status .` and the attempts show
  `build | skipped | attempt budget raised by user`; the panel draws that status struck through
  (`RouteStep`: `attempt.status === 'skipped'`). `mb-run.py answer --choice continue` itself does this,
  and the panel reads it literally. A decision is needed on what "the stage was skipped because of the budget" means in the route.
- **TD-001 (existing)** — the panel in a live DSH was checked with screenshots and clicks over the tabs;
  hover, focus, polling every 4 s and pressing a real gate with the button — were not.
- **A review note (product, not debt):** a "reported" check (`source: reported`) counts as
  green when sorting the facts — a run on a claim about a check is presented as acceptable.
  The person decides.
- **Checked and dismissed (not debt):** "`checks: null` breaks `mb-run.py check`" — does not reproduce:
  `echo '{"checks":null}'` into a run at the checks stage, then `mb-run.py check --command true` → exit 0,
  PASS. My second guess about the same place was not confirmed either. This is exactly what debt recorded
  from reasoning rather than from a run looks like.

## Feature ideas

- Show at the plan gate the **hash/length** of the plan from `tasks.md` (a phase counter), if a memory-reading route
  appears — then "the plan is recorded" will become "the plan: 4 phases".
- The decision history in the panel (`who/when/choice`) — from flow B of `docs/plugin-flow.md`, item 3.

## Next steps

`/mb-archive`: close the item (there is no ID — the task came from the screen), carry the TD/FI into `backlog.md`, a local commit
(`changes` do not touch `memory-bank/.run` and `verdict`s).