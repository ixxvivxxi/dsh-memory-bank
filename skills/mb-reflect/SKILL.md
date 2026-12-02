---
name: mb-reflect
description: "Review the completed implementation after verified checks and record lessons, follow-ups and feature ideas."
---

# REFLECT — Task Reflection

You are entering REFLECT mode. Review the completed implementation and document lessons learned.

**Read `memory-bank/workflow.md` first** — the adapter supplies memory filenames, check commands and the evidence/revalidation rules referenced in Step 1. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## Step 1: Verify Test Evidence

Use the evidence/revalidation rules in the adapter. First inspect the linked BUILD results, required gate outcomes and available logs; **do not automatically rerun the full suite merely to write a reflection.**

Reuse a successful required gate only when the tested relevant source/config/dependencies/fixtures and environment are proven unchanged (fingerprint or explicit reliable session lineage), **including uncommitted code**. Label reused evidence with its original date; never call it a fresh run. If proof or logs are missing, relevant inputs changed, or the user explicitly requests a rerun, execute the applicable current check command from the adapter's **§ Checks**.

A new or unresolved required-gate failure blocks REFLECT completion. Record established baseline diagnostics and explicit exclusions separately; do not mask them as pass. Only continue once verification evidence satisfies the BUILD gates.

> If the project's adapter deliberately requires a fresh full run before reflection, that stricter rule wins — it is a project policy, not a contradiction to resolve here.

## Step 1a: Verify the user-facing claim, not only the tests

**A green suite is not evidence that the feature works for the user.** Before reflecting, ask one question:
*can I show that a user reaches this and it does what the task said?*

- **If the task changed anything a user can reach** (a screen, a route, a flow, a visible result), the
  evidence is either a browser walk from Step 5 of `mb-build`, or a test that goes **through the entry
  point** — navigates to the real URL, asserts where it landed, performs the action, asserts the visible
  result. The adapter's **§ Checks** says which layer plays that role in this project. A component test is
  not a substitute: it renders the component directly and cannot fail when the route is missing from the
  build.
- **If neither exists, name it in the reflection's first line** and hand it to Step 5 as the follow-up the
  task needs. This is a recorded gap, not a gate: marking the reflection incomplete and stopping is not the
  required outcome, and a task whose only evidence is unit tests plus an API call has an unverified half
  that has to be visible rather than buried under "not verified".
- **State the environment and the date** for whatever you did see: which URL or entry point, which build,
  which date. "Checked the UI" is not evidence.
- **Do not restate test counts as verification of the flow.** Passing pieces say the pieces work; nothing
  yet says a person can use them.

This is the step that would have caught a shipped reference screen whose route was absent from the bundle:
every component test passed, the API answered, and the screen could not be opened.

## Step 2: Verify Prerequisites

Read the task file. Confirm BUILD is complete. If not, direct the user to `/mb-build` first.

## Step 3: Read Implementation Record

- The task file — short current status/checklist and links to canonical detail
- The active task's linked plan, check report and process notes, and its specific creative document for Level 3–4
- History/archive only for a concrete unresolved question; do not glob-read unrelated task records

## Step 4: Structured Reflection

### Level 1
What was the bug? What was the fix? Was it verified?

### Level 2
- What was planned vs. what was actually implemented?
- What went well? What was harder than expected?
- What would you do differently?

### Level 3–4
- **Summary:** what was built
- **Plan vs. Reality:** significant deviations
- **What Went Well:** technical wins, good decisions, smooth phases
- **Challenges:** what was harder than expected, where you got stuck
- **Lessons Learned:** non-obvious insights for future tasks in this codebase
- **Process Improvements:** anything about the workflow itself
- **Technical Improvements:** follow-up refactors or known gaps

## Step 5: Create Reflection Document

Create `memory-bank/reflection/reflection-[task_id].md`:

```markdown
# Reflection: [Task Name]

**Task ID:** [task-id]
**Date:** [date]
**Complexity:** Level [N]

## Summary
[What was built / fixed]

## What Went Well
## Challenges
## Lessons Learned
## Process Improvements

## Technical Improvements / Follow-ups
<!-- Deferred work: shortcuts taken, known violations, patterns to migrate later.
     These become Tech Debt entries in backlog.md during /mb-archive. -->

## Feature Ideas
<!-- Improvements noticed during implementation but out of scope.
     These become Feature Idea entries in backlog.md during /mb-archive. -->

## Next Steps
```

> **Write an observation, not a guess.** Whatever lands here becomes a TD with an ID and an effort estimate, and three stages later it is read back as an established fact — by you, without the context that produced it. So it has to be something you **saw**: a reproduced failure, a measured number, a named line of code — **and the command that shows it**. "Probably", "possibly", "likely" survive the round trip as certainties.
>
> Two real examples of the failure mode: a TD claimed an unreadable directory crashes `statSync` (it does not — permissions bite at `readdirSync`, so the scenario never reproduced at all), and another compared a count of key *references* with a count of *keys* and reported the difference as dead translations. Both were written from reasoning, not from a run.
>
> If you have no observation yet, say exactly that — "suspected, needs reproduction" — and make reproducing it the first step of the task. That is an honest entry; a confident one that turns out false costs a whole VAN to discover, or worse, gets "fixed" into a regression.

## Step 6: Update Memory Bank

In the task file set `**Status:** REFLECT complete`.

## Step 7: State Next Step

> **REFLECT complete.** Reflection saved to `memory-bank/reflection/reflection-[task_id].md`.
>
> Run `/mb-archive` to finalize task documentation.

---

**Usage:** `/mb-reflect`

## Related procedures

- `mb-archive` — [mb-archive](../mb-archive/SKILL.md)
- `mb-build` — [mb-build](../mb-build/SKILL.md)
- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)