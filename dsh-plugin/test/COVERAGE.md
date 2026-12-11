# What the plugin's tests cover

Two groups, both driving real code: `scripts/test-all.sh`, or separately
`python3 scripts/test-mb-run.py` and `cd dsh-plugin && node --test test/*.test.mjs`.

The tests check the **contract**, not the implementation: the command the button sends; the route's
answer; the fact that the agent really gets a turn. That is why they catch exactly the defects that
have already happened — a wrong `cwd`, a forbidden `source.kind`, a refusal without an exit code.

## Covered

### The state machine (`scripts/test-mb-run.py`, 47)

The route per mode (among others: `quick` opens no gate at all, `task` opens `gate1`,
`refactor` keeps acceptance and has no plan), the plan gate blocks implementation, "Checks" does not close without
a green run, the attempt limit and its lifting by a person, the review verdict blocks the transition,
a malformed verdict is rejected, two active runs are not allowed, a gate is not answered twice.

### Host (`dsh-plugin/test/host.test.mjs`, 61)

| Area | What is checked |
|---|---|
| The status route | a project with no run returns the backlog; an active run with its route and gate; `active=1` hides a finished one; a broken file lands in `problems`; a file of a newer format version is not guessed |
| Reading the backlog | the entry grammar matches `check-backlog.py`; a closed section is skipped; a done item is skipped; a deferred one is marked but visible; markdown is cleaned into prose; a missing file is an empty list |
| Starting a task | an empty `/start` asks for a title and creates nothing; **a negative `--level` is rejected** in any spelling (at the end, at the start, `--level=-1`) without a run file and without waking the agent; the mode and level come from the start line (`start TD-7 --mode quick --level 1` creates `quick`, starts at `build` and does not drag the flags into the title), without flags it stays `task`/`2`; the run is created **in the conversation's project**, takes its name from the entry, and the agent is woken; `source.kind` is not `plugin`; a second run is rejected with the name of the one that holds it; a deferred item does not start; with no agent — an honest refusal; **the message goes through `adoptSessionEvent` + `foldSurface` of the installed DSH**, not just a field check; **the chat gets the name `<ID> <description>`**, and a refused start does not touch the name; a long name fits into 80 bytes with an ellipsis; the start also works in a Host without `sessionTitle`; **working an item again through `/start <ID> --reopen`** starts a run and keeps the previous record alongside; **the `mb_run` tool advances the run** — `start` and `done` go through the same argument order as the command line |
| Gate decisions | the decision is recorded `by: user`, the agent gets a turn, the transition to the next stage; with no gate — a refusal |
| "What is this task" | the agent gets the entry text and the ID; an unknown ID does not wake the agent |
| Finishing and the grammar | `finish` cancels the run; an unknown verb — usage |
| The model's tools | the mandatory `output` is declared; `mb_status` reads the project from the session; `mb_run` returns a refusal with its reason; an unknown action is rejected |

### Client (`dsh-plugin/test/client.test.mjs`, 87)

The tab type, the body and the composer strip are registered in the right slots; `remote.commands`
and `locale` are declared in `inject`; **the language choice is a real control**: the page renders
`renderLanguageRow` (asserted from the source, because a static render stops at the loading state),
the active choice is marked and disabled, all three are locked when the value comes from the plugin
config, and `localeTag` follows the same language so the dates match the text; a finished run — a card with a cross and no extra
button; **the cross sits in the header row in any state** (both the CSS rule
and the element, otherwise the markup is there but the button still falls under the header); **the state is a
`data-state` line with a glyph and a verb**, and it is taken **from the gate, not from the status
word**: a run with `status: running` and an open gate shows "your decision is
needed"; a finished run is dimmed and **puts "what's next" before the card and before the
lessons**; **a stage with no measured time draws no bar**, and the summary says
how many such stages there are; the legend names only the colours that are actually on the chart;
a cancelled run is shown as cancelled, and a run that hit the attempt limit — as blocked;
an open gate shows the question and both buttons and does **not** show the backlog;
the "reported rather than run" result is labelled in the panel, and a manual report (`checks.manual`) is labelled as declared-by-hand rather than as unproven; the panel scrolls itself and no region starts a second scroll; the styles are really attached to the document; the empty state lists the backlog and marks deferred items; a project with no backlog keeps
the title field; an unknown session says so rather than guessing the directory; the card
shows the whole record and offers a way out on a refusal; **a run names the next stage and offers "Continue → <stage>", which wakes the agent with that stage — the button is absent when the run is finished and when a gate is open**; **a running run has actions at the bottom of the card**
(«Возобновить стадию» ("Resume the stage"), «Перечитать» ("Re-read")), while the decision block stands above and the buttons are named
by the action («Утвердить план» ("Approve plan") / «Принять работу» ("Accept work") / «Дать ещё попытку» ("Allow one more attempt")); **in the decision block itself
you see what is being approved** — the checks and the review at acceptance, the fact that the plan was recorded at the plan gate, and
"not recorded" instead of silence, and on a divergence the fact that answers the question comes first
(«ревью не принято… · проверки пройдены» — "the review is not accepted… · checks passed"); **with no open gate there is no decision block at all** — neither a field nor buttons
(running/finished/cancelled); **every stage of the route has its own glyph** (✓ / ▸ / ✕ / ○), and
a passed gate is marked as a decision — both in the markup and with its own colour in STYLES, not as work done; **the bundle parses as it does in a browser** and
STYLES has no backtick — a string test did not catch that, and the live screen showed an empty
state instead of the line; the layout asks for the width of **the panel itself** (`@container`), and in a narrow column
the chart row is rebuilt so the scale does not squeeze into nothing.

## Not covered (and why)

| What | Why | Risk |
|---|---|---|
| Waking the agent in a live Harness | the test checks the `agent.followup` call and runs the message through the installed DSH's loader; the turn queue itself and the rewriting of the session file are not checked | low: the message format has already broken, it is now caught by a test |
| Real registration of the tab in the sidebar | needs a live client | low: the slot contract is checked |
| Polling every 4 s | SSR does not run effects | low: the logic is in `load()`, and it is covered |
| The timeline on live data | needs DSH | **medium: the panel is checked by rendering, not in the application** |
| Live gates in the application (the buttons in the screenshot) | needs DSH | medium |
| The "Show the running run" button (the transition itself) | rendering is checked, not navigation | low |