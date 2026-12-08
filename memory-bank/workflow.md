# Memory Bank — project adapter

This file is the **only place where the project's specifics live** in the Memory Bank flow. The canonical
stage procedures live in `.agents/skills/mb-*/SKILL.md` (the shared `memory-bank` plugin) and deliberately
contain no memory filenames, test commands, ports or policies — they take them from here.

**On a conflict, this document and `AGENTS.md` win over the skill procedure.** The example paths and commands inside
the skills are illustrations, not requirements.

The existing `memory-bank/` is the only task state. Do not reset the history, the backlog or unfinished changes.

---

## Invocation and transitions

Write `/mb-van task description` in the chat, then the stage you need. If the GUI intercepts the slash command, use
`mb-van task description`, `mb-plan`, and so on. These are requests to the agent, not a promise that the interface
registers commands. The old names without `mb-` (`/van`, `/plan`, `/build`) are **not** Memory Bank aliases.

| Command | Procedure | Result / next stage |
|---------|-----------|---------------------|
| `mb-van <description / ID / path>` | [VAN](../.agents/skills/mb-van/SKILL.md) | Rename the chat (step 0.0), research the code, clarify blockers, record the task and complexity 1–4. |
| `mb-van` with no argument | [VAN](../.agents/skills/mb-van/SKILL.md) | Only show the backlog, do not start a task. |
| `mb-plan` | [PLAN](../.agents/skills/mb-plan/SKILL.md) | Plan, files, checks, criteria, risks. Unresolved project questions → CREATIVE, otherwise BUILD. |
| `mb-creative` | [CREATIVE](../.agents/skills/mb-creative/SKILL.md) | Options, a choice, a documented decision; then BUILD. |
| `mb-build` | [BUILD](../.agents/skills/mb-build/SKILL.md) | Implementation and real checks with gates between phases; then REVIEW. |
| `mb-review` | [REVIEW](../.agents/skills/mb-review/SKILL.md) | An independent reviewer reads the diff and returns a verdict per `schemas/review.schema.json`; blockers send it back to BUILD. |
| `mb-go <description / ID>` | [GO](../.agents/skills/mb-go/SKILL.md) | One entry point: picks the mode itself and drives the route autonomously up to the first real decision (gate). |
| `mb-reflect` | [REFLECT](../.agents/skills/mb-reflect/SKILL.md) | Retrospective on the finished implementation; then ARCHIVE. |
| `mb-archive` | [ARCHIVE](../.agents/skills/mb-archive/SKILL.md) | Archive, closing the source item, harvesting TD/FI, resetting the finished task, **a mandatory local commit**, no push. |
| `mb-focus` | [FOCUS](../.agents/skills/mb-focus/SKILL.md) | Read-only: the current focus, or a recommendation for the next step. |
| `mb-remaining` | [REMAINING](../.agents/skills/mb-remaining/SKILL.md) | Read-only: a full inventory of everything open. |
| `mb-feature` | [FEATURE](../.agents/skills/mb-feature/SKILL.md) | An explicitly requested UI cycle: assessment → implementation → checks → browser → documentation. |
| `mb-autopilot <scope>` | [AUTOPILOT](../.agents/skills/mb-autopilot/SKILL.md) | An explicitly requested autonomous run of a queue. |

By default perform **only the requested stage** and finish with a recommendation of the next command. The full
cycle is only on an explicit request, including `mb-feature`/`mb-autopilot`. Stage names and statuses
(`VAN complete`, `PLAN complete`, `BUILD complete`, …) are not renamed. Do not record a new task
over an unfinished one without agreement.

**Routing by mode** (the mode is chosen in VAN and described in § Modes below):

| Mode | Route |
|-------|-------|
| `quick` | BUILD → CHECKS → REVIEW → done; no plan and no gates |
| `bug` | VAN → PLAN → BUILD → CHECKS → REVIEW → REFLECT; no gates |
| `task` | VAN → PLAN → **GATE1** → BUILD → CHECKS → REVIEW → **GATE2** → REFLECT → ARCHIVE |
| `epic` | VAN → PLAN → CREATIVE → **GATE1** → BUILD → CHECKS → REVIEW → **GATE2** → REFLECT → ARCHIVE |
| `refactor` | VAN → PLAN → BUILD → CHECKS → REVIEW → **GATE2** → REFLECT; tests green before and after |
| `review` | only a READ-ONLY review of an existing branch |

