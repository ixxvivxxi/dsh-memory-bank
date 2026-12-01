---
name: mb-focus
description: "Read-only: what is currently in focus and one self-contained recommendation for what to pick up next. Standalone, and the final step of /mb-archive."
---

# FOCUS — What's Current, What's Next

You are answering one question: **what is currently in focus, and what should be picked up next.** Read-only — do not modify `memory-bank/` or any code. Called standalone any time, and automatically as the final step of `/mb-archive`.

**Read `memory-bank/workflow.md` first** — the adapter names the memory files, the backlog ID schemes and any named module queues. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## Step 1: Active task (highest priority)

Read the task file's **Active Task** section.

If it shows a real task (not the `*(none)*` placeholder) — that task **is** the current focus. Output just this and **stop**; do not check queues or backlog, the user is already mid-task:

```
В ФОКУСЕ: `[task-id]` — Level [N], статус: [Status]

Следующий шаг: `/mb-[plan|creative|build|reflect|archive]`
```

Map status → next command the same way each skill's own "State Next Step" does: `VAN complete` → `/mb-plan` (or `/mb-feature` per routing), `PLAN complete` → `/mb-build`, or `/mb-creative` if creative phases were flagged, `BUILD complete` → `/mb-reflect`, `REFLECT complete` → `/mb-archive`.

## Step 2: Project queues (if no active task)

The adapter's **§ Queues** names this project's outstanding-work sources. Two kinds, both handled here:

### 2a. External task/phase queues

If the adapter names queue documents outside `backlog.md` (a client task list, a phase/migration plan, a roadmap), read them and collect their open items **before** the general backlog. The adapter states the ordering and dedup rules; apply them:

- Collect open items in the order the adapter prescribes (batch order, phase order, priority).
- **Cross-check duplicate IDs across sources.** Where the same work appears under two identifiers, or a checkbox disagrees with a detailed completion note, trust the fuller record — do not list completed work because of a stale checkbox, and do not list the same work twice.
- Detect genuine work-in-progress markers (not the status legend). Give WIP priority in the recommendation, but never start or resume it automatically.
- **Mark each blocker explicitly** on its own line — missing client text/assets, access, approval, dependency. A blocked item does **not** hide the rest of the queue.
- Surface open, unblocked high-priority work with its priority.

Continue to Step 3 even when a client or phase item is open or blocked. When such queues exist, the output list must include them as their own group — the general backlog alone is not the full picture.

### 2b. Named module queues inside backlog.md

Read `memory-bank/backlog.md`. Look for **named phased/priority-queue sections** — headers like `## <Module> — phased queue`. These differ from the generic `## Tech Debt` / `## Feature Ideas`: they track a numbered sequence the user explicitly asked to work through **in order**.

For each such section, scan top to bottom for the first still-open item.

**Checking whether an item is done — the backlog line alone is not reliable.** Some queue entries never get their `✅ Done` marker filled in even after the task is archived. Check BOTH signals and treat the item as done if **either** fires:

1. **Inline marker** — anywhere in the item's block (from its `- **ID** — …` line to the next `- **`-prefixed line or the section boundary; the marker is often several lines in, not on the first), there is `✅ Done` / `✅ Closed` or a similar completion note.
2. **The task file's Recently Completed table** — grep it for the item's ID appearing in a row's task-id or parenthetical description. This is the more authoritative source (every archived task gets a row) — trust it over a stale backlog line.

Only conclude an item is genuinely open when neither signal fires.

- **One section has an open item** — that module is the focus:
  ```
  В ФОКУСЕ: [Module name] — [X/Y] сделано

  Следующий по очереди: `[ID]` — [one-line description; if the backlog line is terse, read the
  linked roadmap document for the fuller description before writing this]

  Взять в работу — `/mb-van [ID]`
  ```
- **Multiple sections have open items** — show each (name + progress + next ID), then recommend ONE using Step 3's rubric with the **full recommendation block**, not a one-line pick.
- **Every named section is done, or none exist** — fall through to Step 3.

## Step 3: Open task list

