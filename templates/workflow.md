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
| `memory-bank/<activeContext.md OR context.md>` | Only current constraints, blockers, decisions for the next action and links. Not an execution log | ≤60 short lines / 8 KiB |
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

## Review

<!-- Who reviews and what counts as blocking in this project. -->

- The usual reviewer: a separate subagent. Model: `<default | a specific model different from the implementer>`
- For risky areas (`<money, permissions, migrations, ...>`) — ask for a human review, not only an agent's.
- In this project, blocking without exception: `<for example: any migration change without a probe; a new column without a backfill; a new public screen without an acceptance test>`
- In this project, **not** blocking (goes to `notes`): `<for example: the style of Tailwind classes; import order>`
- Client projects: backend changes do not block the review, but are marked on a separate line to hand over to the backend developer.

## Environment

<!-- How the application is started, which ports, what may already be running. -->

- Start: `<command or script>`
- Addresses: `<frontend URL>`, `<backend URL / health>`
- Check the existing services before starting; do not keep parallel instances on the same ports.
- Environment specifics (containers, tunnels, the user for commands): `<...>`

## Checks

<!-- REAL commands. The skills substitute them for the examples. -->

| Area | Command | Gate |
|---------|---------|------|
| Frontend unit/component | `<...>` | mandatory when the frontend changes |
| Backend | `<...>` | mandatory when the backend changes |
| Types / build | `<...>` | mandatory before the final regression |
| API contract | `<...>` | if the contract changed |
| E2E | `<...>` | a separate layer, may change data — check the isolation |
| DB migrations | `<...>` | when a migration is added |

Before the checks confirm the isolation from the shared/production DB. Do not run migrations and seeders on a shared database
to check the UI or the documentation.

## Layout

<!-- Where what lives. The skills use this instead of guessing directory names. -->

| Layer | Path |
|------|------|
| Frontend screens/pages | `<...>` |
| Shared primitives | `<...>` |
| Backend modules | `<...>` |
| Migrations | `<...>` |
| Generated artifacts (do not edit by hand) | `<...>` |
| Tests | `<...>` |

## Policies

### DB schema policy
<!-- Whether changes are allowed without agreement; what must accompany them (a migration, a probe, call sites). -->

### Design / Figma
<!-- one of: none | code-first (sync after implementation) | hold (paused, debt accumulates in backlog On Hold) -->
Status: `<...>`
Design source of truth: `<...>`

### Design / OpenPencil

<!-- Procedure: mb-design. .fig/.pen files in the repository, the openpencil CLI, no live application. -->
Status: `<none | code-first | design-first | paused>`
- `none` — there are no design files; mb-design is not invoked.
- `code-first` — the code is the source of truth, the design file is brought into line **after** implementation.
- `design-first` — for new screens first the file and the node ID in the plan, then the code.
- `paused` — the files exist, but the reconciliation is postponed; where the debt accumulates: `<...>`

Where the files live: `<design/ in this repository | a separate repository/path>`
CLI: `<openpencil is installed globally | via npm i -D @open-pencil/cli, invoke npx openpencil | none>`
Checks: `lint` — `<an acceptance gate | information only>`, `--preset <recommended|strict|accessibility>`
Reconciling the implementation with the design: `<viewport width for the screenshot; which screens are compared>`

**Do not** copy the generated `-f html`/`-f jsx` into the project as a component: it is material for reading the
structure and the tokens (mb-design Job A). If the project has its own token file, compare against it rather than
replace it.

### Commits
- Format: Conventional Commits
- Scope: `<allowed scopes OR «no scope»>`
- Versioning: `<mechanism: hook / manual / not used>`
- Push/PR/merge — only on an explicit request. Deploy: `<...>`

### Changelog / release history
Target: `<file or mechanism>`

### Sub-procedures that must be loaded
<!-- Skills that BUILD/FEATURE must actually load before writing code/tests. -->
- Components: `<skill name or «none»>`
- Tests: `<skill name or «none»>`
- Other: `<...>`

### Feature orchestrator
`mb-feature`: `<enabled | disabled>`

## Living documentation

<!-- Documents that must be updated when their subject changes. -->

| Document | Owns | Update when |
|----------|---------|-----------------|
| `<...>` | `<...>` | `<...>` |

`archive/`, `reflection/`, progress — history: append, do not rewrite.

## Queues

<!-- Sources of open work besides backlog.md — mb-remaining reads them. -->

- ID schemes in the backlog: `TD-NNN`, `FI-NNN` `<+ module ones, for example BK-, IN->`
- Named queues: `<sections or «none»>`
- External task queues: `<files or «none»>`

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