The run state lives in `memory-bank/.run/<id>.json` and is managed by `scripts/mb-run.py` from the memory-bank
plugin (`start` / `status` / `enter` / `done` / `gate` / `answer` / `review` / `lesson` / `finish`).
Procedures do not recompute the route from prose — they ask `status`.

---

## Memory files

<!-- Which state files THIS project uses. The skills read this list, not a hardcoded one. -->

| File | Role | Budget |
|------|------|--------|
| `memory-bank/tasks.md` | Active task: goal, the single current stage/next, checklist, latest gates, links to details | ≤150 short lines / 15 KiB |
| `memory-bank/context.md` | Only current constraints, blockers, decisions for the next action and links. Not an execution log | ≤60 short lines / 8 KiB |
| `memory-bank/backlog.md` | Open/closed TD/FI and module queues; ID uniqueness across the whole file | — |
| `memory-bank/lessons.md` | Durable project rules learned on past tasks. Written by REFLECT, **read by VAN in full** | ≤40 items; beyond that — merge and shorten |
| `memory-bank/.run/<id>.json` | Run state per `schemas/run.schema.json`. Written only by `mb-run.py` | — |

Additional files of this project (list the ones that actually exist):
<!-- for example: progress.md, projectbrief.md, rules.md -->

`creative/`, `reflection/`, `archive/` — decisions, retrospectives and finished history.

After a change-making stage update the task and the context. The tool's operational todo does not replace file-based
memory. Do not treat old check results as fresh. Historical records may contain old
command and path names — that is history, not current routing.

### Reading order

