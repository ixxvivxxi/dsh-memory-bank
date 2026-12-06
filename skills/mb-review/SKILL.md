---
name: mb-review
description: "Review a finished BUILD with a separate reviewer agent and record a structured verdict: blocking vs notes, plan points checked against the real diff, and unfixed previous blockers on a re-review."
---

# REVIEW — An independent reviewer

You are entering REVIEW mode. The code is written and its checks are green. Now someone who did
**not** write it reads the diff and decides whether it may be accepted.

**Read `memory-bank/workflow.md` first** — the adapter supplies the memory filenames, the base
branch, the diff command and whether this project names a reviewer model. The runtime contract
lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

The verdict shape is fixed by `schemas/review.schema.json` in the Memory Bank plugin; the run
state is owned by `scripts/mb-run.py` and checked against `schemas/run.schema.json`.

## Why this stage exists

BUILD ends when the author's own tests pass. That is a statement about the author, not about the
code: the author's blind spot is exactly the part they never considered, and no amount of
re-reading by the same agent removes it. REVIEW is a different process with a different job —
find what is wrong, with no stake in the code being right.

The rule this stage enforces: **whoever wrote the code does not accept it.** A session agent that
reviews its own diff is not a reviewer; it is a second pass of the same opinion. When no separate
reviewer can be spawned (see § If no reviewer can be spawned), say so on the record — never
present self-review as independent review.

## Step 1: Confirm there is something to review

Run `scripts/mb-run.py status <project>` (the absolute project path). It prints the active run,
its stage and the open gate, if any.

- The run must be at `review` for a normal round, or the human must have asked for a review of
  an existing branch (`mb-run.py start <project> --title "<what is reviewed>" --mode review`). Otherwise direct the user to
  `/mb-build` first — reviewing an unfinished change produces remarks about code that is still
  being written.
- Read the task record and the plan from the task file (the adapter's **§ Memory files** names
  it). The reviewer needs: what the task asked for, what the plan promised, and the checklist
  points the diff must satisfy.
- Collect the diff against the base branch named in the adapter. Use the adapter's diff command.
  If the diff is empty, stop: there is nothing to review, and an empty diff that "passed review"
  is worse than no review.

## Step 2: Spawn the reviewer

Spawn a **separate subagent** with the runtime's subagent tool (`subagent`, or the equivalent
the harness exposes). Give it this whole prompt as its task:

- the task description and success criteria,
- the plan and its checklist,
- the adapter's review policy (what this project considers blocking),
- the project path, the base branch, and the instruction to read the diff itself,
- the output contract: **only** a JSON object matching `schemas/review.schema.json`.

The reviewer must be told, explicitly:

> You did not write this code and you have no stake in it being right. Do not modify files and do
> not run commands that change anything. Read the diff, then read the code around it: who calls
> the changed functions, where the changed types and statuses are used, what happens on error, on
> a repeat call, on two concurrent calls.

Choose the reviewer model the way the adapter's **§ Policies** says; otherwise use the runtime
default. Two rules hold everywhere:

1. **A different model than the implementer's is better, but a different process is the minimum.**
   Same model in a separate context still catches things the author's context was anchored away
   from. If only the same model is available, run it — and record `by: "<model> (same as author)"`
   so nobody mistakes it for independent.
2. **Never review your own turn.** If the runtime cannot spawn a subagent at all, go to § If no
   reviewer can be spawned.

### The risk checklist the reviewer must work through

Not every item applies to every change; the reviewer names, for each applicable one, *where in the
code it is handled* and *what could break it*. This list exists because the expensive defects live
at the seams, not in the happy path.

Skipping an item needs a reason, and "it does not apply" is a judgement, not a formality — say why the
change cannot reach it. Two rows may not be skipped silently: **Tests**, and **The verification itself**
whenever the task changed anything a user can reach.

| Risk | The question |
|---|---|
| **Invariants from the plan** | Each invariant the plan declared: where is it enforced, what can violate it? |
| **Money and credits** | Charged before or after the action? Refunded on failure? Double charge or double refund? Activated without payment? |
| **Statuses** | Every transition; stuck intermediate statuses; what the user sees in each. |
| **Failure mid-way** | Process dies between two writes — what is left in the database, who repairs it, transactions. |
| **Repeats and concurrency** | Repeated request, double click, retried background job, two workers on one row — idempotency, races. |
| **Permissions and data** | Access to someone else's rows, input validation, compatibility with old data and migrations. |
| **Specification drift** | Compared with the plan and success criteria: not done, done differently, or done beyond scope. |
| **Tests** | Missing or fake tests for the new behaviour — a test that would pass with the change reverted proves nothing. |
| **The verification itself** | Read what the task file records about *how* the screen was checked, not just that it was. Was the instrument the one BUILD Step 5.0's triage allows for that screen, or a convenient one? If the desktop was used, what was the stated reason, and does it survive one question — is the screen genuinely unreachable, or was the driver merely broken? Which interactive behaviours were named as unverified, and were any named at all? A task that says "проверено" without saying with what is not evidence. |
| **Security** | Injection, secrets in logs, missing authorization on a new route. |
| **Design parity** | When the plan named a design file and node IDs: does the implementation match that frame — layout, type, colour, copy? The evidence is two artifacts at the same width, not an impression ([mb-design](../mb-design/SKILL.md) Job B). A design difference the plan did not mention is `blocking` only if the adapter's **§ Дизайн / OpenPencil** says the design is the source of truth; otherwise it is a `note`. |

