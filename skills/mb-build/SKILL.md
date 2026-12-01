---
name: mb-build
description: "Implement the planned Memory Bank task phase by phase, with real checks gating each phase before the next starts."
---

# BUILD — Code Implementation

You are entering BUILD mode. Implement the planned changes following the implementation plan and, if applicable, the creative decisions.

**Read `memory-bank/workflow.md` first.** The adapter is the only source for: the real check commands (**§ Checks**), where code lives (**§ Layout**), which sub-procedures must be loaded before writing components or tests (**§ Policies**), and the changelog target. Every command and path below is an example — substitute the adapter's. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## CRITICAL: Continuous execution rule

**BUILD runs all steps to completion in a single response chain.** After any sub-procedure returns, immediately continue to the next step — do not wait for user input, do not stop. Stopping early is a failure. The only valid stopping point is after Step 7.

## Step 1: Verify Prerequisites

Read the task file. Confirm:
- An active task exists
- Planning is complete (Level 2–4)
- For Level 3–4 with flagged design decisions: the creative documents exist

If prerequisites are missing, direct the user to `/mb-plan` (or `/mb-creative`) first.

## Step 2: Read All Context

- The task file — implementation plan and checklists
- The current-context file — focus and live constraints
- The active task's own creative documents (Level 3–4)
- Relevant source files as needed

Do not glob-read unrelated history.

## Step 2.5: For a bug — root cause before any fix

When the task fixes a defect (any Level), the fix addresses a **cause you have located**, not a symptom you
have guessed. Produce this before editing code:

```
Симптом:      <что наблюдается, дословно из сообщения/лога>
Воспроизведён: <команда или шаги + фактический результат; либо "не воспроизводится">
Причина:      <файл:строка — почему код даёт этот результат>
Проверка:     <что именно изменится в наблюдаемом поведении после правки>
```

Where the cause sits behind several layers (UI → API → БД, CI → build → deploy), instrument the boundaries
**once** and read the output to find which layer breaks, then investigate that layer. Do not patch a layer
you have not shown to be at fault.

**Three failed attempts without a new hypothesis means stop and instrument**, not try a fourth variant.
Raising a timeout, re-running the same command, or widening a selector is not a hypothesis.

If the defect does not reproduce, say so and record what was tried. Closing it as "not reproducible" with
that evidence is a valid outcome; inventing a cause to have something to fix is not.

A feature task with no defect skips this step.

## Step 3: Implement

Scale the approach to complexity.

> **BLOCKING — sub-procedures.** If the adapter's **§ Policies** names a component procedure and/or a test procedure for this stack, you MUST actually load or read it before writing that kind of file, execute it with the task's context, then continue. "Load" means a real skill load or a `read` of its `SKILL.md` — not following the rules from memory. Loading does not create a worker.
>
> **Gate:** all checks for a phase must pass before the next phase starts.

### Level 1 — Quick Fix
1. Complete Step 2.5 (root cause) and read the relevant code
2. Implement the targeted fix at the cause Step 2.5 named
3. Run the checks covering the changed area
4. Verify the original symptom is gone — re-run its reproduction, not just the suite
5. → Continue to Step 4

### Level 2 — Simple Enhancement
1. Review the build plan from the task file
2. **Print a checklist** of all plan steps before starting — verify each is ticked off before moving to Step 4
3. For each backend step: implement the change following the project's existing module pattern
4. For each frontend step: load the component sub-procedure if the adapter names one, execute it with the full spec (all changed files, all new strings, all test selectors), then continue immediately
5. Immediately after: load the test sub-procedure if named, execute it with the test plan, then continue immediately
6. Run the adapter's scoped check command for the touched area — all must pass
7. Update the task file with progress
8. → Continue to Step 4

### Level 3–4 — Feature / System

Work phase by phase as defined in the plan. For **each phase**:

**Backend sub-phase (if the phase has backend changes):**
1. Implement the endpoint / service / response-shape changes
2. If the schema changed: ship the migration and its probe exactly as the adapter's schema policy requires
3. Verify the endpoint returns the expected data via the project's API checks

**Frontend sub-phase:**
1. Load the component sub-procedure if named, execute it with the component tree, requirements and strings, then continue
2. Immediately after: load the test sub-procedure if named, execute it with the components created, selectors and fixtures, then continue
3. Run the adapter's scoped checks
4. **Gate: do NOT proceed to the next phase until they pass**
5. Document results in the task file and mark the phase complete

After all phases: run the full required gates from **§ Checks**, verify every success criterion from the plan, document deviations → continue to Step 4.

## Step 4: Changelog (Level 2–4)

Write to the target the adapter's **§ Policies** names. It may be a `CHANGELOG.md`, a docs page, or a structured release-history file with a version bump — follow whatever mechanism exists, including any commit hook that bumps the version automatically. Do not invent a second version mechanism or double-bump.

```markdown
### Added / Changed / Fixed
- **<module>:** <what changed — one sentence>
  - Backend: <or "—">
  - Frontend: <components>
  - Checks: <N tests>
```

## Step 5: Browser Verification (Level 2–4 with frontend changes)

Check whether the dev server is already running using the adapter's **§ Environment** (process check or health URL). If the project is not started, follow its start procedure rather than launching isolated pieces.

Open the affected screen in a real browser, walk the golden path, take a screenshot. If no browser tool is available, state so explicitly — do not claim "tested".

## Step 6: Update Memory Bank

In the task file:

```markdown
**Status:** BUILD complete

### Build Results
- [What was implemented]
- Checks: [X/Y pass — command, date, environment]
- Deviations: [any changes from plan, or "none"]
```

Record evidence the way the adapter's revalidation rules require: command, date, environment, a fingerprint of the tested source **including relevant uncommitted files**, result and log location. A commit SHA alone is not sufficient when the working tree is dirty.

Update the current-context file.

## Step 7: State Next Step

> **BLOCKING:** Every BUILD response MUST end with the block below — no exceptions, no matter how simple the task or how many sub-procedures ran. If checks pass and memory is updated but this block is missing, the BUILD is incomplete.

Output exactly:

> **BUILD complete.**
>
> Next: `/mb-reflect` — review the implementation and capture lessons learned.

---

**Usage:** `/mb-build`

## Related procedures

- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)
- `mb-plan` — [mb-plan](../mb-plan/SKILL.md)
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md)