---
name: mb-archive
description: "Archive the completed task, harvest tech debt and feature ideas, update living docs, commit the task's work locally and reset operational memory."
---

# ARCHIVE — Task Archiving

You are entering ARCHIVE mode. Create archive documentation, commit the task's work, and reset operational memory for the next task.

**Read `memory-bank/workflow.md` first** — the adapter supplies memory filenames, the commit-scope policy, the version mechanism, the changelog target and which documents count as living documentation. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## Step 1: Verify Prerequisites

Read the task file. Confirm BUILD is complete and the reflection document exists. If reflection is missing, direct the user to `/mb-reflect` first.

## Step 2: Read All Task Documentation

The task file, the reflection document, the project's progress/status document if the adapter lists one, the task's creative documents, and `memory-bank/backlog.md` (to append to, not overwrite).

## Step 3: Harvest Tech Debt and Feature Ideas

From the reflection's `Technical Improvements / Follow-ups` and `Next Steps`, extract items explicitly deferred or noticed as potential improvements.

Categorize:
- **Tech Debt** — code that works but violates current conventions, shortcuts taken under time pressure, known structural issues
- **Feature Idea** — UX improvement, new endpoint or capability noticed during implementation, not required by the task

**A new duplicate is debt you just created, and it is filed here, before anything else.** If the task added a
file that overlaps an existing one — the same concern implemented twice, a copy that differs in one behaviour,
a second way to format/label/empty-state something — that is a `TD`, recorded now with both paths named:

```
- **TD-NNN** — <what is duplicated>. The existing `<file>` and the new `<file>` solve the same problem
  differently: <where they diverge>. Consolidate into one through <a parameter | slot | callback>.
  _Discovered: <task-id> · <date>_
```

Do not leave a freshly forked primitive unrecorded because "it works" — it works until the two copies drift,
and by then nobody remembers which one is canonical. Naming both paths at the moment of creation is what makes
the item fixable later.

**Update `memory-bank/backlog.md`:**
- Append new TD items under `## Tech Debt` with a unique `TD-NNN` ID (increment from the last existing one)
- Append new ideas under `## Feature Ideas` with `FI-NNN`
- Entry format:
  ```
  - **TD-NNN** — [description]. [Context if needed.]
    _Discovered: [task-id] · [date]_
    _Candidate command: `/mb-van [route-or-description]`_ (if obvious)
  ```
- **Check existing IDs across the whole file before adding.** Do not duplicate.

### Closing an item that this task resolved

**Move** it to `## Closed`, do not copy it. Paste the full record under `## Closed`, **then delete the item from its open section**. Leaving the original in place is what produces a backlog that reads as open while being closed — `mb-focus` then has to guess from a marker instead of the section itself.

| Where the item lives | What to leave behind |
|---|---|
| A named module queue (`## <Module> — phased queue`, …) | The line stays, with its ✅ marker, **without** the task body — the queue is read as "what is left", so the marker is the signal |
| `## Tech Debt` / `## Feature Ideas` | Nothing — remove the item outright |

Before removing, check that `## Closed` really carries the whole record. When the closed entry is *shorter* than the open one, the open one usually holds a detail the closed one dropped — merge it in first, then delete. Rewrite the queue line to a pointer; do not paraphrase the body (condensing entries by sentence-splitting mangles them).

The queue pointer is exactly this, one line, nothing else:

```
- **BK-07** — ✅ Done (`bk-07-some-task-id`, 2026-07-16) — see `## Closed`.
```

The bracket holds **however the item was closed**, not necessarily a task id — an audit may close an item by confirming it was already fixed, a hotfix by commit. All are valid:

```
- **BK-03** — ✅ Done (commit `79cbf55a`, 2026-07-17) — see `## Closed`.
- **BK-12** — ✅ Done (user-confirmed 2026-07-20) — see `## Closed`.
```

Write the language the rest of the file uses, and keep the title out of the pointer — its job is to send the reader to `## Closed`, not to summarise.

An entry that is done but has no twin under `## Closed` is **not** a duplicate — it is the queue's own history. Leave it alone. `## Closed` + pointer will always share the ID, so "appears in both sections" is normal for queues and must not be read as a defect.

