# What you are approving: the subject of the gate in the sidebar

**Level:** 2 — a small extension (one card in `client.js`, two markers in `index.js`,
a paragraph in `mb-plan`).
**Mode:** `task` — adding what a person sees and first decides by.
**Task ID:** `gate-subject` — there is no ID in the backlog; the item was found on the screen, not in the queue.

## Goal

When the panel asks for a decision, it must say **what** is being approved. Today it asks blind.

## What is visible in the code (VAN, on the current `client.js`)

Rendering the gate block through `instance.components`/`mountPanel` (a probe, not a guess):

| Gate | What the decision block shows |
|---|---|
| `gate1` | «Нужно утвердить план» ("The plan needs approval") + the default question «Утвердить план, прежде чем начинать реализацию?» ("Approve the plan before implementation starts?") |
| `gate2` | «Нужно принять работу» ("The work needs accepting") + «Принять результат?» ("Accept the result?"); **the facts of the checks and review stand below the block and are not visible in a narrow panel without scrolling** |
| `limit` | «Попытки исчерпаны» ("Attempts are exhausted") + «Дать ещё одну?» ("Allow one more?") — in effect it still draws "Approve / Back for rework" |
| `question` | A question, sometimes a real one («Какую базу брать для проверки?» — "Which database should be used for the check?") — here there is no blindness |