The `blocking` / `notes` split is the reviewer's main judgement:

- **`blocking`** — without fixing this the change cannot be accepted: it breaks behaviour, breaks an
  invariant, loses data, leaks data, or claims work it did not do.
- **`notes`** — optional improvements, risks, questions for the human. **Style and taste go here,
  never in blocking.**
- **`passed`** — one line per verified fact. A reviewer who verified an invariant correctly says so
  here, in one line, not in `notes`: the human reads `notes` as "what is still to do".

The reviewer must not report correctness in `notes`. "Previous remark fixed", "the invariant holds",
"tests cover this" are not remarks — they belong in `passed` or nowhere.

### The `plan` block is a check, not a formality

For each checklist point in the plan, the reviewer says `done` / `partial` / `missing` — judged
from the **code**, not from the checkbox. A ticked box is evidence that someone ticked a box; the
author may have marked work done that was not. A `partial` or `missing` point the change cannot
ship without is also a `blocking` item.

## Step 3: Record the verdict

Write the reviewer's JSON to a temporary file outside the repository, then:

```
scripts/mb-run.py review <project> --file /tmp/verdict.json --by "<reviewer name or model>"
```

The script validates the verdict against the schema and refuses a malformed one — that is
deliberate: a verdict the pipeline cannot read must be re-requested from the reviewer, not
converted into prose that then gets interpreted liberally.

Then:

- **`blocking` is non-empty** → the remark list goes back to the implementer. Do not answer any
  gate, do not advance the run. Report each blocking item with `file:line` and the message.
- **`blocking` is empty** → `scripts/mb-run.py done --stage review`. The run moves to its next
  stage: the acceptance gate for `task`/`epic`, REFLECT for `bug`, the end for `quick`.

### What the implementer may not do with a blocking remark

This is the most important rule of the round, and the one PurpleFlow's re-review exists to catch:

- A "fix" that **disables the check**, hides the behaviour behind a feature flag (especially one
  off by default), weakens a requirement, or rewrites the test to match the bug is **not a fix**.
  It is the same defect with better camouflage.
- If a remark cannot be fixed properly, or it contradicts the plan, the implementer says so
  plainly in the report and the human decides. Do not route around the reviewer.

## Step 4: Re-review — a continuation, not a new reading

When the implementer has fixed the blocking items, run Step 2 again with a **re-review prompt**
added. This is round 2+ and it has different rules, because a reviewer told to "review again from
scratch" either re-states old remarks or invents new ones to look thorough:

1. **Check each previous blocking remark first**: was it fixed *in substance*? A fix that disables
   the check, hides it behind a flag, or weakens the spec is not fixed — keep the remark with
   `origin: "unfixed"`. A genuine fix is one line in `passed`: `"Fixed: <what>"` — **not** in `notes`.
2. **Then look at the code the fix changed**: problems it introduced nearby are `origin: "from_fix"`.
3. **In code that already existed last round and raised nothing**, a new blocking remark needs a
   serious reason: data loss, a crash, a violated requirement, a security hole. Everything else
   found there now goes to `notes`.
4. **Do not repeat last round's optional notes** unless they became more important.

Pass the previous verdict (blocking and notes) and the implementer's report into the re-review
prompt. Record it with the same `mb-run.py review` command — the round number increments itself.

**Round limit.** After the adapter's stated number of review rounds (usually 2), a third round of
the same remarks means the plan was wrong, not the code. Stop and hand the decision to the human:
either approve with the remarks recorded as known debt, or send the task back to PLAN. Do not loop.

## If no reviewer can be spawned

Some runtimes expose no subagent tool. Then:

1. Say it in the response, in one line: `REVIEW: independent reviewer unavailable — self-review,
   not independent.`
2. Do the checklist anyway, against the diff, **deliberately looking for the mistakes you would
   make**, not for confirmation that the code is right. Read the diff as text, not from memory of
   writing it.
3. Record the verdict with `--by "self"`.
4. Add one line to the task record: the review was not independent. The human should weight it
   accordingly — and, for a risky change touching money, permissions or migrations, ask for a
   human review instead of accepting it.

This fallback is honest, not equivalent. It is written down so that a run cannot silently claim
it had an independent review it never had.

## Step 5: Report

Output:

> **REVIEW complete.** Round <n>, reviewer: <name>.
>
> - Blocking: <count> — <one line each, file:line>
> - Notes: <count>
> - Plan: <done>/<total> points verified in code
>
> **Next:** <either "implementer fixes the blocking items, then `/mb-review` again">
> <or "`/mb-reflect`" / "the acceptance gate" / "`/mb-archive`" as the route said>

---

**Usage:** `/mb-review` (usually not typed by hand — `/mb-build` and `/mb-go` route here)

## Related procedures

- `mb-build` — [mb-build](../mb-build/SKILL.md) — produces the diff this stage reads
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md) — runs after an approved review
- `mb-design` — [mb-design](../mb-design/SKILL.md) — Job B is the design-parity review item
- `mb-go` — [mb-go](../mb-go/SKILL.md) — drives the whole route for small tasks
- `mb-van` — [mb-van](../mb-van/SKILL.md) — the runtime contract