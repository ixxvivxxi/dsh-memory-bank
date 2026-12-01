---
name: mb-creative
description: "Structured design exploration for components flagged during planning: real options, a decision and documented rationale."
---

# CREATIVE — Design Decisions

You are entering CREATIVE mode. Perform structured design exploration for components flagged during planning.

**Read `memory-bank/workflow.md` first** — the project adapter supplies memory filenames, layout and design policy. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## Step 1: Verify Prerequisites

Read the task file and confirm:
- Planning is complete (`PLAN complete`)
- Creative phases are identified

If planning is not complete, tell the user to run `/mb-plan` first.

**Do not manufacture a creative document for format's sake.** If PLAN flagged no unresolved design decision, say so and route to `/mb-build`. A Level 3 task with nothing genuinely undecided needs no creative pass; a Level 4 task normally has an architectural one.

## Step 2: Identify Components

List all components flagged for creative exploration from the task file.

## Step 3: Creative Phase for Each Component

For **each** flagged component, work through this structure:

---

🎨🎨🎨 ENTERING CREATIVE PHASE: [TYPE — Architecture | UI/UX | Algorithm]

**Component:** [Name]
**Requirements:** [What it must do]
**Constraints:** [Technical or design constraints]

### Options

**If the choice is obvious** — describe a single option with rationale and move to Decision. Do not invent alternatives for the sake of format.

**If there is a real trade-off** — describe 2–3 options:

**Option A: [Name]**
- Description / Pros / Cons

**Option B: [Name]**
- Description / Pros / Cons

**Option C: [Name]** *(only if A and B are genuinely insufficient)*

### Clarifying Questions

**Ask when the user is present; auto mode only for unattended runs** (see [mb-van](../mb-van/SKILL.md) Step 2.6 for the full Autonomous Decision Rule and standing guardrails). A hand-typed stage command from a live user means asking is the default; apply auto mode for `/mb-autopilot`, an unattended `/mb-feature` pipeline, or an explicit "не спрашивай".

Identify decisions that depend on user or business preference, not only on code:

| Ask when | Skip when |
|----------|-----------|
| Options differ in UX, workflow, or product impact | One option is clearly superior technically |
| Priority unclear (speed vs flexibility vs simplicity) | Trade-off is internal — document rationale |
| Domain or role rule not stated in task | PLAN or code already fixed the constraint |
| Stakeholder must choose between equally valid designs | |

At any point the table would say "ask": if one option has a documented precedent or a clearly-marked "(Recommended)" default → pick it, record it under `### User Decisions` as an auto-applied assumption (name the choice and why), proceed. If it is a genuinely **subjective** call with no technically-superior option, don't guess: back out via the Skip Procedure `mb-autopilot`'s Step 3 defines (revert this component's own touched files if any, leave the overall task status intact for the components that *did* get a decision), flag the specific undecided component in `backlog.md` with `⏸ **Needs your decision**` and the concrete options, and continue with the remaining components rather than blocking the whole pass on one subjective call.

**How to ask:** present options **before** asking; discrete preference → `ask_user_question` with 2–4 options (recommended first); missing context → chat, tying each question to the option it unlocks. Never invent fake alternatives for format.

**Gate:** Do not lock a **subjective** decision without either real user input or the Decision Rule. Technical-only choices → decide, document, proceed. Record answers or auto-applied defaults under `### User Decisions`.

### Decision

**Selected:** Option [X] — [Name]
**Rationale:** [Why this option wins given the requirements and constraints]

### Implementation Guidelines
- [Specific guideline]

🎨🎨🎨 EXITING CREATIVE PHASE

---

## Step 4: Save Design Document

Create `memory-bank/creative/creative-[feature_name].md`:

```markdown
# Creative Phase: [Feature Name]

**Date:** [date]
**Task:** [task-id]

## [Component A]

### Decision: [Option chosen]
[Rationale]

### Implementation Guidelines
- ...
```

Use real dates and correct relative links.

## Step 5: Update Memory Bank

In the task file set `**Status:** CREATIVE complete` and add a reference to the creative document.

## Step 6: State Next Step

> **CREATIVE complete.** Design decisions documented in `memory-bank/creative/creative-[name].md`.
>
> Run `/mb-build` to implement.

---

**Usage:** `/mb-creative`

## Related procedures

- `mb-autopilot` — [mb-autopilot](../mb-autopilot/SKILL.md)
- `mb-build` — [mb-build](../mb-build/SKILL.md)
- `mb-plan` — [mb-plan](../mb-plan/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)