**Verify mechanically, not by re-reading.** Run `python3 <plugin>/scripts/check-backlog.py <project-root>`
after editing the backlog: it reports done items left in an open section, missing `## Closed` twins, queue
lines that still carry a body instead of a pointer, and duplicate records. Prose alone did not hold — one
project accumulated 93 such violations while this rule was already written here.

**Test a new rule against the real data before trusting it.** A pointer template written as `(task-id, date)` looks correct and still flags legitimately commit-closed entries as violations. A rule that does not cover the cases already in the file will either be ignored or, worse, get correct entries "fixed". When the rule and the data disagree, check which one is wrong before editing either.

---

## Step 3.5: Update living documentation

Archives describe what a task did **once**. The project also needs documents that stay true as the code moves — and those rot silently unless every task that changes their subject updates them. Do this **before** the archive document, so the archive links to the current state rather than a stale page.

### Which documents are living

The adapter's **§ Living documentation** names them. The general shape:

| Kind of document | Owns | Update when |
|---|---|---|
| Domain rules (`domain-*.md`, subsystem docs) | Business rules: how entities relate, what a field means, why a calculation yields its number | A rule, default, identifier or calculation changes |
| Structural maps (`module-*.md`, architecture docs) | Routes, components, endpoints of an area | One is added, renamed or removed |
| `AGENTS.md` (root and nested) | Conventions and traps that cost someone real time | A new trap is found, or a rule changes |
| Test-coverage source of truth (e.g. an e2e scenario index) | What the suite actually covers | A scenario is added or changed |
| API contract docs | Endpoints and response shapes | The contract changed |

`archive/`, `reflection/` and the progress document are **history** — append, never rewrite.

### Procedure

1. **Find the owners.** From the task's changed files, name the documents whose subject moved. Grep the Memory Bank and docs for the entity/component names the task touched, rather than guessing from the title.
2. **Read before writing.** An outdated document is worse than a missing one: it will be trusted. Read the current text, then correct the stale sentences in place.
3. **Write facts the code proves.** Every rule, id and path you document must exist right now. Where a check is cheap, run it rather than describing what the task intended.
4. **Keep the reader in mind.** Two audiences need the same page: a person who must understand the rule, and an agent that must not re-derive it from code. Prefer a table of rules and a worked example over prose.
5. **Record the friction, not the changelog.** A lesson belongs in the doc when it prevents a repeat mistake. What the task changed belongs in the archive and changelog.
6. **Delete or fix stale terminology.** Renamed entities and removed features must not survive in a living doc. Grep for the old names before finishing.
7. **Note it.** List every touched document under `## Documentation` in the archive entry, one line each.

If no living document covers what the task changed and the rule is worth keeping, create one following the adapter's naming convention — a task-level insight that only lives in the archive is effectively lost.

---

## Step 4: Create Archive Document

Create `memory-bank/archive/archive-[task_id].md`:

```markdown
# TASK ARCHIVE: [Task Name]

## Metadata
- **Task ID:** [task-id]
- **Completed:** [date]
- **Complexity:** Level [N] — [Type]

## Summary
[1–3 sentences]

## Requirements
[What the task needed to accomplish — from the original description]

## Implementation

### Changes Made
[Files modified / created / deleted, with a brief description of each change]

### Architecture Decisions
[Key decisions, especially from creative phase — or "N/A" for Level 1–2]

### Testing
- [suite]: [X/Y pass — command, date, environment]
- Manual verification: [what was checked, or explicitly skipped]

## Documentation
[Living documents this task updated, one line each — or "None". If some should have been
updated but were not, say so and why.]

## Lessons Learned
[From the reflection document]

## Tech Debt & Follow-ups Added to Backlog
[TD-NNN / FI-NNN IDs added in this archive. "None" if nothing new.]

## References
- Reflection: [`reflection/reflection-[task_id].md`](reflection/reflection-[task_id].md)
- Creative: [`creative/creative-[name].md`](creative/creative-[name].md) *(if applicable)*
```

## Step 5: Reset Operational Memory

**Task file** — clear the Active Task section, add a row to Recently Completed:

