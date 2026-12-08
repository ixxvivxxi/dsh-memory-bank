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

**Carry VAN's `Existing / Reuse / Accepted way` block forward.** If VAN skipped it (a Level 1
task that then grew, or a task that came in by ID without a fresh VAN), produce it now — the plan is where a
fork becomes concrete, because the next step writes file paths into a checklist.

## Step 2.2: Every new file owes the project an answer

A plan that lists a file to create must say why that file is not a modification of an existing one. This is
the cheapest place to catch a reinvention: the plan is read by the user before BUILD, and an invented
component is obvious in a file list even when its code looks fine.

While writing the plan, for every **new** file the task will create, name the existing thing it was compared
against:

```
New files and their justification:
  - <path of the new file> — <what was searched for> was not found; the project has no place for this
    (or: would have written it next to <existing file>, but it <specific limitation>)
```

Extend-by-default applies here with teeth:

- **A shared primitive that almost fits is extended, not forked.** The plan says which parameter, slot or
  callback it gains, and which existing call sites are touched by that.
- **A second implementation of the same concern is a decision, not an accident.** Two tab components, two
  date formatters, two empty states, two ways to render a money amount — the plan names why they must differ,
  or collapses them into one.
- **Copy-paste as a starting point is fine; copy-paste as the outcome is not.** If the plan starts from a
  sibling file, say which parts are dropped and which are genuinely different — a copy that keeps 90 % of the
  original is that original, parameterized.

If nothing in the project covers the need, write that down with the search that proved it. "We had no
formatter, so this task adds one at `<path>`, and the two existing ad-hoc formatters it replaces are
`<file>`/`<file>`" is a plan. Adding a third formatter beside those two is not.

## Step 2.5: Clarifying Questions

**Ask when the user is present; auto mode only for unattended runs** (see [mb-van](../mb-van/SKILL.md) Step 2.6 for the full Autonomous Decision Rule and standing guardrails). A hand-typed stage command from a live user means asking is the default; apply auto mode for `/mb-autopilot`, an unattended `/mb-feature` pipeline, or an explicit "don't ask".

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

## Step 2.6: Will this work on a database that has no data? — system data belongs in the plan

**A feature that reads a dictionary is not finished when the dictionary has no rows.** Ask, before writing
the plan: *what does a brand-new installation look like on this screen?* If the answer is "an empty table
and no way to make it useful", the plan is missing a step.

- **System data is initial data, not a manual chore.** If a screen expects reference rows that are
  conceptually part of the product (meal times, VAT rates, default categories, units), the plan must say
  where they come from: a seed, a migration, or creation-through-the-UI on first use. Leaving it to "the
  user will add them" is a decision — record it as one, not as an omission.
- **Ask what the user will see on day one.** A reference screen with zero rows is normal; a *pricing* or
  *booking* flow with zero rows is blocked. The plan's success criteria should name which one this is.
- **Prefer the path the product already uses.** If the project seeds reference data through domain
  services so invariants run, the new data goes the same way — a raw `INSERT` in a migration bypasses the
  very rules the feature is built on.
- **Say what the demo will show.** When a project has demo/staging data, the plan states whether the
  feature will have anything to demonstrate, and if not, which data will be created to show it.

Example of the gap this closes: a reference screen for meals was planned, built and shipped with the
folder, the sync and the screen — against a database with no meals at all. Every acceptance criterion was
met and the feature was still empty where the user looked. The plan should have asked whether breakfast,
lunch and dinner are system data, because they are: a sanatorium's meal times are not something an
operator invents.

## Step 3: Create Implementation Plan

Scale the plan to the complexity level. Name real files from the adapter's layout, real checks from its **§ Checks**.

### Every plan names its narrow check command

Before writing the plan body, decide one thing: **which command runs only the tests this task
touches**. Build it from the adapter's full test command — same runner, but with a path or a
filter: `npx vitest run src/audio`, `pytest tests/audio`, `ember t -f="invoices"`,
`go test ./internal/cut/...`.

It goes into the plan as a single line, and every later stage leans on it:

- BUILD runs it after each step instead of the full suite ([mb-build](../mb-build/SKILL.md) Step 3);
- the full suite is then run **once**, on the finished change, as the gate before acceptance;
- the reviewer receives its output as the evidence the new tests actually ran.

Two rules that make it usable:

- **Point at directories or filters, not only at new test files.** On the code before the change
  the new test files do not exist yet, so a command naming only them fails for the wrong reason.
- If it genuinely cannot be narrowed (a single test file, a generator, a build-config change),
  say `narrow: —` and why. An empty line that the reader understands beats a fake one.

```markdown
**Narrow check:** `<command>` — <what it covers, and why the rest of the suite is not needed here>
```

### When the task touches a designed screen

If the project keeps OpenPencil design files (the adapter's **§ Design / OpenPencil**), the plan names
them, and names them **precisely**:

- the file path (`design/checkout.fig`),
- the **node IDs** of the frames the task covers (`openpencil tree <file>`),
- the tokens the screen consumes (`openpencil variables <file>`), or the fact that it has none.

A plan that says "build the checkout screen" gives the reviewer nothing to check. A plan that names
`design/checkout.fig` and `1889801320:11` lets the review compare the implementation against exactly
that frame. Run [mb-design](../mb-design/SKILL.md) Job A/C to get this — do not open the file by eye.

If the adapter says the project is **code-first** (the usual case here), the design file is *not* a
plan input: the plan proceeds from the code, and the design is brought in line afterwards.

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

**Narrow check:** `<command from Step 3>` — [what it covers]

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

**Narrow check:** `<command from Step 3>` — [what it covers]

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
- `mb-design` — [mb-design](../mb-design/SKILL.md) — design file and node IDs for the plan
- `mb-review` — [mb-review](../mb-review/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)