---
name: mb-go
description: "One entry point for a task: picks the mode, then runs the mb-* route autonomously up to the first decision that genuinely belongs to the user — no command per stage."
---

# GO — One command, the whole route

You are entering GO mode. The user described a task in one sentence. You decide how much process
it earns, then run it — stopping only where a human decision is actually required.

**Read `memory-bank/workflow.md` first** — the adapter supplies the memory filenames, the mode
limits (**§ Modes**), the review policy (**§ Review**), the check commands (**§ Checks**) and the
diff command. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## What GO is, and what it is not

GO is the same pipeline as running `/mb-van`, `/mb-plan`, `/mb-build`, `/mb-review`,
`/mb-reflect`, `/mb-archive` by hand — with two differences:

1. **It picks the mode itself** and does not ask which commands to type next.
2. **It stops at gates, not between stages** — and only where the run has them. When the project's
   adapter sets `autonomous: yes` ([workflow.md](../../memory-bank/workflow.md) § Modes is an example of
   one), the run was started with `--autonomous`, its route has no plan or acceptance gate, and the
   questions belong at VAN: ask them once, before implementation, in one list. During implementation,
   settle what can be settled and file the rest to the backlog; ask only when you cannot move, and
   always ask before driving the person's screen.

It is **not** `/mb-autopilot`. Autopilot works a queue of backlog items and never asks anything —
it decides or skips. GO works the one task the user just gave you and **does** ask, at the two (or
three) moments where the project's process says a human decides.

**Not for:** a batch of items (`/mb-autopilot`), a review of an existing branch without changes
(`mb-review` alone), or a read-only status question (`/mb-focus`).

## Usage

```
mb-go <task description>
mb-go --quick <task>      # the user already knows it is small; do not argue
mb-go <task> and carry it all the way to the archive   # see § If the user asks for no gates
```

## Step 0: Read the run state

`scripts/mb-run.py status <absolute project path>`

- **A run is active** → do not start another. Say where it stands and offer to continue it from
  its current stage instead. Overwriting an unfinished run loses the record of what already ran.
- **No active run** → continue to Step 1.

## Step 1: VAN — understand before classifying

Execute [mb-van](../mb-van/SKILL.md) with the task text: read the real code, read
`memory-bank/lessons.md`, check the backlog for a matching item, resolve blocking ambiguity per
VAN Step 2.6. Then choose the level (VAN Step 3) and the mode (VAN Step 4.5) and record them with
`mb-run.py start <project> --title "<the task in a few words>" --mode <mode> --level <n>`.

Do not skip VAN to "save time". The mode is the most consequential decision in the run, and it is
only as good as the code you have read: a task that looks like a `quick` typo and turns out to
touch a shared migration is exactly the kind of mistake a rushed classification produces.

If the task is ambiguous in a way VAN Step 2.6 says is **blocking** (two readings lead to different
files or screens), ask now — before any of the work. That is the cheapest question in the run.

## Step 2: PLAN — when the mode has one

For `bug`, `task`, `epic`, `refactor`: execute [mb-plan](../mb-plan/SKILL.md), including the
mandatory **Narrow check** line. Then:

- **`epic`** also runs [mb-creative](../mb-creative/SKILL.md) before the gate.
- **`quick`** has no plan. Go to Step 3.

## Step 3: GATE1 — only where the mode has it

`task` and `epic` stop here. Present, in one message:

> **The plan is ready.** <3–6 bullets: files touched, phases, the narrow check command>
>
> Approve — or what should change?

Record the gate with `mb-run.py gate --kind gate1 --question "..."` (or rely on `done` opening it)
and **stop**. Your turn ends.

Wait for the answer in the conversation. The user's answer is the decision:

- approve → `mb-run.py answer --choice approve`, continue to Step 4 in the **same** response chain;
- remarks → `mb-run.py answer --choice reject --note "<remarks>"`, revise the plan, re-open the
  gate with the revised plan. Do not start implementing on an unapproved plan.

`bug`, `refactor` and `quick` skip this gate and continue directly.

## Step 4: BUILD — the narrow loop

Execute [mb-build](../mb-build/SKILL.md) phase by phase, with the adapter's gates between phases,
running **only the narrow check** the plan named (never the full suite — BUILD Step 3 says why).

For a `bug`, the root-cause block in BUILD Step 2.5 is mandatory; a fix without a located cause is
a guess that happens to make the symptom disappear.

Record the full suite once at the end of implementation:

```
mb-run.py enter <project> --stage checks     # then run the full command from § Checks
mb-run.py check <project> --command "<the full suite command>"   # records the real result
mb-run.py done --stage checks
```

**A red check goes back to BUILD, not forward to review.** Fix the cause; a test adjusted to match
the bug is not a fix.

## Step 4a: DESKTOP — only with a yes

Visual verification belongs to implementation, not to acceptance: ask before the work goes to review, so
a defect found on the screen is still a BUILD remark rather than a rejection handed to the user.

Verification needs an instrument chosen **on purpose**; the triage is BUILD Step 5.0 and this step does not
restate it. It applies whenever the instrument is the desktop.

BUILD Step 5.0 also says what a green Playwright run does not cover and what that obliges. Do not summarise
it here and do not decide it for yourself — read it.

