# dsh-mb-run — the Memory Bank run panel in DeepSeek Harness

The plugin shows where the current Memory Bank task stands and lets you take gate decisions with a
button. It **does not own the state**: the single source of truth is the project's `memory-bank/.run/<id>.json`,
which `scripts/mb-run.py` from the memory-bank plugin writes. So the skills, the command line and
the panel cannot diverge on which stage the task is at.

## What appears in the interface

- **A "Memory Bank" tab in the right sidebar.** The state line comes first: `● идёт · Реализация ·
  на стадии 7 мин` ("running · Implementation · at the stage for 7 min"), `⏸ нужно ваше решение · Утверждение плана` ("your decision is needed · Plan approval"), `✓ завершена за 3 мин` ("finished in 3 min"). Below —
  the route of the mode (Уточнение → План → Утверждение → Реализация → Проверки → Ревью → Приёмка →
  Ретроспектива, i.e. Refinement → Plan → Approval → Implementation → Checks → Review → Acceptance →
  Retrospective) as a caption, a timeline with a summary (how many stages are actually measured), the result of the checks,
  the reviewer's verdict (round, blocking, notes), the lessons of this task. The close cross is in the right
  top corner in any state; on a finished run "what's next" comes first, and the card
  is dimmed.
- **Working an item again** — `/start <ID> --reopen` (or `mb_run` with `reopen: true`): the previous
  run record is kept alongside as `<id>.<n>.json`, and the new run takes the same name.
- **Gate buttons** right in the panel, named by the action («Утвердить план» ("Approve plan") / «Принять работу» ("Accept work") /
  «Дать ещё попытку» ("Allow one more attempt")) together with «На доработку» ("Back for rework") and an optional comment. Above the question stands
  the "what we are approving" line: the checks and the review at acceptance, the fact that the plan was recorded at the plan gate — from what
  is already in the run file, without guesses.
  The decision goes out as the `/mb-gate` command, that is, it remains a human action and is recorded with
  `by: user`.
- **A strip in the composer**: one line "Memory Bank: Ревью · нужно решение" ("Memory Bank: Review · decision needed") — visible without opening the panel.
- **The run mode is a decision, not a default.** The panel passes it so that VAN does not have to
  ask again: `start TD-7 --mode quick --level 1`. Without flags the start is still `task`/`2`
  (a substantive task with a plan and acceptance), but the mode can be lowered right from the start line —
  an edit that changes only the view does not pay two gates.
- **A mode/level suggestion, off by default.** With `suggestModeLevel` on, a selected backlog item
  has "Suggest the mode and level" (RU: «Подсказать режим и уровень»). The Host asks the conversation's
  model — one JSON answer with `choice`, `score`, `confidence` and a one-line `reason` — and the card
  shows it together with the confidence and the gates that mode carries. Nothing is applied by that
  answer: "Start with these" is a second, separate press, and it sends `--mode … --level …`.
  While the switch is off the model is never called (a test counts the calls). The modes and gates in
  the prompt are read from `schemas/routes.json`, never restated. `provider`/`model` in the plugin config
  override the route; empty means the conversation's own model.
  **The suggestion says what it cannot do.** With `autonomous: yes` the runner drops every gate from the
  route, so a suggested `epic` starts exactly like `task`; the card names the gates that would be lost
  instead of hiding the difference, and it never adds `--autonomous` on its own.
  From the command line the answer is carried, not invented: `mb-run.py start … --suggest
  --from-suggestion <file>` writes it into the run, and an explicit `--mode`/`--level` still wins.
  Without an answer `--suggest` refuses and names the way to get one — the runner has no route to a
  provider, and a second client would mean a second copy of the credentials.
- **The chat name when a task starts.** The start button creates the run and renames the chat per the
  VAN format, step 0.0: `<ID> <short description>` when starting by a single ID (`start TD-7`), and just the
  description when starting with free text (`start fix invoice sorting`). The `--mode` and
  `--level` flags do not go into the name, and a level outside 1–4 (including a negative one) is not a "silent
  default" but a refusal: "the complexity level is 1, 2, 3 or 4, not -1". The length is limited by the
  title service's budget (80 UTF-8 bytes, so Cyrillic is truncated at a word boundary with an
  ellipsis). Without the renaming, a conversation started by the button stayed "Untitled": the title
  is derived from the person's first message, and the button writes no such message. A refused start does not change the
  name.

## What the model gets

| Tool | What it does |
|---|---|
| `mb_status` | Read-only: the mode, the stage, the open gate, the latest checks and review. |
| `mb_run` | Advance the run: `start`, `enter`, `done`, `gate`, `answer`, `finish`. Every call goes through `mb-run.py`, so the rules are the same as on the command line, and a refusal comes back with its reason. |

You cannot edit `.run/*.json` directly: the schemas and the rules live in the script, not in the plugin.

## Installing on another computer

The plugin is part of the `dsh-memory-bank` repository; there is no separate package to install. On a clean machine:

```bash
git clone git@github.com:ixxvivxxi/memory-bank.git ~/projects/dsh-memory-bank
cd ~/projects/dsh-memory-bank/dsh-plugin && npm install     # tests: jsdom + react; the bundle itself has no dependencies
ln -s "$HOME/projects/dsh-memory-bank/dsh-plugin" ~/.dsh/local-bundles/dsh-mb-run
```

Then in DSH: **Plugins → Add plugin** → the path `~/.dsh/local-bundles/dsh-mb-run` (or any directory with
this bundle).

**What you need:** Node ≥ 20 and Python 3 (the runner is `scripts/mb-run.py`). The bundle itself has no dependencies:
`npm install` is needed only for the tests (`jsdom`, `react`, `react-dom`).

**Where the runner is looked for**, in order:

1. `../scripts/mb-run.py` from the bundle's directory — that is, `<repository root>/scripts/mb-run.py`,
   wherever the repository lives;
2. `$MB_PLUGIN_ROOT/scripts/mb-run.py`;
3. `~/projects/dsh-memory-bank/scripts/mb-run.py` (a safety net for the old layout).

**A check after installing** (in the repository directory):

```bash
scripts/test-all.sh        # 47 Python + 145 plugin
```

Verified on a clean clone: `npm install` — 1 s, both suites green.

**One plugin for all projects.** The plugin is connected to the DSH profile, not to each project: it reads
the `memory-bank/.run/` of the conversation it is open in. There is no need to put a copy into a project.

## Limitations

- Only format version 1 of `run.schema.json` is read. A file newer than the plugin is not guessed: the panel
  shows that the format is unknown to it, and does not draw a partial result.
- The status is served over the HTTP route `/mb-run/status?project=<path>` (read-only). The path is taken from
  the conversation's working directory; an arbitrary path from outside can be requested, but this reads a single file
  from `memory-bank/.run/` — the plugin cannot write.
- The buttons do not replace the conversation: if the gate is a free-text question (`kind: question`), the answer cannot be
  given with a button, and the panel says so.
- Live updating is a poll of the file once every 5 seconds in the composer strip; the tab re-reads on the ⟳ button.