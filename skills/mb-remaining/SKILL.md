---
name: mb-remaining
description: "Read-only full inventory of everything still open across every tracked source — client queues, phases, tech debt, ideas and on-hold work. Use for 'что осталось' / 'what's left'."
---

# REMAINING — Everything still open

You are answering exactly one question: **what work is not yet done, across every tracked source.** Read-only — never modify `memory-bank/` or any project queue document.

**Read `memory-bank/workflow.md` first** — its **§ Queues** lists this project's outstanding-work sources beyond `backlog.md` (a client task file, a migration/phase plan, a roadmap). Read those; do not assume filenames from another project.

Never trim or summarize the list down for length — the user wants the complete outstanding picture, not a size-scaled excerpt (that is `/mb-focus`). Never include anything already done or closed: no completed items, no history, no "done on…" notes.

This is distinct from `/mb-focus` (single next-pick recommendation with a trimmed backlog) and from `/mb-van`'s no-argument dump (`backlog.md` only). Use this when the user wants the full remaining-work inventory.

## Step 1: Read sources

- Every document the adapter's **§ Queues** names as an outstanding-work source
- `memory-bank/backlog.md` — `## Tech Debt`, `## Feature Ideas`, any named module queues, and any `## On Hold — *` sections (everything up to `## Closed`)
- The task file's Active Task section, in case work is already mid-flight

Where two sources overlap and disagree, prefer the one carrying the detailed completion record over a bare checkbox — but report the discrepancy rather than silently picking.

## Step 2: Build the list — open items only

Skip every `[x]` checkbox and everything under `## Closed` entirely. Do not mention what is done, not even in passing ("X is done, Y is left"). If the user wants status of completed work, that is a different question.

Apply the same done-detection as [mb-focus](../mb-focus/SKILL.md) Step 2 for queue items: an inline ✅ marker **or** a row in Recently Completed means done, even if the summary line looks open.

Group open items into:

1. **Активная задача** (only if Active Task is not empty) — id, level, status.
2. **Заблокировано на клиенте / внешнем ответе** — items whose own text names a blocker. One line each: id — what is blocking it, in plain terms (not just "TBD": say what is actually missing).
3. **Отложено по решению пользователя** — items explicitly deferred by the user's own prior instruction. Distinguish this from blocked: "I don't want this now" is not "I can't do this without info".
4. **Открытые вопросы** — the literal question list, merged across sources and de-duplicated.
5. **Tech Debt** — every open `TD-NNN`, id + one-line description. Full list, no cap.
6. **Feature Ideas** — every open `FI-NNN`, same treatment.
7. **Module queues** — per queue, the open items in order, with progress.
8. **On Hold** sections — listed separately at the end, with a one-line reminder of why they are set aside and that they are not picked up without an explicit ask.

Omit a group that has no open items rather than printing an empty heading.

## Step 3: Output format

Plain grouped lists, terse one-liners, no completed-work narration, no size trimming.

**Every ID carries a plain-language clause** — the same bar [mb-focus](../mb-focus/SKILL.md) sets. A list of bare keys is not an answer even when it is complete.

End with a short prompt for what to pick up next. Do not recommend one over another — that is `/mb-focus`'s job when asked; just ask which bucket.

---

**Usage:** `/mb-remaining`, or ask "что осталось" / "what's left" in chat.

## Related procedures

- `mb-focus` — [mb-focus](../mb-focus/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)