1. On start read only the task and the context (+ the project's standing rules, if there are any). Then
   the procedure of the requested stage and only the plan/creative sections related to the active task.
   **Do not read every creative/reflection/archive by glob.**
2. Look the backlog up by ID/topic with `grep` and read the range you found, not the whole file for one item.
3. When a file grows, move the details into the task document and leave a link. Size in bytes matters more than the number of
   lines when there are long tables.
4. **One fact — one owner:** scope/checklist in the task; runtime constraints in the context; details in the
   plan/creative; finished history in archive. Do not copy large descriptions and logs between files.
5. When the stage changes, **replace** the current status/next rather than appending alternative routing.
   Keep 5–10 entries in Recently Completed with only ID/date/link; keep old detailed entries
   separately with a link to the history.
6. Rebuilding the Memory Bank is not REFLECT/ARCHIVE, does not close the active task, does not authorise
   commit/push and does not by itself run the application's checks.

---

## Modes

<!-- How strict a run can be in THIS project. The procedure defines the general routes;
     here are your limits. One value per line, a number or yes/no. -->

| Parameter | Value | Meaning |
|----------|----------|-------|
| `quick_max_lines` | `120` | An edit in `quick` mode without review if the diff is smaller than this number of lines. More — a normal `task` |
| `review_rounds` | `2` | How many review rounds before the person's decision: a third round of the same notes means the plan is wrong |
| `full_suite_before_accept` | `yes` | The full test suite is run once before acceptance (the CHECKS gate) |
| `quick_needs_acceptance_gate` | `no` | Whether a `quick` task needs the person's confirmation after review |
| `mode_by_change` | `yes` | The mode is chosen by what the task changes (see `mb-van` § Step 4.5), and the level is only agreed with it. `no` — keep the old rule "the level sets the mode" |
| `autonomous` | `yes` | Runs go with `--autonomous`: **no GATE1/GATE2 as stops**. Questions are not forbidden — they are gathered at the start. During implementation everything is done with your own means; anything found along the way — a separate backlog item. **Always** ask about controlling the screen |
| `locale` | `system` | The language of the agent's reasoning and of the panel UI: `system` (system locale), `ru`, `en`. Empty = `system` |
| `models.analyzer` | *(empty)* | The model for the `van` stage (task analysis): empty = the harness model |
| `models.planner` | *(empty)* | The model for the `plan` stage (plan): empty = the harness model |
| `models.reviewer` | *(empty)* | The model for the `review` stage (review, delegated to a subagent): empty = the harness model |

## Review
| `mode_by_change` | `yes` | The mode is chosen by what the task changes (see `mb-van` § Step 4.5), and the level is only agreed with it. `no` — keep the old rule "the level sets the mode" |
| `autonomous` | `yes` | Runs go with `--autonomous`: **no GATE1/GATE2 as stops**. Questions are not forbidden — they are gathered at the start: if a task allows two readings or a decision belongs to the person, ask **before** implementation, in one list, while they are around. Gates, if they do happen, are closed with `answer --by agent` with a reason. During implementation everything is done with your own means, and anything found along the way — a separate backlog item. Asking in the middle of implementation — only when you cannot move without an answer (ambiguity, an irreversible action, data that is not ours). **Always** ask about controlling the screen (see § Checks) — the screen is occupied by the person |

## Review

- The usual reviewer: a separate subagent, **not the one who wrote the code**. One's own review in place of an independent
  one is acceptable only for an edit that a mutation proves (remove the guard — the test fails), and this is
  written into the review record.
- The reviewer receives the `git diff` and the run file, works in a separate context and **writes the verdict to
  `/tmp/`, not to `memory-bank/.run/`**: that directory is live, and a foreign JSON in it used to break the status.

**Blocking without exception** (verified by two review rounds on `panel-sync`):

- **A claim about behaviour that nobody observed.** "Done", if that is visible only in the code.
- **A test that cannot fail.** A test of an extracted helper instead of the effect itself, a test with
  `assert.ok(true)`, a test that is green when the edit is reverted. A mutation or an external probe is mandatory.
- **An error path that silently swallows the refusal** (a swallowed exception, a stuck state).
- **A divergence between the source and the display**: the panel shows a different run from the one the
  check looks at; an artifact looked up by a name that does not match the data.
- Editing the data of a finished run or of someone else's task; writing to `.run/` bypassing `mb-run.py`.

**Not blocking (in `notes`):**

- Style, import order, wording; a duplicate expression in two places if it is agreed
  (a divergence is already a blocker).
- Cost without measurements; the absence of an on-screen check if it is recorded as skipped with a reason.
- Behaviour that already existed outside the diff — it is filed as a backlog item rather than blocking this task.

## Environment

<!-- How the application is started, which ports, what may already be running. -->

- Start: the tests — `scripts/test-all.sh`; the repository has no live application
- The plugin works inside DSH: Host edits require a restart, Client edits — a page reload
- Node ≥ 22 (the plugin tests use `node --test`), Python ≥ 3.10 (`mb-run.py`)
- Symlinks: `scripts/install.sh .` connects the skills to the repository itself

## Checks

| Area | Command | Gate |
|---------|---------|------|
| Everything | `scripts/test-all.sh` | mandatory: the state machine + the plugin |
| The state machine | `python3 scripts/test-mb-run.py` | after editing `scripts/mb-run.py` |
| The plugin (Host + Client) | `cd dsh-plugin && node --test test/*.test.mjs` | after editing `dsh-plugin/` |
| The schemas | `python3 -c "import json;json.load(open('schemas/run.schema.json'))"` | when editing schemas |
| The skills | `scripts/install.sh --check <project>` | divergent symlinks or 600 permissions |
| Project backlogs | `python3 scripts/check-backlog.py <project>` | when editing the backlog rules |

**Before a push:** `git grep -nE "91\.201|id_ed25519|ghp_" $(git rev-list --all)` — the repository is
published to `ixxvivxxi/memory-bank`, and infrastructure data must not be in the history.

**A check "through the entry point":** the plugin is checked in a live DSH (the Memory Bank tab), not only with
render tests — `dsh-plugin/test/COVERAGE.md` lists what is not covered by tests.

**Verification on screen (`computer_*`).** The `dsh-computer-use` plugin is installed in the harness
(`~/projects/dsh-computer-use`). The whole instrument triage is defined by BUILD § Step 5.0 — here only the fact
of this project: the Memory Bank tab **has no URL** (it lives inside DSH), so a browser driver cannot reach it
under any circumstances. One consequence, and it is about the **availability of the instrument, not
about permission**: on this panel the question "Playwright or the computer" is not decided, because Playwright is not
an option. That grants no permission — still ask (below).

Live data: the tab has none — it reads `memory-bank/.run/*.json` of this conversation's project, that is,
exactly the runs that already exist. A local copy and a shared stand are not applicable here; real data is
checked in the projects where the panel is connected.

**Check the screen through the DOM, not through a frame.** The panel is a web page inside Chromium, and that
Chromium's debug port can be opened. Then the question "is line X on the screen" stops being
a guess from a cropped screenshot:

```bash
google-chrome --remote-debugging-port=9222 --user-data-dir="$HOME/.chrome-mcp" \
  --no-first-run --no-default-browser-check http://127.0.0.1:3080
```

- `curl 127.0.0.1:9222/json` — the pages and their `webSocketDebuggerUrl`;
- over the WebSocket: `Runtime.evaluate` with `returnByValue` reads the page's `document`, its `fetch` and
  the console;
- **press on an element, not on a coordinate**: find the button by its text, check
  `getBoundingClientRect()` (visible, size > 0), then `element.click()`. That is the user's
  behaviour: "the button was found, was on the screen, was pressed, the state changed".

The verification rule:

| What we check | Instrument |
|---|---|
| Whether the line, the texts, the state, the answer to an action exist | **the DOM through CDP** |
| Colour, line wrapping, spacing, layout in a narrow panel | a screenshot (`xw.py screenshot`) |
| A click on an element in the panel | CDP (`element.click()` by text) |
| A native window, a dialog, another application | a screenshot and input through `dsh-computer-use` |

- **The frame — for the look, the DOM — for the fact.** Three times in a row a conclusion from a cropped screenshot ("there is no block",
  "the panel is not rendered", "there is no button") was disproved by a single `querySelector`. Ask the DOM first,
  then look with your eyes.
- Coordinates (if they are still needed) — `screen_xy = region_xy + image_xy * scale_xy`; a click on a cropped
  frame without recalculating the offset is a source of misses.
- The `~/.chrome-mcp` profile is clean: it has no sessions of the person. It does not remember the conversation or the tab; the person
  opens them; do not switch its window to other tabs and do not enter passwords.
- Connecting to an already open browser is not a check: **permission to control the screen is still
  asked** before the first action in a conversation.

The rules are in [mb-build](../.agents/skills/mb-build/SKILL.md) § Step 5 "Desktop control"; here only the
local specifics:

- **Ask before the first action in every conversation.** "The standard instrument" here means "the one
  with which this screen can be viewed at all", not "allowed without asking". Nothing in this adapter
  lifts the question.
- Coordinates — `screen_xy = region_xy + image_xy * scale_xy`. The panel is narrow, and it is better to capture it by region,
  so the region's offset matters more than with a full-screen screenshot.
- A screenshot after the action is the evidence, like a browser screenshot on the Web.
- On Wayland the compositor itself asks for permission to control input. The tool returns "waiting for
  confirmation" until the person answers: stop, say so, and do not press "allow"
  yourself. Having agreed once, the portal keeps a token — the following runs start without a dialog.
- A refusal, silence or missing tools — the visual check is **skipped with a reason** in the task
  file. You must not pass it off as verified in silence.

## Layout

| Layer | Path |
|------|------|
| Stage procedures | `skills/mb-*/SKILL.md` (symlinks in `.agents/skills/`) |
| State machine | `scripts/mb-run.py` |
| State and verdict schemas | `schemas/` |
| The DSH plugin (Host) | `dsh-plugin/index.js` |
| The DSH plugin (Client) | `dsh-plugin/client.js` |
| Plugin tests | `dsh-plugin/test/` |
| The adapter template and references | `templates/` (`templates/adapters/` is not part of the repository) |

## Policies

### DB schema policy
There are no schemas. The state format changes only through `schemas/run.schema.json` with a `version` bump;
the reader must refuse an unknown version rather than guess the fields.

### Design / Figma
<!-- one of: none | code-first (sync after implementation) | hold (paused, debt accumulates in backlog On Hold) -->
Status: **code-first**. The panel's design is the code (`dsh-plugin/client.js`), the tokens are taken from the DSH theme.
Design source of truth: the DSH theme (`--dsw-alias-*`); do not introduce your own colours.

### Design / OpenPencil

<!-- Procedure: mb-design. .fig/.pen files in the repository, the openpencil CLI, no live application. -->
Status: **none** — there are no `.fig`/`.pen` files in the repository; `mb-design` is not invoked.
The only source of the panel's appearance is `dsh-plugin/client.js` (`STYLES`) and the DSH theme tokens.

Where the files live: none.
CLI: none.
Checks: not applicable.
Reconciling the implementation with the design: not applicable — there is nothing to compare against; the appearance is checked on a live DSH
(§ Checks, "Check the screen through the DOM").

**Do not** copy the generated `-f html`/`-f jsx` into the project as a component: it is material for reading
the structure and the tokens (mb-design Job A). If the project has its own token file, compare against it rather than
replace it.

### Commits
- Format: Conventional Commits, scope by area: `dsh-plugin`, `skills`, `scripts`, `docs`
- Branches: `feat/memory-bank/...` for work on the set
- Do not write ticket keys in the code
- Push — only on an explicit request. Remote: `github.com:ixxvivxxi/memory-bank` (private)

### Changelog / release history
Target: `CHANGELOG.md` is not maintained; the history is in git and `docs/`

### Sub-procedures that must be loaded
<!-- Skills that BUILD/FEATURE must actually load before writing code/tests. -->
- Components: none (the plugin's React markup is the `h` function, without JSX)
- Tests: `dsh-plugin/test/COVERAGE.md` — what is covered and what is not
- Other: `design-system` before editing the panel's appearance

### Feature orchestrator
`mb-feature`: disabled — the repository has no user-facing UI on the web

## Living documentation

<!-- Documents that must be updated when their subject changes. -->

| Document | Owns | Update when |
|----------|---------|-----------------|
| `README.md` | how the set is built, the commands, connecting a project | when the structure or the commands change |
| `dsh-plugin/README.md` | how the plugin is built and its limitations | when the panel's behaviour changes |
| `dsh-plugin/test/COVERAGE.md` | what is covered by tests, what is not | when tests are added/removed |
| `docs/plugin-flow.md` | the panel's user flow | when the interface changes |

`archive/`, `reflection/`, progress — history: append, do not rewrite.

## Queues

<!-- Sources of open work besides backlog.md — mb-remaining reads them. -->

- ID schemes in the backlog: `TD-NNN` (tech debt), `FI-NNN` (ideas), `BK-`/`IN-` are not used.
  **A paired ID** (`TD-3 / TD-4`) is still one record: the hold and the start are looked up by the first id.
- Named queues: `## Tech Debt`, `## Feature Ideas`, `## Closed`. The rule: a closed record
  is **moved** to `## Closed` rather than marked in the open section — otherwise the item is again offered
  for work (verified by five repeated "taken into work").
- External task queues: none

---

## Finishing the work and re-running checks

- Before the final regression finish the mandatory reviews per the project's conventions. Then declare
  a **source freeze**: after it fix only confirmed defects and violations of mandatory
  requirements, do not start optional polishing.
- In iterations run scoped checks; the full phase and final gates are kept. After a change
  assess the affected area and the reason for a re-run, do not repeat everything mechanically.
- In the evidence record **the command, the date, the environment, the fingerprint of the checked source code (including
  the relevant uncommitted files), the result and the log**. One commit SHA with a changed worktree
  is not enough.
- For REFLECT and documentation changes you may reuse an existing successful mandatory
  gate, **only if it is confirmed** that the relevant code/config/dependencies/fixtures and the environment have
  not changed and the log is available. Mark it as reused evidence, not as a new run. If
  there is no proof, there are new changes or there is an explicit request — run it again.
- A new failure of a mandatory gate blocks the transition. A known reproduced baseline and a check explicitly
  excluded in advance are reported separately, not hidden and not passed off as a pass.
- On a hang, first get new facts (runtime error/network/health), do not raise the timeout and
  do not repeat hypotheses endlessly.

## Tools

1. Before a stage load the skill with the `skill` tool if it is in the session catalog; otherwise read
   `SKILL.md` with `read` and execute the procedure directly. Do not require a specific CLI or
   slash-command registration.
2. Questions — with the available question tool or in the chat. File work — with the file tools,
   search — `glob`/`grep`, commands — `bash`. Do not invent APIs that do not exist.
3. The multi-agent `workflow` is not needed for Memory Bank. When delegating, separate the write areas;
   the lead checks the final diff and the checks. Preserve other people's uncommitted changes.
4. The settings, permissions and hooks of another harness are not carried over here.

## Example

```text
mb-go Fix the status display
```

For a small edit that is enough: GO determines the mode itself (`bug`), runs VAN → PLAN → BUILD →
CHECKS → REVIEW → REFLECT and stops only at what genuinely needs your decision.

The usual full manual cycle — when you want to see every step:

```text
mb-van Fix the status display
mb-plan
mb-build
mb-review
mb-reflect
mb-archive
```

The presence of the next command in the example does not start it automatically.