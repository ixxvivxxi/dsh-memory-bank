---
name: mb-van
description: "Initialize Memory Bank, inspect actual code, classify complexity 1–4 and route the task; with no argument show backlog."
---

# VAN — Initialization & Entry Point

You are entering VAN mode. This initializes the Memory Bank system, analyzes the task, determines complexity, and routes to the appropriate workflow.

## Step 0: Read the project adapter

**Before anything else, read `memory-bank/workflow.md` in the project root.** It is the canonical adapter and it wins on every conflict with this file. It supplies what this procedure deliberately does not hardcode:

- **§ Environment** — how to start the app, which ports, which services already run
- **§ Checks** — the real test/build/lint commands and their gates
- **§ Memory files** — the state filenames this project uses (`activeContext.md` or `context.md`, extra files)
- **§ Layout** — where frontend, backend, migrations and generated artifacts live
- **§ Policies** — design/Figma stance, DB-schema stance, commit scopes, changelog target, sub-procedures to load
- **§ Queues** — backlog ID schemes and any named module queues

Also read the applicable `AGENTS.md`. Where this file names a concrete command, path or filename, treat it as an **example**: substitute the adapter's value. If the adapter is silent on something you need, say so rather than inventing a project convention.

The runtime rules below apply everywhere in this workflow; every other `mb-*` skill inherits them by reading this section, so they are stated once here.

### Runtime contract

- Use `read`, `glob`, `grep`, `edit`/`write` and `bash` for actual work; do not use shell `cat`/`find`/`grep` in place of the file tools. Check command exit codes. Never change model or permission settings.
- Load a named procedure with `skill` only if it is in the runtime skill catalog; otherwise `read` its `SKILL.md` and execute it directly. Loading a skill is not spawning a worker. Procedure-input blocks describe context, not an extra tool API; preserve the caller's requirements when executing directly.
- Ask with `ask_user_question` or a focused chat question. Autonomy is bounded by user scope and runtime permissions, not permission to bypass a gate. Never overwrite an unfinished task or another agent's changes. Roll back only this task's exact edits, preserving pre-existing modifications even within the same file.
- A normal invocation executes **one stage**; recommend the next stage, do not launch it without authorization. `mb-feature` and an explicitly requested `mb-autopilot` authorize their documented multi-stage pipelines. Read-only `mb-focus` may follow `mb-archive`.
- Screen checks need an instrument that can actually see the screen: an exposed browser tool or working project Playwright, and — when the browser cannot reach the screen — the desktop route `mb-build` Step 5.0 defines, by permission. HTTP success or opening a browser process does not prove visual correctness. If no instrument can see it, report UI verification **skipped, never verified**, and say which instrument was tried and why it could not.
- Design-tool calls require an actually exposed, authorized integration. None is assumed. Plugin-API snippets in any procedure are conditional examples, not executable through `bash` or `web_fetch`. Without access, use existing local specs or user exports, name stale/unverified facts, and report remote reads/writes unavailable; never invent node IDs or mark sync complete. Honor the adapter's design policy.
- Check existing services before starting new ones; follow the adapter's start procedure rather than launching isolated pieces. Track managed background jobs and collect their results. Verify against test isolation or your own copy of the data first; a shared environment follows `mb-build` Step 5 § "Live data" — it is a separate permission, and it never authorises a write.
- **A wall that needs a human is not a failure to retry, and not a reason to go silent.** A tool that cannot succeed without an action only the user can take — a debugger stopped outside your control, an interactive login or 2FA, a port or resource another session/instance holds, a `sudo`/installer prompt, a native or OS-level dialog, anything that hangs waiting for someone else's hands — is tried **once**, then stopped. Do not re-launch it in a loop and do not quietly drop the stage: stop and ask for help, stating in this order — **what we are solving** (one line), **what was already tried**, **the exact single thing only the user can do**, and a **ready instruction** (which button, what to paste, which command to run in their terminal). The question asks the user to do something, so it must make the doing obvious.
  - Example — a browser/debugging surface the agent opened but cannot drive itself (a debugging tab in another chat, a paused DevTools, a screen the driver cannot attach to): do not keep probing it. Ask: "To reproduce X I need you to <open the DevTools / click Run / give access> — here is how: <concrete steps>. Then tell me what you see, or paste the error." The instruction is the deliverable when the agent cannot act; "it doesn't work" alone is not.
