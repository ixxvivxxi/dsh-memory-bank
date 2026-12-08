# memory-bank

One set of Memory Bank (`mb-*`) procedures for every project instead of copies drifting apart.

A fork of [vanzan01/cursor-memory-bank](https://github.com/vanzan01/cursor-memory-bank) that long ago moved away from
upstream: instead of `.cursor/rules/isolation_rules` with custom modes — plain **Agent Skills** (`SKILL.md`)
that DSH, Claude Code, Cursor, Codex and any other harness scanning `.agents/skills` can read.

## Layout

```
skills/mb-*/SKILL.md      the canonical stage procedures — WITHOUT project specifics
templates/workflow.md     the project adapter template
schemas/run.schema.json   the run state: where the task is in the pipeline
schemas/review.schema.json the reviewer's verdict: blocking / notes / passed / plan
scripts/install.sh        symlinks into the project's .agents/skills/ (for this repository itself: `scripts/install.sh .`)
scripts/check-backlog.py  a mechanical check of backlog.md invariants
scripts/mb-run.py         the run state machine: start/enter/done/check/gate/answer/review/lesson
scripts/test-mb-run.py    tests for its rules (47 of them, driving the real script)
scripts/test-all.sh       every test at once: the script + the plugin
dsh-plugin/               the DSH plugin: the run panel in the right sidebar + the mb_status/mb_run tools
dsh-plugin/test/          148 plugin tests (61 Host + 87 Client rendering) and COVERAGE.md
```

**The main rule:** a procedure answers "how to do the stage", the adapter — "with what exactly, in this
project". Test commands, ports, memory filenames, the Figma/DB policy, commit scopes, the changelog and
ID schemes live **only** in a specific project's `memory-bank/workflow.md`.

| Stage | What it does |
|------|------------|
| `mb-go` | **One entry point:** picks the mode itself and drives the route up to the first real decision |
| `mb-design` | **Separate from the pipeline:** OpenPencil files (`.fig`/`.pen`) — inspect, export to code, compare the implementation, check tokens and lint |
| `mb-van` | Initialization, reading the real code, complexity 1–4 and the **mode**, routing; with no argument — the backlog |
| `mb-plan` | The plan: files, phases, checks, criteria and a **narrow test command** |
| `mb-creative` | Design decisions: real options → a choice → the rationale |
| `mb-build` | Implementation by phases; the implementer runs only the narrow tests |
| `mb-review` | **A separate reviewer** reads the diff and returns a structured verdict |
| `mb-reflect` | Retrospective, observations (not guesses) → TD/FI + **project lessons** |
| `mb-archive` | Archive, backlog harvest, living docs, a local commit, resetting the memory |
| `mb-focus` | Read-only: the current focus + one self-contained recommendation |
| `mb-remaining` | Read-only: a full inventory of everything open |
| `mb-feature` | A full-stack UI cycle in one command |
| `mb-autopilot` | An autonomous run of a backlog queue |

The shared runtime contract is described **once** — in `mb-van` § Runtime contract; the other skills link to
it. It used to be copied into every skill of every project (~55 KB of duplicates).

## Design: OpenPencil, separate from the task

[OpenPencil](https://openpencil.dev) is an open (MIT) editor that writes `.fig`/`.pen` and can
work **without a running application** through a CLI. So a design is a file in the repository that
CI, the reviewer and the agent read, not a document behind an account.

```text
mb-design design/checkout.fig            # inspect: pages, layers, tokens, fonts
mb-design design/checkout.fig code       # → HTML / JSX / Storybook / tokens.css
mb-design design/checkout.fig compare    # the implementation against the design: two artifacts, the differences named
mb-design design/checkout.fig lint       # the layout's accessibility and consistency
```

The skill also works **on its own** — without a Memory Bank task — and as part of the flow: PLAN names the file and
the node ID, REVIEW compares the implementation against them. `code-first` (the usual mode here): the code is the truth, the design
is brought in afterwards, so the reconciliation at acceptance is information, not a gate, unless the adapter says otherwise.

The commands in the skill were verified on a real file (`@open-pencil/cli` v0.17.0): `info`, `pages`, `tree`,
`find`, `node --id`, `query`, `fonts`, `variables`, `export`, `tokens`, `lint`, `analyze`, `diff`, `convert`.
The generated `export -f html/jsx` is material for reading the structure, **not** a ready component.

## Modes: the process fits the size of the task

Not every edit deserves a plan, a gate and acceptance. The mode is chosen once in VAN:

| Mode | When | Stops |
|-------|-------|-----------|
| `quick` | 1–3 files, no design decisions | none; the review is skipped only for a small diff |
| `bug` | a reproducible defect | none: the fix is verified by its own test |
| `task` | a bounded feature | plan approval + acceptance |
| `epic` | multi-phase, touches shared data | CREATIVE + plan approval + acceptance |
| `refactor` | behaviour does not change | acceptance; tests green before and after |

A small task — one command, without stepping through stages:

```text
mb-go Fix the status display
```

**Whoever writes the code does not accept it.** `mb-review` runs a separate subagent: another process,
another model where possible, read-only, with a risk checklist (money, statuses, a failure halfway, retries,
permissions) and a verdict per the schema. If there is no subagent, the review is honestly marked `by: self` and is not passed off as
independent.

**Lessons outlive the task.** REFLECT writes durable rules into `memory-bank/lessons.md`, and VAN reads
them in full when the next task starts. Previously the lessons were written and never read.

## The run state and the panel in DSH

Where the task is in the pipeline is stored in `memory-bank/.run/<id>.json` (the schema is `schemas/run.schema.json`).
Only `scripts/mb-run.py` writes it, so the skills, the command line and the GUI cannot diverge:

```bash
scripts/mb-run.py status ~/projects/acme-web
scripts/mb-run.py done ~/projects/acme-web      # the stage is done → the next one (the gate opens by itself)
scripts/mb-run.py check ~/projects/acme-web --command "scripts/test-all.sh"   # the run + its real exit code
scripts/mb-run.py answer ~/projects/acme-web --choice approve
```

The script refuses where a rule would be broken: you cannot enter implementation with the plan gate open,
you cannot close "Checks" without a recorded green run, you cannot burn a fourth attempt without the person's
decision, you cannot record a verdict that is not per the schema — and you cannot start a run over an existing run
file. A finished run remains a record of what happened (attempts, the gate decision, checks,
the review), so working the same item again starts with `--reopen`: the previous record
is renamed to `<id>.<n>.json`, and the new run takes the same name. From the panel this is
`/start <ID> --reopen`.

In DSH the `dsh-plugin/` plugin shows this visually: a **Memory Bank** tab in the right sidebar —
the stage route, the latest checks and the review verdict, the task's lessons and **working gate buttons**
(«Утвердить план» ("Approve plan") / «Принять работу» ("Accept work") / «Дать ещё попытку» ("Allow one more attempt"), next to them «На доработку» ("Back for rework")). Above the gate's question
stands the "what we are approving" line — the checks and the review at acceptance, the fact that the plan was recorded at the plan gate, all of it from
the run file. The model gets `mb_status` (read) and `mb_run` (advance).
The plugin is only a view: it reads the same file as the skills.

The panel shows "no active run" both when there is no run at all and when the task
is being driven as prose in `tasks.md`. Until the procedure has called `mb-run.py start`, there is no `.run/<id>.json` file —
and so no route that can be drawn. The panel deliberately has no second source of truth:
it will not guess the stage from the `Status:` in the task, otherwise the panel and the skill would start to diverge.
`mb-van` (step 4) and `mb-go` open the run themselves; for an already running task that is one command:

```bash
scripts/mb-run.py start <project> --title "..." --mode <mode> --level <N>
```

`--title` is required: a run without a name cannot be told apart in the panel's list. The project is accepted both before
the subcommand and after it — both forms are the same.

`mb_run` accepts the same actions as the script: `list` (all the project's runs — to tell "finished" from
"never started"), `start`, `enter`, `done`, `gate`, `answer`, `review`, `lesson`, `finish`.

## Connecting a project

```bash
# 1. the adapter
mkdir -p ~/projects/<project>/memory-bank
cp templates/workflow.md ~/projects/<project>/memory-bank/workflow.md
# fill in the sections: Memory files, Environment, Checks, Layout, Policies, Living documentation, Queues

# 2. symlinks to the procedures
scripts/install.sh ~/projects/<project>

# 3. a state check
scripts/install.sh --check ~/projects/<project>
```

Connected: several private projects of the author's — and **this repository itself**: its adapter is
`memory-bank/workflow.md`, the skills are connected by symlinks in `.agents/skills/`, so work on the plugin
goes through the same flow as in the projects it serves.

Symlinks, not copies: an edit here is instantly visible in every project and in every harness. Only the adapter
and the symlinks themselves (as links) get into the project's git — on a fresh clone, running `install.sh` is enough.

`install.sh` **never overwrites a real directory** in a skill's place: it reports `DIVERGED` and
shows a diff, so the divergence can be taken apart deliberately. `--unlink` removes only its own links.

## Mechanical checks

The agent can miss a rule written in prose — and it did: in one project 93 violations of the backlog
invariants piled up even though the rule was already written in `mb-archive`. That is why some rules are checked by a file:

```bash
scripts/test-all.sh                    # the state machine + the DSH plugin, both groups
scripts/check-backlog.py ~/projects/acme-web ~/projects/acme-api ~/projects/acme-docs
scripts/check-backlog.py --quiet <project>   # exit code only, for CI
```

It catches: finished items left in an open section; a missing twin in `## Closed`; queue lines
that still carry the task body instead of a pointer; duplicate records. It fixes nothing — moving a record
requires merging the full text, which is ARCHIVE's decision.

## Where to change what

| I want to change… | Where |
|---|---|
| A stage procedure, a gate, the wording of a rule | `skills/mb-*/SKILL.md` here — it affects every project |
| The route, the attempt limit, the gate rules | `scripts/mb-run.py` (+ the test) and `schemas/run.schema.json` |
| The format of the reviewer's verdict | `schemas/review.schema.json` |
| What the panel shows | `dsh-plugin/client.js` (and `index.js` for the tools) |
| The project's design policy | `### Design / OpenPencil` in the adapter (`none`/`code-first`/`design-first`/`paused`) |
| The test command, a port, a path, the Figma/DB policy, commit scopes | `memory-bank/workflow.md` in the project |
| Add a project | the adapter + `install.sh` |

Do not add filenames like `activeContext.md` to `skills/` as a requirement, nor specific commands
(`pnpm test:web`, `ember t`), ports, module names or ID schemes. All of that is adapter parameters.
The review check: "would this line be as true for a Laravel project as for an Ember one?" If not, it
belongs to the adapter.

## Project differences the adapter must express

Real divergences found during consolidation (not invented parameters):

- **Context filename:** `activeContext.md` in some projects vs `context.md` in others.
- **REFLECT gate:** some projects reuse already-confirmed evidence; others require a fresh full
  test run. Both norms are legitimate — it is the project's policy, not a contradiction.
- **Level 3 UI:** `mb-feature` in some projects vs PLAN → CREATIVE → BUILD in others (the
  orchestrator turned off).
- **Commit scopes:** `client`/`server` vs no scope vs `web`/`api`.
- **Changelog:** `CHANGELOG.md` vs `docs/ai/changelog.md` vs `src/data/releases.ts` + a version.
- **Figma:** code-first with deferred publication vs paused vs not used.
- **DB schema:** free changes with a migration+probe vs approval of the shared database vs a numbered
  migration with a probe.

## Origin

Upstream is frozen (the last commit to `main` is 7 January 2026). This fork does not depend on it and develops
independently. A survey of alternatives as of December 2026 is in [docs/landscape.md](docs/landscape.md).