Read `## Tech Debt` / `## Feature Ideas` **regardless of whether external or module queues have open items**. Exclude `## Closed`, explicitly completed/won't-do entries and cancelled tasks. Keep any `## On Hold` section separate: never recommend paused work or silently resume cancelled research.

**Scale the listing to size — unless the adapter demands the full list:**
- **≤ ~15 open items total** — list every one, ID + one-line description, grouped by category.
- **> ~15 open items** — show total counts, then only the **5–8 most recently added** per category (highest IDs), and point to the file for the rest.
- If the adapter's **§ Queues** requires an untrimmed list (a project whose open work must always be shown in full), print every open item instead of scaling down. The list may be compact; it may not be absent.

**Print the list before the recommendation.** Include a group for each source that has open items — external client/phase queues from Step 2a, module queues from 2b, Tech Debt, Feature Ideas — plus a separate On Hold line with a link when held work exists.

- One concrete line per ID: which page/component/process changes and what actually needs doing. State blockers on that same line.
- Do not collapse different IDs into a vague shared category, and do not replace the list with counts, a link, or only the recommended item.
- For an empty category say "none". Deduplicate by ID/work across sources; link the source files rather than repeating historical completion notes.

**Recommend ONE item**, separately from the list. Weigh:
1. Actual WIP, visible bugs and blockers over cosmetic/deferred polish.
2. The project's own queue order and priority as the adapter defines it; if the natural next item is blocked, explain what is missing and suggest an available alternative.
3. Items adjacent to whatever was worked on most recently — context is warm, cheap to start — over unrelated ones, when impact is comparable.
4. Low-effort/high-clarity items over ones needing fresh investigation, when impact is comparable.

### The recommendation must be self-contained

The user should understand the proposal without opening the backlog or remembering a previous session. An ID plus one abstract sentence is not enough. The list line is an index; the recommendation is a short decision brief.

Required shape — every line carries information the user does not already have; do not drop lines or collapse them into one sentence:

Write the labels in the user's language; the fields themselves are required in every project:

```
Recommendation:  TD-XXX — <plain-language title, not a technical label>

Context:         <what is wrong now, what the user reports or what silently fails;
                  environment and date/status of the observation>
Why now:         <what it blocks right now — what breaks / cannot be verified / keeps accumulating>
Proposed work:   <2–4 concrete steps: files, commands, expected result; distinguish diagnosis
                  from an already-justified fix>
Expected result: <observable outcome and how we will know the task is done>
Effort:          <roughly: a couple of files / half a day / needs a decision on X>
Limits / unknowns: <what is unconfirmed, blockers, excluded work, required approvals>
Not picked:      <runner-up> — <one line, why not that one>
```

Rules for the block:
- **Name the symptom, not the ID.** "Семь файлов не проверяются типами" reads; "TD-296" does not.
- **Never repeat the backlog line verbatim** — the user can already see it above. Explain it.
- **Read the candidate's full entry and relevant linked notes before recommending it.** Follow only the links needed to understand the proposal; do not turn FOCUS into a repository audit, live diagnosis or test run. If context is insufficient, say what is missing instead of guessing.
- **State the evidence status:** current confirmed defect, historical observation not rechecked, unverified risk, or optional improvement. Include the recorded environment/date. Do not present an old local observation as a current production outage, or a coverage gap as broken product behaviour.
- **Explain technical shorthand** in the user's terms (HTTP 403 means access is denied).
- For historical or uncertain defects, recommend rechecking first; if not reproduced, allow closing with evidence and no code changes.
- **Justify priority in user value, actual blockers and alternatives** — not generic phrases like "improve reliability" or "context is fresh" alone. Do not recommend extra architecture without an established need; acknowledge when the existing feature may already satisfy the request.
- **Do not invent** affected users, URLs, causes, severity, estimates or evidence. Put unresolved details in Limits / unknowns.
- If two candidates are genuinely close, say so in "Not picked" instead of hiding it.