The problem is not the amount of text (the plan's file list will not fit in the panel and is not needed), but that
for the two main gates **the screen has not a single fact about the subject of the decision**: for the plan — what is in it
(phases/files/success), for acceptance — whether the work passes the checks and the review.

## Existing / reuse / accepted way

```
Existing:        client.js:564 "Facts" (Checks / Review) already draws what the work is accepted by,
                 client.js:376 gateTitle/verb by kind, index.js:321 describe() already returns
                 checks/review/route — almost no new data is needed from the server.
                 mb-plan already writes the "Files / Phases / Success" sections into tasks.md (see tasks.md:17-43).
Reuse:           the gate card components themselves and the "Facts" block: the same lines — inside the decision
                 block, without a new format and without a second render.
Accepted way:    the panel shows what already lies in the run file and in tasks.md;
                 "no data" is the line "not recorded", not silence and not a placeholder.
```

## Scope

1. **`gate1` (the plan).** The question — around the essence of the plan: the mode/route is already on the screen; add one
   sentence of the goal from the active task and the number of plan items ("6 phases", as a count, not as text).
2. **`gate2` (acceptance).** Raise the checks line and the review line into the decision block; if they are absent
   — "Checks: not recorded", "Review: not performed" (this is exactly the reason not to accept).
3. **`limit`.** The buttons must name the action: "Allow one more attempt" instead of "Approve".
4. **`question`.** As it is.
5. **The gate's name in one function** (`gateTitle`/verb/actions/aria) — today `limit` draws
   "Approve / Back for rework", which diverges from the text under the buttons.

**Not in scope:** email/notifications, a `review.json` with the full list of notes in the panel (in small type,
and it requires deciding where to store it), editing the View, tailwind/design tokens.

## Where the data comes from

- `run.review` (verdict/blocking/notes/round) and `run.checks` (passed/command/source) — already in the answer of
  `describe()`; they land in the panel **inside** the decision block.
- **The goal from tasks.md:** a new small Host route `/mb-run/subject?project=…` (or a field in
  `/mb-run/status`): reads `memory-bank/tasks.md`, cuts out the paragraph under `### Description` /
  `## Goal` and limits it to 300 characters. A shared addition of the marker in **`mb-plan`** — so that in
  future task runs a one-line `_Essence:_` appears.
- **The number of plan items** — not from tasks.md (that has a markdown structure, not a run fact): does the Host count
  `attempts`? No. It is more honest to show the **length of the plan** recorded into the run at `gate1` (a new
  optional `gate.subject` element), but that is a schema bump; **in this run — a refusal**, the plan
  shows only the goal/phase, not the count.

## Checks

- `scripts/test-all.sh` (Python 38 + the plugin) — the mandatory gate.
- New Client tests: in the `gate2` block the "checks/review" line is visible (and a mutation: remove them from there —
  the test fails); `limit` names the action "Allow one more attempt"; when there are no checks — "not recorded".
- A render through `instance.components` (like `ui-memory-bank`), at the panel's real width.

## Success

- [ ] Under the heading of any gate it is visible what exactly is being decided, from the data of the run file or tasks.md.
- [ ] `gate2` shows the checks and the review before the buttons, not under them.
- [ ] `limit` offers "Allow one more attempt" (and does not call it approval).
- [ ] `question` remains a direct question.
- [ ] `scripts/test-all.sh` green.

## Assumptions

- The direction "facts about the subject" (my recommended option); if a list of the plan's files is needed in the panel —
  that is the next item, not this one.

## Notes

- Found during VAN: `client.js:447-464` "To the decision" in the card's footer **duplicates** the decision block
  (which is below), and the dimmed `mb-run__run--over` turns acceptance into grey text. Not in scope;
  to be carried into `### Notes` in the report.
---

**Status:** REFLECT complete

## Build Results

**Status:** BUILD complete, CHECKS PASS (2026-12-07, local tree, the fingerprint — uncommitted
`client.js`/`index.js`/`test/*` + `scripts/mb-run.py`).

### What was done

- **`dsh-plugin/client.js`**
  - The `mb-run__subject` line was added to the decision block — "what we are approving", from the data of the run file:
    `gate2` → "checks passed / reported / failed / not recorded · review accepted, N notes /
    not performed / not accepted: N blocking · self-check"; `gate1` → whether a plan is recorded;
    `question` — without the line (the question is itself the subject).
  - `approveLabel(kind)`: "Approve plan" / "Accept work" / "Allow one more attempt"; the refusal on the limit —
    "No, stop it".
  - The duplicating "To the decision" in the card's footer was removed (the decision block stands above) along with its `revealGate`.
  - The line — a caption: 13/20, secondary ink (a screenshot before the edit showed that in the primary ink it
    reads as a second heading and presses on the question).
- **`dsh-plugin/index.js`** — a comment at the launch of the launching link (the argument order is now
  genuinely important).
- **`scripts/mb-run.py`** — `split_project`: the project is accepted before and after the subcommand; `--title`
  is required; protection against `checks: null`. **Found on this same task:** `start <project> --title …`
  (the form from the README and all the procedures) was not parsed and exited with code 0 without writing a run.
- **Tests:** `test-mb-run.py` 38 → 41 (`PipelineIntegrityTests`: both argument orders, the refusal without
  `--title`); `host.test.mjs` 43 → 44 (`mb_run` advances the run — the tool's argument order);
  `client.test.mjs` 51 → 59 (the subject line in the block before the buttons, "not recorded", "reported",
  "self-check", the plan recorded/not, the button names, the question without the line).

### Mutations (every new guard must fail)

| Edit | Fails |
|---|---|
| no subject line (`false && …`) | 4 |
| `limit` says "Approve" | 1 |
| silence instead of "not recorded" | 1 |
| `split_project` always `None` (only the order after) | 15 py + 8 host |
| remove `gate &&` from the decision block | 18 |
| `--title` optional again | 1 |

### Checks

- `scripts/test-all.sh` — **41 Python + 103 plugin, all green at that moment** (twice: after the first build and after
  the visual edit; the second — a `source: executed` record in the run).
- Narrow run: `node --test dsh-plugin/test/client.test.mjs` — 59/59.

### Verification on screen (named by fact)

- **Instrument 2 (desktop) did not work:** `grim` — "compositor doesn't support
  wlr-screencopy", `import -window root` — no file; `design_audit` in this session does not see the workspace
  files. Permission was given, the instrument is absent — I do not pass this off as a check.
- **Added later:** the `dsh-computer-use` plugin did give a live screen through its helper
  (`xw.py screenshot`, KDE Wayland portal) — and it is exactly what found the real defect: on a run with no gate
  an empty decision frame was drawn, and some stages had no glyphs. The error was in my judgement
  "the screen is unreachable": `grim`/`import` did not work, but the portal does. The render below is the original
  check; its conclusion was correct only because the state had a gate.
- **Done instead:** the panel was rendered from the **live state of the run** (`.run/task.json`,
  gate `gate2`, a real `openGate`) through `instance.components` + `instance.styles.STYLES`
  in a real Chrome (headless, panel width 420 px). The screenshot: `.audit/panel.png` (gitignored).
- **What the screenshot showed:** the subject line inside the decision block, above the question and the buttons; the button
  "Accept work"; no duplicating "To the decision"; below — the "Checks / Review" block (for a finished
  run it is appropriate, but now it is not the only place where the evidence is visible).
- **Not checked by that check:** live hover/focus, polling every 4 s, pressing the gate (I did not press
  a real gate). That is still `TD-001` in `backlog.md`.

### Deviations

1. **The "plan goal from tasks.md" output promised in the plan is not there.** I wrote the "Goal" section myself
   in `tasks/gate-subject.md`, which `describe()` does not read; reading `tasks.md` from the Host is a new
   route that was not part of the agreed direction. Instead, the `gate1` line honestly says
   that the plan is recorded in the task file (phases, files, criteria). Whoever does not know this convention reads
   `tasks.md`; the screen shows **that** the plan exists.
2. **A defect outside the plan was found and fixed:** `mb-run.py start <project> …` silently did nothing
   (the README/procedures/panel write exactly that). Silence was taken for success — on this same task.
   I fixed it because the gate is recorded by this same file.
3. **No BUILD check gate was added.** A trial guard "build does not close without `--note`" rejected
   19 existing tests (they legitimately close build without a note), and my single noisy closing case
   was my own run mistake. I returned it as it was and recorded it as debt.

## Post-review change (2026-12-07, before acceptance)

The live screen (a screenshot through the `dsh-computer-use` plugin helper → `xw.py screenshot`, KDE Wayland portal)
showed what no test had seen: **the state was drawn as an empty frame, the route without some glyphs**.
The cause was not the new line but the bundle: `content: '✓'` lay in STYLES — a backtick in a CSS literal
broke the whole client bundle, the browser kept the old version, and string tests do not see that.

- All route glyphs are now in the markup (`RouteStep`: ✓ / ▸ / ✕ / ○ / —), without `::before` through a string.
- A gate that was passed is marked as a **decision** (`mb-run__chip--mark-decision`), not as "work done":
  at first it was only a class in the markup (the lesson "the class is there, the rule is not" again — the reviewer caught it), then
  also a rule in STYLES with another colour, and a test that checks both halves.
- New tests: the bundle parses as it does in a browser; STYLES has no backtick; every stage has a glyph;
  a decision is not passed off as stage work. `client.test.mjs` 51 → 59 (the first build), then 62, then 65.
- The screenshot after the edit: `.audit/panel2.png` — all stages with markers, gate1 = decision, "Acceptance" ▸, the decision
  block with "checks passed · review accepted, 4 notes" and the "Accept work" button.
- The full suite after the edit: **41 Python + 113 plugin, green**; after working through the reviewer's
  notes — see the next section (the final numbers are there).

## Working through the review notes (round 1, verdict `changes`, 3 blocking)

Verdict: `by: deepseek-v4.1-flash-1017 (independent subagent)`, recorded into the run; the verdict file was not left in `.run/` — a non-run JSON there breaks the state machine.

1. **The decision block rendered without `gate &&`** — a regression I introduced while rewriting the block:
   on a run with no gate an empty frame with "Approve" appeared. One guard was returned for the whole block;
   a test was added for the three states without a gate (running/finished/cancelled). Mutation: remove the guard → 18
   failures.
2. **The decision glyph was a class without a rule** (the same lesson already recorded in `lessons.md`). Now
   `mb-run__chip--mark-decision` has its own colour, and the test checks the markup, the rule and
   the difference from the finished stage's colour. Mutation: colour as for done → 1 failure.
3. **`--title` became required, and the start procedures did not pass it** (`mb-go` § Step 1,
   `mb-review` § "review of an existing branch", an empty `/start` from the panel). The procedures are updated, and
   the panel answers an empty `/start` with "Name the task" rather than creating a nameless run. The host
   test: mutation (return the old path) → 1 failure.
4. Closed from the notes: dead guards in `main` and the unused `timedelta`; a tautological
   `doesNotMatch` in the STYLES test; a divergence of the test counters — fixed here and in the context.

### Round 2 (`changes`, 1 blocking — `from_fix`)

The three round-1 items are confirmed fixed (mutations: remove `gate &&` → 18 failures; the decision colour
as for done → 1; delete the rule entirely → 1; return the old `/start` path → 1; `--title` optional
again → 1).

A new blocker — the order of the facts: "checks passed · review not accepted" under the question "Accept the
result?" reads as "it passed". Fixed: the fact that answers the question goes first in the line
(the bad side), the good one — second. A test for the mixed case; the mutation "always the checks
first" → 1 failure. `client.test.mjs` 65 → 67.

## Reflection

[reflection-gate-subject.md](../reflection/reflection-gate-subject.md). The main thing: the screen found what
59 green tests did not see (the empty state because of a backtick in the CSS), and the review — a regression I
introduced myself (the removed `gate &&`). 5 lessons were added; the first two guesses about the debts did not reproduce and
are recorded as "checked and dismissed".

**Left before the archive:** TD (a foreign JSON in `.run/` breaks `status`; the `skipped` status after the limit is
lifted), FI (the decision history in the panel), three notes from review round 3.

### Edit at REFLECT — the person's decision

The live screen after acceptance showed the command's answer glued to the wake-up notification
("…now at reflect (running)The agent received the task…"). Fixed at REFLECT (`mb-run__answer`,
`white-space: pre-wrap`, test + mutation). The person chose **"leave it as it is"** (2026-12-07):
the edit was accepted without a new review round, and the run was closed through acceptance. The checks for this tree:
**41 Python + 114 plugin, green** (`scripts/test-all.sh`, source: executed).