```markdown
## Active Task

*(none — use `/mb-van` to start the next task)*

---

## Recently Completed

| Task ID | Completed | Archive |
|---------|-----------|---------|
| `[task-id]` | [date] | [`archive/archive-[task_id].md`](archive/archive-[task_id].md) |
```

Keep only the adapter's stated number of recent rows (typically 5–10), each just ID/date/link. Older detailed entries stay preserved in history with a link — never deleted.

**Current-context file** — reset to task `*(none)*`, empty focus, `Ready for next task — use /mb-van`, plus one sentence worth carrying into the next session.

**Progress/status document** (if the adapter lists one) — prepend a completed-task summary block, keeping existing history.

Reset only the **completed active task**. Unrelated WIP notes elsewhere in the file are not yours to clear.

## Step 6: Git Commit

**BLOCKING — commit everything the task produced.** Every successful `/mb-archive` MUST leave the task's work committed locally. Ending an archive with the implementation still uncommitted is a failure of the procedure, not a completed archive. Do **not** `git push` unless the user explicitly asks.

1. **Inventory the task's own work.** Run `git status` and `git diff` and build an explicit list of every file the task created, modified or deleted: implementation, converted/renamed files, tests, fixtures, translations, changelog, docs, design specs, plus the Memory Bank archive/reflection/progress/task/context/backlog updates. Include files the task touched that also carry older uncommitted work — stage those too when the task legitimately changed them; a file does not have to be "clean history" to belong to the task.
2. **Commit the task, do not cherry-pick a subset of it.** "Task files only" means *this task* — not "only the files that look newest". If a shared component, helper, style, translation or fixture was changed because of this task, it is part of the commit.
3. **Leave foreign work alone.** Anything genuinely belonging to another unfinished task or to the user's own WIP stays unstaged and is reported by path in the completion block — never silently swept in with `git add -A` / `git add .`. When ownership is ambiguous, prefer committing it **with** the archive and naming it explicitly over leaving the task half-committed.
4. **Respect the version mechanism.** Read the repository's commit hook and version script if present; let the existing hook bump the version. Do not invent a bump subagent, bump manually, or double-bump. Preserve any major-version guard.
5. **Never stage secrets** (`.env`, credentials, tokens, auth state, local logs).
6. **Commit with Conventional Commits** via HEREDOC, using the scope policy from the adapter's **§ Policies** (allowed scopes, or no scope at all):
   - Subject describes the **completed task**, not "archive memory bank"
   - Short body listing the user-visible change and, when relevant, harvested TD/FI IDs
7. **Verify after committing:** `git status` and `git log -1 --stat`. Confirm every file from step 1 is in the commit. If something the task needs is missing, amend — the archive is not complete until the task's work is fully committed.
8. **If several independent commits fit the task better**, make them in order, each Conventional Commits styled. One commit is the default; never fewer than the whole.
9. Do not bypass hooks or change git config.
10. Report: short hash + subject, number of files committed, and the exact paths of leftover unrelated changes.

Only skip the commit when the task's work is **already fully committed** before archive (verify with `git status`/`git log`) — say so explicitly. Never create an empty commit.

## Step 7: Confirm Completion + Hand Off to `/mb-focus`

After the commit (or a confirmed skip), print the completion block:

```
ARCHIVE complete. Task `[task-id]` archived.
Commit: `[short-hash]` [subject] — [N] files
Leftover unrelated changes: [none | list of paths]
```

Then load/read **mb-focus**, execute it, and continue — it reads the now-reset memory and prints the current focus plus a recommendation. Do not duplicate that logic here; `mb-focus` is also invokable standalone, so it stays in one place.

**The completion block is not the whole answer.** The final user-facing output is the completion block followed by the **task list followed by ONE recommendation** from `mb-focus`. Printing only the completion block, linking to the backlog, or loading `mb-focus` without printing its list is **not a completed handoff**. An unfinished or blocked item in a project queue does not suppress the rest of the list.

---

**Usage:** `/mb-archive`

## Related procedures

- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)
- `mb-focus` — [mb-focus](../mb-focus/SKILL.md)
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)