---
name: mb-plan
description: "Create a detailed implementation plan for the active Memory Bank task: files, phases, checks and success criteria."
---

# PLAN — Task Planning

You are entering PLAN mode. Create a detailed implementation plan based on the active task.

**Read `memory-bank/workflow.md` first** — the project adapter. It supplies the memory filenames, code layout, real check commands and the sub-procedures this project requires. Paths and commands below are examples; substitute the adapter's values. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract and applies here unchanged.

## Step 1: Read Context

Read the task file and current-context file named by the adapter, plus any reference document whose subject the task touches.

If no active task is found, tell the user to run `/mb-van` first.

## Step 2: Explore Codebase

Read relevant source files to understand the existing structure before planning. Focus on:
- Files that will be modified
- Related components, services, utilities
- Existing patterns to follow

Use the adapter's **§ Layout** to find them; do not guess directory names from another stack.

## Step 2.5: Clarifying Questions

**Ask when the user is present; auto mode only for unattended runs** (see [mb-van](../mb-van/SKILL.md) Step 2.6 for the full Autonomous Decision Rule and standing guardrails). A hand-typed stage command from a live user means asking is the default; apply auto mode for `/mb-autopilot`, an unattended `/mb-feature` pipeline, or an explicit "не спрашивай".

Identify gaps that would change the plan, file list, or success criteria:

| Ask when | Skip when |
|----------|-----------|
| Acceptance criteria or MVP scope are unclear | Plan follows an obvious existing pattern |
| Multiple valid approaches with different trade-offs | Technical choice is dictated by codebase |
| Dependency on external system/API not visible in code | Creative phase will cover design choices |
| Priority or phasing unclear (what ships first) | |

At any point the table would say "ask": a recommended default (established pattern, obvious approach) → pick it, record it under `### Assumptions` in the task file, continue. A genuine trade-off with no clear winner belongs in `/mb-creative`, not here; note it as a creative phase to run, or if it blocks even the plan's shape, back out via the Skip Procedure and flag it in `backlog.md`.

**How to ask:** discrete choices → `ask_user_question`; open gaps → chat, 1–3 concrete questions per round. Reference code: "In `path/file` … — should we …?"

**Gate:** Do not mark PLAN complete while a **blocking** question remains unresolved by either an actual answer or the Decision Rule. Record answers and non-blocking assumptions in the task file, then continue.

## Step 3: Create Implementation Plan

Scale the plan to the complexity level. Name real files from the adapter's layout, real checks from its **§ Checks**.

### Level 2 Plan

```markdown
### Implementation Plan

**Files to modify:**
- `path/to/file` — [what changes]

**Steps:**
1. [Step]
2. [Step]

**Checks:**
- [ ] [test name / location] — [scenario: what action, what assertion]
- [ ] [test name / location] — [edge case]

**Success criteria:**
- [ ] [criterion]
- [ ] All required checks pass
```

### Level 3 Plan

```markdown
### Implementation Plan

**Backend (if needed):**
- [endpoint / service / DTO paths from the adapter's layout] — [what changes]
- Schema change: [yes/no — if yes, the migration and its probe]

**Frontend:**
- [component paths] — [purpose]
- [child component paths] — [purpose]

**Dependencies:** [what must complete before the next phase can use real data]

**Phases:**
1. **Backend** (if needed) — [endpoint + response shape]
   - [ ] [subtask]
2. **Frontend** — [component + wiring] → load the adapter's component sub-procedure if it names one
   - [ ] [subtask]
3. **Tests** → load the adapter's test sub-procedure if it names one
   - [ ] [scenario: renders X when Y]
   - [ ] [scenario: calls handler on user action]
   - [ ] [edge case: empty state / error state]
   - [ ] [user journey, if the project has an acceptance/e2e layer]
   - Selectors needed: [list key test selectors to add]
4. **Docs + changelog** (if user-visible) — target from the adapter's § Policies

**Creative phases needed:** [yes/no — list components needing design decisions]

**Success criteria:**
- [ ] [criterion]
```

### Level 4 Plan

Add architectural considerations, phased rollout, migration plan, and risk assessment to the Level 3 template.

## Step 4: Technology Validation

For Level 2–4: document the technology choices and confirm dependencies are available. If a new package is needed, call it out explicitly.

## Step 5: Update Memory Bank

Append the plan to the task file under the active task. Set `**Status:** PLAN complete`. Update the current-context file with the focus.

Respect the adapter's working-set budget: if the plan is long, put it in a linked task document and keep the task file to scope, checklist and links.

## Step 6: State Next Step

> **PLAN complete.**
>
> - If creative phases identified → run `/mb-creative`.
> - Otherwise → run `/mb-build`.

---

**Usage:** `/mb-plan`

## Related procedures

- `mb-autopilot` — [mb-autopilot](../mb-autopilot/SKILL.md)
- `mb-build` — [mb-build](../mb-build/SKILL.md)
- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)