```
OPEN TASKS

Client / phase tasks ([N]):     ← only when the adapter defines such queues
  PM-NN    <what actually changes>. [Blocker / WIP / priority, if any.]
  Phase N.M <what actually changes>.

Tech Debt ([N]):
  TD-XXX   <plain-language title> — <one line, what is wrong>. [Blocker, if any.]

Feature Ideas ([M]):
  FI-XXX   <what capability it adds>. [Dependency, if any.]

On Hold: [separate summary with a link; not available for automatic pickup]

Recommendation: TD-XXX — <title>
[the block above]

Pick it up — `/mb-van TD-XXX`, choose another from the list, or start something new.
```

When the list was scaled down for size, say so and point to `memory-bank/backlog.md` for the rest.

**Worked example of sufficient context** (a historical observation, not a fresh diagnosis):

> **TD-082 — проверить недоступные фотографии врачей на локальном сайте.**
> **Context:** при локальной проверке 14 ноября три запроса к портретам возвращали HTTP 403 (доступ
> запрещён); это могло оставлять карточки без фото. Сейчас повторяемость не проверена, проблема на
> production не подтверждена.
> **Proposed work:** сначала повторить запросы к проблемным изображениям; если отказ сохранился,
> проверить права, ссылку public/storage и доступ веб-сервера. Сами фотографии и записи БД не менять.
> **Expected result:** либо портреты доступны и отображаются, либо зафиксировано, что старый сбой больше
> не воспроизводится и исправление не требуется.
> **Why now:** это потенциально заметный посетителям дефект, тогда как другой блок пока ждёт текст и
> телефон клиента.
> **Limits / unknowns:** это диагностика локального окружения, не разрешение менять production; текущая
> причина ещё неизвестна.
> **Next step:** `/mb-van TD-082`.

The example illustrates the amount of context, not a preferred ID: choose the recommendation from the
current queue and evidence each time.

### Every ID carries context — no bare identifiers anywhere in the output

An ID is a lookup key, not a description. The user has not memorized the backlog and will not go read it to understand a list of keys: a line reading `TD-343 (разные браузеры в тестах)` says nothing about whether that matters, what breaks, or what they would be agreeing to.

This applies to **every** place an ID appears in this skill's output — the recent list, queue lines, the recommendation, a runner-up, and any inline mention in prose. The full block is required only for the recommended item; everywhere else a single plain-language clause is enough — but it is **never** optional:

- ✗ `TD-285`, `TD-285 (CSS-класс)`, `TD-170 и TD-180 (помечены в бэклоге)`
- ✓ `TD-285 — тест полугода падал из-за переименованного браузером CSS-значения; вёрстка была цела`
- ✓ `TD-170 — на шахматке нет карточки с деталями брони при наведении`

Rules for these short lines:
- **Say what is wrong in the user's terms**, not the implementation's.
- **If the item needs a decision, say so in the same line** — the user must be able to triage without opening a single entry.
- **Describe why it matters**, not just what the code does — one clause is enough, silence is not.
- When several related IDs are mentioned together, give each its own clause; never collapse them into "помечены в бэклоге".

A recommendation is not authorization for schema changes, deployments, paid services or paused work. Preserve approval gates. Never start the suggested task automatically.

If the backlog is entirely empty: "Бэклог пуст. Используй `/mb-van`, чтобы начать что-то новое." If ordinary categories are empty but held work exists, say so and mention the held work separately — only say "backlog is clear" when there is no open **or** held work.

## ARCHIVE handoff

When called by `/mb-archive`, the final user-facing answer contains the archive completion/commit block **followed by the task list and one recommendation**. Loading this skill or reading the files without printing the list does **not** complete the handoff. Do not let the archive completion block suppress this output.

## Notes

- This is the **only unprompted place** the backlog gets dumped. When the user later asks "что осталось" as a normal question about *everything* still open across sources, that is `mb-remaining` — full inventory including the detailed held-work list. `mb-remaining` is not the only way to see ordinary open tasks.
- Never write to `memory-bank/` from this skill — it only reads and reports. Harvesting is `/mb-archive`'s job.

---

**Usage:** `/mb-focus`

## Related procedures

- `mb-archive` — [mb-archive](../mb-archive/SKILL.md)
- `mb-remaining` — [mb-remaining](../mb-remaining/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)