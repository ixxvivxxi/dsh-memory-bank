# User flow of the Memory Bank panel

Recorded as a walk through the screen from the point of view of a person who opened the tab. Each step is "what I see",
"what is obvious to me", "what is missing". Source: real states from `memory-bank/.run/` and
`backlog.md` of three projects.

## Flow A — a task is already running, no blockers

1. I open the tab. I see the title, the "running" status, the route with the current stage highlighted.
2. **What is missing:** what exactly the agent is doing right now (which stage is *working*, not where it stands).
3. **What is missing:** how long it has been running and roughly when it will end — at least "started 14 min ago".
4. I want to continue the work — there is no command: the panel only looks.

## Flow B — a gate is open (the most important one)

1. I see «Нужно утвердить план» ("Plan approval needed"), the line «план записан в файле задачи» ("the plan is written in the task file"), the question, a comment field and
   the «Утвердить план» ("Approve plan") button. At acceptance, instead of it — «проверки пройдены · ревью принято, замечаний N»
   ("checks passed · review accepted, N notes") and «Принять работу» ("Accept the work"): the decision is made looking at the evidence, not recalling it.
2. I click «Утвердить план». The panel updates to the next stage.
3. **What is missing:** what will happen next. I clicked — and silence. The agent did not continue, because I said nothing
   in the chat. **This is the most confusing part of the flow.**
4. **What is missing:** how the previous decision ended (who approved it and when) — the decision history is not visible.

## Flow C — the run has finished (reworked)

1. First on the screen — «Задача завершена — вот что дальше» ("The task is finished — here is what's next") and the backlog. This block used to stand last,
   after the timeline, the checks and three paragraphs of lessons: on a closed task the text was the longest thing.
2. Below — the run card, dimmed, with the state line `✓ завершена за 3 мин` ("finished in 3 min").
3. Then I can pick a backlog item or start a task by name without leaving the chat.
4. **What is missing:** links to the task's archive/reflection — the only artifact of the result.

### What changed visually (task `ui-memory-bank`)

- **State is a line, not a pill.** `● идёт · Реализация · на стадии 7 мин` ("running · Implementation · at the stage for 7 min"),
  `⏸ нужно ваше решение · Утверждение плана` ("your decision is needed · Plan approval"), `✓ завершена за 3 мин` ("finished in 3 min"), `✕ отменена` ("cancelled"). The glyph, the word and
  the colour say the same thing, so the state reads both at a glance and in greyscale. The status pill
  stood in a row of equally grey ones (`task`, `уровень 2` ("level 2")) — you could not tell a running run from a
  closed one by it.
- **"Waiting for a decision" is the only thing that asks for action:** an accent bar on the left, the question on the same
  line, the buttons below. The state is taken **from the gate**, not from the status word.
- **The cross is in the top right corner** in any state: the header row lacked a CSS rule and
  the button fell into the column under the header. If a gate is open, the label says the gate will stay.
- **The timeline explains itself.** The summary «2 из 6 стадий с временем · 4 без времени» ("2 of 6 stages have a time · 4 have none") instead of eight lines
  of "0 s" with a tick at 0.6 %; a stage with no measured time is not drawn at all; the legend names only
  the colours that are actually on the chart.
- **The route is a caption under the state**, not a second status bar: ✓ instead of ✓ in a circle, the current stage
  highlighted with colour and "▸", future ones dimmed.

## Flow D — no run, but a backlog

1. I should see the list. (It existed, but was unreachable from C — the most frequent entry: I have just finished.)
2. I pick an item → a run starts.
3. **What is missing:** confirmation that this very item became the task — unless I re-read the title.

## Flow E — an error

1. I read the message. It is technical (`refused: no active run in /home/anton`).
2. **What is missing:** a "fix it" button — for example, "start a run".

---

## What follows from this (by priority)

| # | Hole | Why it hurts | Solution |
|---|---|---|---|
| 1 | After a gate decision the agent does not move | the person thinks the panel is broken | the gate button **wakes the agent** (`followup`) and the chat shows that the decision was taken |
| 2 | A finished task cannot be changed | the main entry "finished → taking the next one" | in the `finished` state show the backlog and "start a new one" |
| 3 | The decision history is not visible | it is unclear what has already been decided and by whom | a list of the latest decisions with `by` and a time |
| 4 | You cannot see that a stage is *working* | "running" next to the title does not mean action | a live stage with an indicator and the time since it started |
| 5 | No task artifacts | the result of the run is intangible | links to the reflection/archive, if the files exist |
| 6 | The errors are technical | the person does not understand what to do | human text + an action |

## What I will NOT do without agreement

- A "continue the run" button (forcing the agent through a stage on a click) — that is already an autonomous
  orchestrator, not a panel; and it changes the agent's role in the conversation.
- Automatic archiving on completion — the decision to commit stays with ARCHIVE and the person.