- **Before asking any question, re-anchor it in the problem.** A decision offered to the user without the context that produced it reads as "red or white?" — a choice nobody can answer. Every `ask_user_question` and every chat question is prefaced with two or three lines: **what we are solving and why** (the user's terms, not the file list), **what is already known or tried**, then the choice with what each option actually changes. The user picks between outcomes, not between labels. If the reason the question is being asked is not clear to the user in one reading, the question is not ready to ask.
- Preserve Memory Bank history, existing backlog IDs and unrelated WIP. A failed test, missing permission or required unperformed verification is reported as incomplete/skipped, not a fabricated success. The multi-agent `workflow` tool is not required by these procedures.

## Step 0.0: Name the Chat

The session title the GUI generates from the first message is unreadable; the user has to rename every chat by hand. Set the title yourself, in the user's language, before doing any work:

**Format: `<ID> <short description>`** when the task carries an identifier — `TD-170 currency error on the invoice`, `FI-097 set column in the group`.

- **ID** — exactly as the user, the backlog or the project's task queue writes it. Never invent one: no ID in the request or backlog → straight to the description form.
- **Description** — 2–6 words on what the task actually is, not on the VAN invocation. `FI-097` is `set column in the group`, not `mb-van FI-097`.
- **No ID** — the description alone, still understandable to someone scrolling the chat list a week later: `fix invoice sorting in the list`, not `fix bug` or `follow-up`.
- Drop stop-words and the "need to / must" framing; keep the domain nouns the user would search by.

## Step 0.5: Handle Special Inputs

**If the user runs `/mb-van` with no argument:**

Read `memory-bank/backlog.md` and output:

```
BACKLOG — what's left

Tech Debt ([N] items):
  TD-001  <human-readable title> — <what is wrong and why it matters>  → /mb-van TD-001
  ...

Feature Ideas ([N] items):
  FI-001  <human-readable title> — <what capability it adds>
  ...

To take one on: `/mb-van TD-001`, or describe the task in your own words.
```

**An ID alone is not a description.** The user cannot triage `TD-170` without reading the entry — every line needs a plain-language clause saying what is wrong (or what the feature adds) in their terms, plus whether it needs a decision. If the list is long, trim the number of lines rather than trimming the context out of each one; a list of bare keys is not a useful answer even when it is complete.

Then **stop** — do not proceed to Step 1. Showing the backlog IS the response.

**If the user asks "what's left" across every tracked source** (client queues, phases, tech debt, ideas, on-hold) — that is `mb-remaining`, not this dump. Load it instead.

---

## Step 1: Verify Memory Bank

Check that `memory-bank/` exists with the files the adapter's **§ Memory files** lists as required. If any are missing, create them with empty/default content. Do not invent extra state files the adapter does not name.

## Step 2: Read Current State

Read the operational memory named by the adapter — normally the task file and the current-context file — plus `memory-bank/backlog.md` (check whether the new task resolves an existing item). Read any further reference documents the adapter lists **only when the task touches their subject**.

**Read `memory-bank/lessons.md` in full.** It is the smallest useful file in the memory bank and
the only one written specifically for the run that is about to start: rules this project learned
the hard way — the commands that actually work here, the conventions a human corrected, the
mistakes a reviewer caught. It is short by design (capped when REFLECT writes it), so read it whole
rather than grepping.

Treat a lesson as **strong prior knowledge, not as a gate**: follow it when it applies, and when the
code in front of you contradicts one, believe the code — then record in the reflection that the
lesson is stale so the next run does not inherit a wrong rule.

Do not glob-read `creative/`, `reflection/` or `archive/`. Those are history, not routing.

**If the task description matches a backlog item** (an explicit ID, or something already recorded): note it in the task record and mark it in progress in the backlog context. The item moves to `## Closed` during `/mb-archive`.

## Step 2.3: Module Path Detection

**If the argument is a module/route path** rather than a task description — this is a request to bring that existing module up to current standards. Treat it as a full-cycle task:

1. Read the current source files for that module (locations from the adapter's **§ Layout**)
2. Check for violations of the project's current conventions — the adapter's **§ Policies** and the applicable `AGENTS.md` name them
3. Set complexity to **Level 3** and route per Step 5
4. The requirements for the feature are the current conventions applied to the existing code

## Step 2.5: Scan Relevant Files

Before rating complexity, **look at the actual code**. Extract file paths or module names from the task description and read the key files:

- A specific file mentioned → read it in full
- A component/feature mentioned → find and read the main file(s)
- A bug → read the file where the bug likely lives

**Also assess backend scope:** does the task need a new or modified endpoint, or a schema change? Check the backend locations and the schema policy in the adapter.

This step is not optional. Complexity estimates made without seeing the code are guesses.

## Step 2.7: Find what already exists before designing anything

Most wasted work in this workflow is not a wrong decision — it is a **new thing built beside an existing
one**. A component written beside the project's own tab primitive; a helper reimplemented although a
helper already covers it; a second marker/label/format with its own logic. The task then ships a fourth or fifth
variant of something the project already had, and the divergence becomes debt the moment it lands.

Do this **before** Step 3 rates complexity and before any plan names files. It is not a review of your idea;
it is the search for the project's answer to the same question.

### Search the four places the answer usually lives

Run real searches (`glob`/`grep`), not recollection of a similar project. Each line names what you are
looking for and what finding it means:

| Search | Finding it means |
|---|---|
| **The same noun** — grep the domain word from the request across the code and its components | A sibling may already do it; read it before designing |
| **The generic form** — the shared component/helper/util directory named by the adapter's § Layout (a UI kit, `support/`, `lib/`, `utils/`) | If a general primitive exists, adapting it beats a local copy |
| **The established pattern** — how do two or three sibling modules solve this same problem? | Follow the sibling. A different shape needs a stated reason |
| **The convention doc** — `AGENTS.md`, the adapter's § Policies, and the rule files it names | The answer is written down; inventing a convention that contradicts it is not a design choice |

The adapter names these directories (§ Layout) and the rule files (§ Policies). If the project has no
obvious home for the thing you need, say so — that is a real finding, not permission to invent a location.

### Write down what you found — this block goes into the task record

```
Existing:        <file:line — a ready solution to the problem, or "not found">
Reuse:           <extend X with a parameter/slot | take Y as is | build our own,
                 because Z>
Accepted way:    <how this is already done in neighbouring modules; if I do it differently — why>
```

Rules for the block:

- **"Not found" requires the searches.** Name what you searched for before you claim the project has
  nothing; a missing result is only meaningful when the query was right.
- **"Building our own" needs a reason that survives a second reader.** "The existing one is bound to
  `activeFilter` and cannot do a `#hash` anchor" is a reason. "It was faster" is not. If the existing
  primitive is 90 % right, the default is to extend it — a parameter, a slot, a callback — not to fork it.
- **Extension changes existing call sites.** When the plan is "parameterize the shared thing", say who else
  calls it and how they stay working; that scope is part of the task, not a surprise during BUILD.
- **A convention you cannot confirm is a question, not a decision.** If `AGENTS.md` is silent and no rule
  file covers the choice, that gap goes to Step 2.6 as a clarifying question or into `### Assumptions` —
  never quietly resolved by inventing a new pattern.

This block is the VAN artifact for design-bearing work. Level 1 typo/config fixes skip it; anything that
adds a component, an endpoint, a helper, a formatter or a user-visible behaviour produces it.

## Step 2.6: Clarifying Questions — ask by default when the user is present

**Default is asking, not auto mode.** When the user is live in the conversation and steering this task — the normal case for a hand-typed `/mb-van` — apply the action bias below: a misread costs a redone task and the user's trust, while a one-line question costs seconds. Ask.

**Auto mode applies only to unattended runs:** `/mb-autopilot` (whose whole point is not asking), `/mb-feature` when it runs its full pipeline without the user, or when the user has explicitly said "don't ask", "decide yourself" or similar for this task. In those cases — and in a batch schedule — apply the Autonomous Decision Rule instead of stopping to wait for an answer.

This split is not advisory. A standing "never ask" default is wrong for interactive work: the worst defects come from guessing which screen or entity the user means, not from bad code.

Identify ambiguity that would change scope, level, or routing:

| Ask when | Skip when |
|----------|-----------|
| Task goal or success criteria are unclear | Code scan answers the question |
| Scope boundaries unknown (in/out of task) | Project conventions give a clear default |
| Multiple valid interpretations of the request | Assumption is minor — document it instead |
| Missing constraints (app area, backwards compat, urgency) | |

### The Autonomous Decision Rule

At any point the table above would say "ask":

1. **A recommended option exists** — a default called out as "(Recommended)", an established codebase convention, or a documented precedent that clearly wins (same bug class already fixed elsewhere the same way, an existing pattern in a sibling file) → **pick it automatically.** Record it as a `### Assumptions` entry in the task file naming the choice and why. Continue.
2. **No recommended option exists — a genuine judgment call only the user can make** (a product/UX trade-off with no objectively-better answer, a scope decision that changes what gets built, a risk call on shared/live data with no safe default, anything where two reasonable engineers would disagree) → **do not guess, and do not leave the task half-open waiting for an answer nobody is there to give.** Back out cleanly using the **Skip Procedure** `mb-autopilot`'s Step 3 defines (revert any files this task already touched, reset the task and context files to their ready state, update the relevant `backlog.md` entry in place with `⏸ **Needs your decision**` plus the concrete question and candidate options, written the way an `ask_user_question` prompt would be framed) — then report plainly what's undecided and stop. The only difference from a batch run: there is no next queue item to fall through to, so the invocation ends here.

**Standing guardrails — always rule 2, never a recommended default:**
- Anything needing `git push`, `--force`, or a destructive `git reset`/`clean`.
- Anything the adapter's **§ Policies** marks as paused, gated or requiring approval (design pushes, production deploys, shared-database mutations, paid services). A task blocked by such a policy is not ambiguous — flag it deferred with that reason and stop.

Everything else follows the adapter. In particular, **whether a schema change needs approval is a project policy, not a universal rule** — read it, do not assume either way.

**Action bias (interactive mode):** if two readings of the request lead to different files, screens or entities, that is a blocking ambiguity — ask, naming the candidates concretely. Do not silently pick one and record it as an `### Assumptions` entry: for a wrong target the assumption is not a footnote, it is a rework. Ask in the *first* step, before reading code or editing — a question asked after the edit costs the user the whole round.

**Read the room:** auto mode exists because some invocations are unattended, not because live back-and-forth is unwanted. When the user is actively in the conversation, hands-on with this task, and the moment genuinely calls for their input, ask — that is faster and better than a backlog round-trip.

**How to ask, on the occasions it's the right call:**
- **Discrete choices** (2+ concrete options) → `ask_user_question`
- **Open gaps** → chat; 1–3 focused questions per round
- Do not ask what you can infer from code or `memory-bank/`

**Gate:** Do not mark VAN complete while a **blocking** ambiguity remains unresolved by either an actual answer or the Decision Rule above. Non-blocking assumptions → add `### Assumptions` in the task file and proceed.

## Step 3: Analyze the Task

With the code in front of you, determine complexity:

| Level | Type | Description |
|-------|------|-------------|
| **1** | Quick Fix | Bug fix, typo, simple config — no design needed, < 1h |
| **2** | Simple Enhancement | Add a small feature or UI component, clear scope |
| **3** | Feature | New feature with multiple components, needs design decisions |
| **4** | System / Architecture | Cross-cutting changes, major refactor, multi-phase |

## Step 4: Update Memory Bank

Start the run in the pipeline state so every later stage routes from one recorded answer instead
of re-deriving the route from prose (the plugin timeline and `/mb-go` read the same file):

```
scripts/mb-run.py start <absolute project path> --title "<short title>" --mode <mode> --level <N>
```

`--mode` comes from Step 4.5 below. If the command refuses because a run is still active, do not
overwrite it: report which run is open and at what stage, and let the user decide.

**A task that started before the run state existed** (its task file says `PLAN complete` or later,
but `memory-bank/.run/` is empty) gets a run created at the stage it has actually reached, not at
`van`: create it, then complete the stages already done with `--note` saying where that comes from,
so the timeline shows the real position instead of a stage the task never passed through.
Never re-open a gate the task file says was already approved — record that decision with
`answer --by user` and the note that it was approved earlier.

Update the task file with:

```markdown
## Active Task

**Task ID:** `[kebab-case-id]`
**Complexity:** Level [1-4] — [Type]
**Status:** VAN complete

### Description
[Task description]

### Complexity Rationale
[Why this level was chosen]
```

Update the current-context file with the task, focus and `VAN complete → ready for [next step]`.

Keep both within the adapter's working-set budget: the task file holds scope and checklist, the context file holds only what the next action needs. Details go in a linked task document, not inline.

## Step 4.5: Pick the mode (how strict this run is)

The level says how much work the task is; the **mode** says how much process it earns. Choosing it
here, once, is what stops a one-line fix from paying for a plan, a gate and an acceptance round:

| Mode | When | Route |
|---|---|---|
| `quick` | A one-to-three-file correction, no design decision, no new public behaviour | build → checks → review → done. **No plan, no gates.** Review is skipped only when the diff stays under the adapter's size limit |
| `bug` | A defect with a reproducible symptom | van → plan → build → checks → review → **reflect** → done. No gates: a fix verified by its own reproduction test does not need approval to land |
| `task` | A contained feature with a clear scope | van → plan → **gate1** → build → checks → review → **gate2** → reflect → done |
| `epic` | Multi-phase, cross-cutting, or touching shared state | van → plan → creative → **gate1** → build → checks → review → **gate2** → reflect → done |
| `refactor` | Restructuring with behaviour unchanged | van → plan → build → checks → review → **gate2** → reflect → done. Tests stay green before *and* after; test files are not edited |

**What the task changes picks the mode; the level only repeats the answer.** Read the mode from the
scope rules above, then check it against the level — never the other way round. A level rates how much
work there is, and "level 3" says nothing about whether a person must approve the plan:

| The task changes | Mode, whatever the level |
|---|---|
| A schema, a migration, a permission, another service, or public behaviour a person can see and use for the first time | `task`, or `epic` when it is cross-cutting **(its own approval)** |
| A defect with a reproducible symptom | `bug` |
| Restructuring with behaviour unchanged | `refactor` |
| Look, copy, documents, tests or configuration, in one to three files, behaviour unchanged | `quick` |

A level that disagrees with the change is a signal that one of the two was read wrong: a level-3 task
that only restyles one screen is `quick` (or `bug` if it fixes something visible), and a level-2 task
that adds a column to the database is `task`. When two modes are still plausible after that, take the
stricter one — an unnecessary gate costs one question, a missing one costs a review of code nobody
approved.

The project's adapter **§ Modes** may settle the choice itself (`mode_by_change`); where it does, the
adapter wins and this table only supplies the default.

If the adapter's **§ Modes** sets `autonomous: yes`, start the run with `--autonomous`: the run has no
plan or acceptance gate and the agent carries it to the archive itself. Autonomy is about the *gates*, not
about silence — the questions move to the front:

- **Ask at VAN/PLAN, in one list.** Ambiguity that changes scope, a choice between two reasonable targets,
  a product decision with no default: ask while the person is still in the conversation. Do not carry it
  into implementation and ask again there.
- **During implementation, work it out yourself.** Anything that can be settled by reading the code,
  picking the established pattern or deferring is settled that way; a discovered but unnecessary piece of
  work goes to the backlog as its own entry instead of interrupting.
- **Ask mid-implementation only when you cannot move** — an ambiguity that changes what gets built, an
  irreversible action, someone else's data. Say what is blocked in one line.
- **Always ask for the screen.** Driving the person's desktop needs their yes every run; it is their
  machine and they are using it.

The user can override the mode in the invocation (`mb-van --quick <task>`, "small, don't bother me"):
their word wins, recorded in the task file.

Then route per Step 5 below.

## Step 5: Route Based on Complexity

After analysis, state:

> **VAN complete.** Complexity: Level [N] — [Type]. Mode: `<mode>`.
>
> Route: <the mode's route from Step 4.5, with the gate(s) named>
>
> - **`quick` / `bug`:** continue without asking — `/mb-go` drives the route, or run the stages in order.
> - **`task` / `epic` / `refactor`:** you decide at the gate; `/mb-go` stops there for you.
> - **A task that creates or significantly changes a user-visible screen:** `/mb-feature` when the adapter enables it (assess → implement → tests → verify → docs) — decided by what the task builds, not by its level.

The next command is `/mb-go` unless the user wants to drive stage by stage: it runs the same route
autonomously up to the first decision that is genuinely theirs.

**When to use `/mb-feature`:** creating or significantly changing a user-visible screen; rewriting an existing module to comply with current conventions; any task that should end with updated documentation and a changelog/release entry. The adapter's **§ Policies** says whether this orchestrator is enabled and what its design source is.

---

**Usage:** `/mb-van [task description]`

## Related procedures

- `mb-archive` — [mb-archive](../mb-archive/SKILL.md)
- `mb-autopilot` — [mb-autopilot](../mb-autopilot/SKILL.md)
- `mb-build` — [mb-build](../mb-build/SKILL.md)
- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)
- `mb-feature` — [mb-feature](../mb-feature/SKILL.md)
- `mb-go` — [mb-go](../mb-go/SKILL.md) — runs the route autonomously to the first real decision
- `mb-plan` — [mb-plan](../mb-plan/SKILL.md)
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md)
- `mb-review` — [mb-review](../mb-review/SKILL.md)
- `mb-remaining` — [mb-remaining](../mb-remaining/SKILL.md)