If the Host exposes `computer_*` tools and the task lands on the desktop — because the screen is unreachable
for the browser, or because the person took up the offer of checking interaction Playwright could not
assert — this is the point to use them, and **the point to ask**:

> The reason this needs the screen: <the browser cannot reach the screen — *what exactly* | Playwright does not cover
> these interactions — *which ones*>. Check it on the real screen — a screenshot and mouse and keyboard clicks?
> Data: <local copy | shared dev stand>. Do you allow it?

Driving the desktop and touching data that is not yours are **separate yeses**, and the target data is
named before the question, never after.

**The rules are BUILD Step 5 § "Desktop control" — read it there. Do not restate them from memory, and
treat this paragraph as a pointer, not a summary.** The one thing to carry here: in this repo the answer is
"ask", because the adapter does not grant the exception. If you believe an exception applies, prove it from
BUILD's own wording, not from a half-remembered version of it.

Asking is not a gate in the sense of Step 3 or Step 6 — do not open a run gate for it, and do not record a
decision. It is one line of conversation. A no does not vacate the check: record it **as a decision the
person took** — what was proposed, that it was declined — and let the route continue with that on the
record. "Skipped" is not a neutral outcome to reach for; it is what happens when the person said no.

## Step 5: REVIEW — someone else reads it

Execute [mb-review](../mb-review/SKILL.md): spawn the separate reviewer, record the verdict with
`mb-run.py review`.

- **Blocking remarks** → back to Step 4 with those remarks. The whole point is that the fixer and
  the judge are different processes; do not answer your own reviewer's remarks by explaining why
  they are wrong — either fix them or record the disagreement for the human at the gate.
- **Clean verdict** → `mb-run.py done --stage review`.

The round limit from the adapter's **§ Modes** (`review_rounds`) applies: past it, hand the
decision to the human instead of looping.

## Step 6: GATE2 — acceptance, where the mode has it

`task`, `epic` and `refactor` stop here. Present:

> **Ready for acceptance.** <what changed, in the user's terms — not the file list>
>
> <reviewer's notes, if any> · checks: <n>/<n> · diff: <n> files, +<x>/−<y>
>
> Accept — or what should change?

Record the gate and **stop.** On "accept" → `answer --choice approve`; on remarks →
`answer --choice reject --note "..."` and return to Step 4.

`bug` and `quick` have no acceptance gate: their route ends at REFLECT.

## Step 7: REFLECT — close the loop, always

`bug`, `task`, `epic`, `refactor` run [mb-reflect](../mb-reflect/SKILL.md), including Step 5a
(lessons). This is not optional bookkeeping: it is the step that makes the *next* run cheaper, and
it is the only reason the lessons file ever grows. Record lessons with `mb-run.py lesson`.

`quick` records a one-line note in the task record and skips the reflection document.

## Step 8: ARCHIVE — commit, then report

Run [mb-archive](../mb-archive/SKILL.md). It commits locally and never pushes. Its own gates —
changelog target, backlog closing, living docs — apply unchanged.

Then `mb-run.py finish` and report:

```
GO — <task title>  · mode: <mode>, level <N>

What was done: <1–3 sentences in plain language>
Checks: <N/N> passed (<command>)
Review: <approved, notes: N> | <self-review — no independent review was run>
Lessons: <new project rules, if any>

Commit: <sha> — <subject>   (not pushed)

Next: <what is left, if anything is left>
```

## If the user asks for no gates

"and carry it all the way to the archive" (or `mb-autopilot`-style phrasing for a single task) removes the
**prompts**, not the **rules**. Still: choose the mode honestly, still run the review, still record
gates — but record them as `answer --by agent` with the decision you made and why, so the timeline
shows an agent's decision rather than an approval nobody gave.

The standing guardrails from VAN Step 2.6 still stop the run: anything needing `push`, a
destructive git operation, a paused/gated policy from the adapter, or a change to shared/production
data. Those are not "decisions with a safe default" — they end the run with a clear explanation.

## Stop conditions

Stop and report, rather than improvising, when:

- checks stay red after the mode's attempt limit (`mb-run.py` will block the run itself);
- the reviewer's remarks cannot be fixed without changing the plan;
- the change turns out to need work the task never mentioned (a migration, another service);
- required evidence is unavailable (no database, no browser, no permissions).

Say what is blocked and what the options are. Half-finished work reported as finished is the
failure mode this whole pipeline exists to prevent.

---

**Usage:** `/mb-go <task description>`

## Related procedures

- `mb-van` — [mb-van](../mb-van/SKILL.md) — Step 1 and the runtime contract
- `mb-plan` — [mb-plan](../mb-plan/SKILL.md) — Step 2
- `mb-creative` — [mb-creative](../mb-creative/SKILL.md) — Step 2 for `epic`
- `mb-build` — [mb-build](../mb-build/SKILL.md) — Step 4
- `mb-review` — [mb-review](../mb-review/SKILL.md) — Step 5
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md) — Step 7
- `mb-archive` — [mb-archive](../mb-archive/SKILL.md) — Step 8
- `mb-autopilot` — [mb-autopilot](../mb-autopilot/SKILL.md) — the queue version, never asks