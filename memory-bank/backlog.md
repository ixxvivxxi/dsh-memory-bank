# Backlog

The open items of this repository. The format is the one `scripts/check-backlog.py` uses:
lines of the form `- **TD-001** — text`; closed ones go to `## Closed`.

## Tech Debt

- **TD-026** — A `locale` row written without backticks (`| locale | system | … |`) inside the
  Parameters table is not matched by the language writer, so the append adds a second row and
  `readProjectSettings` keeps the first: the route answers 200 while the effective language stays
  `system`. The schema and the docs both spell the key with backticks, so the row is unusual — either
  match both forms or refuse with a sentence naming the spelling found.
  _Discovered: FI-014 review round 3 (note 2) · 2026-12-11_
  _Candidate command: `/mb-van TD-026`_

- **TD-027** — Writing the language normalises a mixed-line-ending `workflow.md` to CRLF: no prose is
  lost and the file ends consistent, but a byte-level change nobody asked for. Write the new row with
  the ending of its neighbours instead of re-joining the whole file.
  _Discovered: FI-014 review round 3 (note 1) · 2026-12-11_
  _Candidate command: `/mb-van TD-027`_

- **TD-028** — Two gaps left in the language setting's tests: the `{value: 'system', from: 'plugin'}`
  combination is correct but unasserted (the lock test only covers `ru`), and the "wired into the
  page" tests read `client.js` as text because a static render stops at the loading state — they
  certify syntax, not wiring. A jsdom mount (already a dev dependency) would close the second.
  _Discovered: FI-014 review rounds 2–3 (notes 3 and 7) · 2026-12-11_
  _Candidate command: `/mb-van TD-028`_

- **TD-024** — A dictionary entry whose **value equals its key** cannot be protected by a value-based
  test. The panel's fallback is `activeDict[key] ?? key`, so a missing `failed` entry renders exactly
  the same text as a present one named `failed`. Measured 2026-12-10: renaming the EN `failed` key —
  or deleting it outright — leaves `scripts/test-all.sh` at 189/189 green, while the same rename on
  the RU `упали` key fails one test. Affects every EN entry of the form `x: 'x'`. Fix: give the test
  harness a sentinel fallback (e.g. render `<key:failed>` for a missing entry) so absence differs
  from presence, or assert that the value differs from the key name for the entries that matter.
  _Discovered: TD-022 review round 2 (reviewer note 1) · 2026-12-10_
  _Candidate command: `/mb-van TD-024`_

- **TD-025** — The `mountPanel` harness silently accepts an unknown `language`: `captured.dicts[language]
  || {}` falls back to an empty table, so a typo in the tag makes a case assert the EN dictionary
  twice and stay green (verified with 'xx'). One line — throw when the table is missing — turns that
  typo into a loud failure. Depends on TD-024, which needs the same harness changed anyway.
  _Discovered: TD-022 review round 2 (reviewer note 2) · 2026-12-10_
  _Candidate command: `/mb-van TD-025`_

- **TD-021** — `cmd_answer` leaves `next` stale after answering a `question` or `limit` gate, so the
  run looks as if a gate is still ahead. Observed 2026-12-10: task mode, van done → plan, then
  `mb-run.py gate --kind question`, then `answer --choice approve` gives
  `stage: plan, next: gate1` with `gate.decision` set — and `continue` then wakes the agent with
  "the next step is gate1. Open that gate and put the question to the person" for a gate already
  answered. No decision is skipped (the guard only fires on an undecided gate), but the agent is
  sent to re-open a question nobody is asking. Fix in the runner's `cmd_answer` arms for
  `question`/`limit`: advance `next` past the stage it pointed at, the way `done` does.
  _Discovered: TD-018 review round 1 (reviewer note 1, reproduced) · 2026-12-10_
  _Candidate command: `/mb-van TD-021`_

- **TD-020** — The "ask, not decide" host test does not assert `call.woken.length`. A regression where
  `wake` records nothing still fails the test, but through a `call.woken[0]` throw rather than a clear
  message. One assertion would make the failure say what broke.
  _Discovered: FI-012 review round 1 (reviewer note 3) · 2026-12-10_
  _Candidate command: `/mb-van TD-020`_

- **TD-015** — `checks.manual` reaches the Host payload but no test pins it. Deleting the
  `manual: Boolean(run.checks.manual)` line in `dsh-plugin/index.js` leaves the plugin suite at
  176/176; the client test builds its own payload, so it cannot see the Host half. A
  `/mb-run/status` assertion on `body.run.checks.manual` closes it.
  _Discovered: TD-014 review round 1 (reviewer note 1) · 2026-12-10_
  _Candidate command: `/mb-van TD-015`_

- **TD-016** — One refusal assertion is weaker than it reads.
  `test_a_reported_check_without_the_manual_flag_cannot_complete_the_stage` asserts that
  `--command` appears in stderr, but both refusal strings in `cmd_done` contain it, so the
  assertion would still pass if the new gate were dead and the older missing/failing gate fired.
  Only the fixture (`passed: true`) keeps it meaningful. Assert on the message that names both
  ways out, not on a token they share.
  _Discovered: TD-014 review round 1 (reviewer note 4) · 2026-12-10_
  _Candidate command: `/mb-van TD-016`_

## Feature Ideas

- **FI-013** — An unread dot on the "Memory Bank" tab chip. The panel polls the run file
  (`/mb-run/status` `version`) and reloads on a change, but when the sidebar tab is closed or not
  the visible one nothing says that anything happened: a stage moved, a gate opened, or the run
  ended, and the person finds out only by opening the tab. As in notifications, the tab chip should
  carry a dot while a change happened since the person last looked, and drop it when the tab is
  opened. The chip is rendered by `sidebar.right.pane.tab.title`, which today draws only the title,
  so the dot is a registration in that seat driven by the poll's fingerprint — not by a badge API,
  which the right sidebar does not have.
  _Discovered: the person, during the TD-022 plan · 2026-12-10_
  _Not yet a plan item: to be scheduled with `/mb-van FI-013` (or folded into a run that touches the
  panel tab)._

- **FI-010** — Show where a run's mode came from. The run file can record a `suggestion`, and the
  runner already writes it for `--suggest`, but `describe()` never surfaces it and `cmd_status` never
  prints it; a run started from the panel card sends only `--mode`/`--level`, so its `suggestion` is
  `null`. Consequence: the plan's point "`status` shows where it came from" is only half true. Surface
  it in `describe()` and in `status`, and let the card's press carry the answer.
  _Found by review round 1 of FI-009 · 2026-12-10_
  _Candidate command: `/mb-van FI-010`_

- **FI-011** — Cover the suggestion timeout, and align `fallback_check` with the schema. The timeout has
  its own code (`MB_SUGGESTION_TIMEOUT`) and no test — five of the six failure cases are covered and this
  is the sixth. Separately, `fallback_check` validates `choice` and `score` but not the `confidence`
  range, so a Host without `jsonschema` is slightly laxer than the schema path.
  _Found by review round 1 of FI-009 · 2026-12-10_
  _Candidate command: `/mb-van FI-011`_

- **FI-008** — A `mode`/`level` suggestion through `decision-model` when a run starts. Today the mode and
  level are chosen by the person with the `--mode` / `--level` flags, and without them VAN takes `task`/`2`; the README
  separately stresses that "the mode is a decision, not a default". A model that, from the task text,
  returns a `choice` (quick | bug | task | epic | refactor | review) and a `score` (1–4) with probabilities and
  `confidence` would cover this in ~50 ms and a fraction of a cent, and the person would only confirm.
  **Mandatory: enable it only through a setting, not always.** Without a setting explicitly turned
  on, the suggestion is not invoked at all — neither at start, nor in the start line, nor in `mb_status`:
  the project works offline, and an external call by default would silently send task text to someone else's
  service. The setting must exist both in the plugin and in `mb-run.py` (one value, one source of truth),
  be off by default, and no gate decision may be made through it — gates remain
  human (`scripts/mb-run.py:600`).
  _Discovered: Token Plan discussion · 2026-12-07_
  _Candidate command: `/mb-van FI-008`_

## Closed

- **FI-014** — The plugin's settings page showed a read-only "Working language" copied from DSH,
  where no such switch exists. DONE: `Settings → Memory Bank` offers `follow DSH / ru / en`; the
  choice is written to the project's `memory-bank/workflow.md` row the plugin already reads (one
  store, survives a restart), with `Config.locale` as an optional override; the panel card, the
  settings page, the timeline dates and the agent hint all consult the same precedence.
  `Config.project` was declared and both status routes now honour it instead of falling back to the
  Host's cwd, which is what made the page report another project. Verified live through CDP: pressing
  "English" switched the page and the panel, "Русский" switched both back, and
  `git diff --numstat workflow.md` showed exactly one line changed. Evidence: `scripts/test-all.sh`
  209/209, `source: executed`; three review rounds, the last with 0 blocking.
  _Raised by the user: "установи русский для memory bank в этом проекте" · 2026-12-10_
  _Closed 2026-12-11 (run `fi-014`). Follow-ups filed as TD-026, TD-027, TD-028._

- **TD-022** — `mountPanel` in `dsh-plugin/test/client.test.mjs` destructured a dead `locale = 'en'`
  option left by an earlier attempt; nothing read it and no test passed it. FIXED: removed.
  **_Closed as part of TD-023's run_**, which rewrote the same harness.
  _Discovered: TD-017 review round 1 (reviewer note 1) · 2026-12-10_
  _Closed 2026-12-10 (run `td-022`)._

- **TD-023** — The checks verdict was only tested with `checks.passed: true`, so renaming the failing
  dictionary key shipped green. FIXED: the harness now captures the dictionaries the bundle registers
  via `locale.register` and binds them by language — not an injected copy — and the block is a 2x2
  loop over {en, ru} x {passed, failed} asserting the extracted verdict text. Mutations: swapping the
  branches fails all 4; renaming the RU `упали` key fails 1. Residual, filed as TD-024: an EN entry
  whose value equals its key (`failed: 'failed'`) stays undetectable by any value-based assertion,
  because the panel's `?? key` fallback renders the same text for a missing entry.
  Evidence: `scripts/test-all.sh` 189/189, `source: executed`; reviewer approved at round 2, 0
  blocking.
  _Discovered: TD-017 review round 1 (reviewer note 2) · 2026-12-10_
  _Closed 2026-12-10 (run `td-022`). Follow-ups filed as TD-024 and TD-025._

- **TD-017** — The panel hardcoded Russian in an otherwise translated interface:
  `dsh-plugin/client.js:694` rendered the checks verdict from `'пройдены'`/`'упали'`, so an English
  session read `Checks | пройдены`. FIXED: the verdict now uses the existing `T('passed')`/`T('failed')`
  keys — no new dictionary entries — with two tests proving both languages, each falsified by its own
  mutation. Why it survived is recorded: the panel falls back to `EN` when the host binds no
  translator, and the harness bound none, so every rendering test ran in English while the literal was
  Russian. A scan finds zero Cyrillic string literals outside the two dictionaries. Evidence:
  `scripts/test-all.sh` 187/187, `source: executed`; reviewer approved, 0 blocking, 2 notes.
  _Discovered: TD-014 (live panel check) · 2026-12-10_
  _Closed 2026-12-10 (run `td-017`). Follow-ups filed as TD-022 and TD-023._

- **TD-019** — The `continue` refusal message named two states it could not tell apart ("no next
  stage — it is finished, or a gate is already open"), and was false for the gate case, where `next`
  is set. FIXED together with TD-018: the gate has its own refusal naming the gate kind, and the
  remaining message claims only "finished" / "no run", which is what it can prove.
  _Discovered: FI-012 review round 1 (reviewer note 2) · 2026-12-10_
  _Closed 2026-12-10 (run `td-018`)._

- **TD-018** — The `/mb-gate continue` verb did not refuse while a gate was open: `mb-run.py gate`
  leaves `next` set, so `status --json` reports `stage: plan, next: gate1` with `decision: null`, and
  a typed command, an older panel or a second tab woke the agent with "carry on with the build
  stage" past a gate nobody answered. FIXED: the verb refuses with the runner's own condition
  `gate && !decision`, placed before the `!run.next` check; TD-019 was folded in, so the "no next
  stage" message no longer guesses at a gate and a closed run (`active: null`) says so. Evidence:
  `scripts/test-all.sh` 185/185, recorded as `source: executed`; two mutations each killed by a
  different test; reviewer approved with 0 blocking, 2 notes.
  _Discovered: FI-012 review round 1 (reviewer note 1, reproduced) · 2026-12-10_
  _Closed 2026-12-10 (run `td-018`). Note: TD-019 is covered by this change.
  Follow-up filed as TD-021 (`cmd_answer` leaves `next` stale after a question/limit gate)._

- **FI-012** — The panel could not start a stage: at a boundary it offered only `Resume stage`,
  `Reread`, `Capture screen`, so a person at `reflect` had to return to the chat to learn what to do.
  DONE: the run payload carries `next`/`nextTitle`; a `Continue → <stage>` button (shown whenever
  `next` is known and no gate is open) calls a new `/mb-gate continue` verb, which wakes the agent
  with the stage named and — when that stage is a gate — tells it to open the gate and ask, never to
  decide. The verb does not move the run; the stage stays the agent's work. Verified live on the
  running DSH after a Host restart: `Continue → Review` rendered (165×34, enabled), pressing it gave
  `fi-012: continuing → review` and the agent received "carry on with the review stage".
  Evidence: `scripts/test-all.sh` 183/183, recorded as `source: executed`; four mutations reproduce;
  reviewer approved with 0 blocking, 3 notes.
  _Discovered: TD-014 (raised by the user: "why do I need the plugin if I always need the chat") · 2026-12-10_
  _Closed 2026-12-10 (run `fi-012`). Follow-ups filed as TD-018, TD-019, TD-020._

- **TD-014** — `done --stage checks` accepted `source: reported`, so a check that proves nothing
  passed the same gate as an executed run. FIXED: `mb-run.py check --manual` declares a check
  genuinely unwrappable (`--manual` is refused together with a wrappable `--command`); the gate in
  `cmd_done` now refuses a `reported` result without that declaration and names both ways out;
  `cmd_status` labels all three origins (bare / `reported, not executed` / `reported by hand`); the
  schema carries `checks.manual` and stays backwards compatible with older run files; the panel
  names a manual report `by hand — declared unwrappable` in RU and EN. Evidence: `scripts/test-all.sh`
  exit 0 (176 plugin + 55 Python), recorded in the run as `source: executed`; reviewer approved with
  0 blocking, 5 notes.
  _Discovered: ster-desk run history (12 run files, 0 `executed`), 2026-12-10_
  _Closed 2026-12-10 (run `td-014-check-stage-accepts-a-reported-result-as-proof`). Review round 1:
  approved, 0 blocking. Follow-ups filed as TD-015, TD-016, TD-017 and FI-012._

- **FI-009** — Suggest `mode`/`level` through `ctx.llm` at run start. *(Was filed under Tech Debt;
  it is a feature and is closed here as one.)* The panel asks the conversation's model through
  `ctx.llm.prepareCall` → `stream`, shows `choice` (quick|bug|task|epic|refactor|review), `score` (1-4),
  `confidence` and a one-line reason, and starts the run only on a second, separate press. The modes and
  gates in the prompt are read from `schemas/routes.json`. `mb-run.py start --suggest --from-suggestion`
  reads the answer into the run file; an explicit `--mode`/`--level` still wins. **Off by default**: a
  test counts the calls and proves the model is untouched while the switch is off.
  _Split from FI-008 · 2026-12-09 · Closed 2026-12-10 (run `fi-009`)_
  _Review round 1: approved, 0 blocking, 6 notes. Follow-ups filed as FI-010 and FI-011._

- **TD-013** — Panel polling (the `useRun` effect, deciding by the fingerprint) is **not covered by a test**. The decision
  logic was moved into `tickAction` and checked, but the effect itself — was not: five attempts to run a real
  tick in the test harness failed (the captured tick made no request under the substituted hooks), and the
  cause was not found. Outside the harness a separate probe shows the correct sequence
  `LOAD, VERSION → VERSION, LOAD`. While there is no test, a break in the effect will stay unnoticed.
  _Discovered: panel-sync · 2026-12-07_ (a note from the round 2 reviewer, confirmed)
  _Candidate command: `/mb-van TD-013`_
  _Closed 2026-12-07: a test of the effect in jsdom (a dev dependency): on mount `L,V`, on
  the interval `V,L`; both mutations (don't reload / don't start the interval) fail._

- **FI-004** — Keep the task's original text in the run, not just the `title`. Today the panel writes `title` into
  the run file, and the wake-up message begins with «Задача <title> взята в работу» ("Task <title> has been taken into work"); in
  a hidden chat the agent does not see what the task is about without the conversation history (observed at the start of TD-004:
  I did not know whether the task came from the backlog complaint). The data exists — the original line `rawInput`.
  _Discovered: TD-004 · 2026-12-07_ (a VAN question, carried out of the reflection)
  _Closed 2026-12-07: `request` in the run and in the message to the agent; the panel passes the verbatim text._

- **FI-003** — Decision history in the panel: who decided what on the gates, and when. Today, after a decision,
  only the "accepted" from the review card is visible; in flow B of `docs/plugin-flow.md` this is item 3
  ("it is unclear what has already been decided and by whom"). The data exists — `gate.decision` in the run file.
  _Discovered: gate-subject · 2026-12-07_
  _Closed 2026-12-07: the "Decision" line — what was chosen, who decided, when. Verified on screen:_
  _«Решение утверждено · решение человека, 13:25» ("Decision approved · the person's decision, 13:25")._

- **FI-002** — Hide "Lessons of this task" behind a disclosure in a finished run: three paragraphs is the longest
  text on the screen, while the person's question at that moment is "what's next".
  _Closed 2026-12-07: the lessons are collapsed into `details` with the count in the heading._

- **FI-001** — Links to the finished task's artifacts (reflection and archive) right in the run card:
  it is the only tangible result of a task, and today it is unreachable from the panel
  (`docs/plugin-flow.md`, flow C).
  _Closed 2026-12-07: `describe()` returns `artifacts`, the card shows «Рефлексия» ("Reflection") and «Архив» ("Archive")._

- **FI-005** — The panel is silent after an action: «Снять экран» ("Capture the screen") made the files, «Перечитать» ("Re-read") re-read —
  but there is no trace on the screen. The person does not know the press worked. A short result line is needed
  under the buttons (one, unobtrusive, disappearing by itself).
  _Discovered: TD-001 · 2026-12-07_
  _Closed 2026-12-07: the action's answer is always visible (previously the answer line was hidden when a
  backlog was present), «Перечитать» answers «Перечитано: ЧЧ:ММ:СС» ("Re-read: HH:MM:SS"). Verified by pressing it during a run._

- **TD-006** — After `mb-run.py answer --choice continue` (lifting the attempt limit) the run gets an
  attempt `build | skipped | attempt budget raised by user`, and the panel draws the route literally:
  «Реализация» ("Implementation") is shown struck through. Observed on the live screen after the acceptance of `gate-subject`
  (`python3 -c "import json;print(json.load(open('memory-bank/.run/task.json'))['attempts'])"`).
  A decision is needed on what "the stage was skipped because of the budget" means in the route: it is not a skip of the work.
  _Discovered: gate-subject · 2026-12-07_ (a note from the reflection)
  _Candidate command: `/mb-van TD-006`_
  _Closed 2026-12-07: a "skip" of the build stage means that the person raised the attempt limit — the route
  no longer strikes through «Реализация». Test and mutation._

- **FI-006** — Backlog rows are ~32 px high: they are hard to hit with the mouse, and a miss opens the neighbouring
  item. Observed 2026-12-07: a press on `TD-006` opened the `TD-007` card. A height fit for a finger is needed
  (≥ 40 px) and highlighting of the row under the cursor.
  _Discovered: TD-005 · 2026-12-07_ (a live click)
  _Closed 2026-12-07: rows ≥ 40 px; test and mutation._
- **FI-007** — The answer of the previous action hangs in the run card after a reload and when switching
  to another run: «Экран снят: …/after.png» ("Screen captured: …/after.png") is shown on a new run that it does
  not belong to. Observed 2026-12-07 in a live DSH. Expected: the answer belongs to the action, not to the card —
  either it disappears when the run changes, or it fades out by itself after a few seconds.
  _Discovered: TD-009 · 2026-12-07_
  _Closed 2026-12-07: the answer is reset when the run changes._

- **TD-010** — The panel gives a Cyrillic title the slug `task`: `/start Продолжить работу` ("Continue the work") and
  `/start Начать заново` ("Start over") give the same id `task`. Reproduced by the round 2 reviewer;
  after TD-008 this is a refusal rather than a silent overwrite, but there are still no different tasks under one name.
  _Discovered: TD-008 · 2026-12-07_ (a note from the reviewer)
  _Candidate command: `/mb-van TD-010`_
  _Closed 2026-12-07: the run name is built by `slugify` (letters of any alphabet), the schema accepts
  `\w` in the id, starting by an item's id gives the name = id (`td-7.json`). Tests: 46 python, 52 host; mutation — 9 failures._

- **TD-009** — An item with a paired ID (`- **TD-3 / TD-4**`) starts even though it is on hold:
  the hold check is performed only inside `idOnly` in `dsh-plugin/index.js`, and `idOnly` does not
  recognise such an id. Reproduction through the `mb-gate` handler: `start TD-3 / TD-4` on a deferred item →
  a run is created. The entry pattern and the check are the same as in HEAD `4a24772` — the defect is not from this task.
  _Discovered: TD-008 · 2026-12-07_ (a note from the third-round reviewer, reproduced)
  _Candidate command: `/mb-van TD-009`_
  _Closed 2026-12-07: a paired id is recognised, the entry is looked up by it — the hold marker fires.
  Test 50→51, the mutation fails; a live click on «В работу» ("Take into work") before the fix reproduced the defect._

- **TD-007** — Only the **first** `--level` is parsed in the start line: the second silently stays
  in the title and gives a run named after garbage. Reproduction through the same command the panel calls:
  `start Задача --level 4 --level -1` → level 4, title `"Задача --level -1"`,
  id `level-1` — the same symptom TD-004 had, but a different cause (the pattern with `^|\s`, the first match
  is taken). Expected: a repeated flag is a refusal, not a silent preference for the first one.
  _Discovered: TD-004 · 2026-12-07_ (a note from the reviewer, checked)
  _Candidate command: `/mb-van TD-007`_
  _Closed 2026-12-07: every occurrence of `--level` is read; two different ones — a refusal, identical ones — fine;
  the flags are cut out of the title. Test 49→50, the mutation fails._

- **TD-005** — A foreign JSON in `memory-bank/.run/` breaks the status of the whole run: the panel and
  `status` refuse entirely while the file is there. Reproduction: `echo '{"not":"a run"}' >
  memory-bank/.run/probe-bad.json && python3 scripts/mb-run.py status .` →
  `refused: …probe-bad.json: run format version None`. The workaround today is the convention of writing the reviewer's
  verdict outside `.run/`. Expected: files with no `version` and no `id` are skipped as foreign, rather than
  recognised as a run of an unknown format.
  _Discovered: gate-subject · 2026-12-07_
  _Candidate command: `/mb-van TD-005`_
  _Closed 2026-12-07: `is_run_file` + `runs()` skip foreign JSON; a broken run still
  refuses loudly. Test 44→45, the mutation fails._

- **TD-011** — The «Ещё раз» ("Once more") button in the panel hits the same refusal as «В работу»: the live Host is older than
  the code. `dsh web` loaded `index.js` at 02:22, while passing `--reopen` appeared at 09:50, so the card
  does not send the flag and `start` answers "run 'td-003' already exists (finished, stage 'done')".
  Reproduction: press «Ещё раз» on an item's card with a finished run before DSH is restarted.
  Behind the one-off restart hides the real thing: a Host edit is not visible without a restart, and the panel does not
  say so. Expected: the panel shows the divergence (for example, a refusal with a hint "restart DSH")
  or the flag gets through by itself.
  _Discovered: TD-008 · 2026-12-07_ (observed on the TD-003 card)
  _Candidate command: `/mb-van TD-011`_
  _Closed 2026-12-07: on a 404 of the route the panel says «Панель новее серверной части плагина —
  перезапустите DSH» ("The panel is newer than the plugin's server part — restart DSH") instead of failing on the JSON parse. Verified by a live press: before the host restart
  there was `Failed to execute 'json'…`, after it — a screenshot._

- **TD-001** — The Memory Bank panel has never been checked in a live DSH after the visual rework. Polling
  every 4 s, hover and `focus-within`, the cross press (`setHideFinished`) and the loop "gate button →
  `/mb-gate` → redraw" are covered only by static rendering of the components in headless Chrome at
  420px (the render assembled from the panel components' own `instance.components` and `instance.styles.STYLES`).
  That check will catch a layout defect, but not the behaviour on interaction.
  _Discovered: ui-memory-bank · 2026-12-06_
  _Reproduction: open the Memory Bank tab in a live DSH during a running run (`python3
  scripts/mb-run.py status .`) and press the open gate's button._
  _Candidate command: `/mb-van check the panel in a live DSH`_
  _Closed 2026-12-07: checked visually on a live DSH (the «Снять экран» button, clicks through
  `dsh-computer-use`); found FI-005 and TD-012; hover/cross/gate loop — by instructions in the record._
- **TD-012** — The line "All N stages with a time" is ungainly on one or two stages: «Все 1 стадии с временем
  · всего 42 с» ("All 1 stages with a time · 42 s in total"). The number's form is not in agreement, and "All" before one stage reads as an error.
  Observed: a frame from a live DSH `.audit/screen/after.png` on the TD-001 run.
  _Discovered: TD-001 · 2026-12-07_
  _Candidate command: `/mb-van TD-012`_
  _Closed 2026-12-07 by the `TD-001` task: «Одна стадия с временем» ("One stage with a time") instead of «Все 1 стадии»._

- **TD-003** — The run mode is chosen by the complexity level rather than by what the task changes, and
  the launching link sets `task`/`2` by default. Result: a visual edit in one file (level 3) gets
  two gates and four rounds of waiting at GATE1 (`ui-memory-bank`), while the panel's button deprives VAN of the
  choice altogether ([`dsh-plugin/index.js:686`](../dsh-plugin/index.js) — `['start', project, '--mode', 'task',
  '--level', '2']`, with the comment "honest defaults").
  _Solution:_ in `skills/mb-van/SKILL.md` § Step 4.5 the rule becomes decisive: what the task
  **changes** (schema, public behaviour, only appearance / documents / tests / config) decides the mode;
  the level remains an estimate of size and repeats the decision rather than replacing it (level 3 no longer means
  `task` automatically). If the adapter's § Modes sets `mode_by_change`, the adapter wins. In
  `memory-bank/workflow.md` § Modes — the `mode_by_change` line. The launching link (the panel) passes
  the mode from the backlog entry or the VAN result, and does not substitute `task`.
  _Evidence:_ `grep -n "ATTEMPT_LIMIT\|NO_GATE_MODES" scripts/test-mb-run.py` → empty: the mode choice is not
  covered by a single test.
  _Discovered: ui-memory-bank · 2026-12-06_ (the successor of `TD-002`, closed by the person's decision "option 2")
  _Candidate command: `/mb-van TD-003`_
  _Closed 2026-12-07 (by the person's decision, without a separate task): the rule had already come into force with commit
  `9287383` — in `mb-van` § Step 4.5 the mode is chosen by what the task changes, and this is covered by
  the test `test_a_restyle_that_only_quick_mode_allows_never_waits_for_a_person`. The remainder ("the panel
  without flags sets `task`/2") was not closed: VAN in the chat chooses the mode, and the panel is a quick entry._

- **TD-008** — Re-starting the same item from the panel overwrites the run file, wiping
  the history of the finished run. Reproduction: `start TD-004` in the panel when
  `memory-bank/.run/td-004-start-level-1.json` holds a `finished` run → the file is overwritten,
  `status: running`, stage `van`, the previous attempts and the gate decision are lost (`.run/` is in `.gitignore`,
  nothing to restore from). Expected: `start` refuses if a run already exists for this `id`; a repeat
  starts through `--reopen`, and the previous record is kept alongside.
  _Discovered: TD-004 · 2026-12-07_ (observed on a repeat launch from the panel)
  _Candidate command: `/mb-van TD-008`_
  _Closed by the `TD-008` task (2026-12-07, a local commit the same day): a second `start` refuses,
  the repeat — with the «Ещё раз» button or `--reopen`, the previous record is kept as `<slug>.<n>.json`.
  Three rounds of review; the defects found next to it — `TD-009` (a paired ID bypasses the hold) and `TD-010`._

- **TD-004** — `start задача --level -1` is not parsed: the minus is not part of the flag pattern, the level
  stays at the default (2), and "--level -1" lands in the task name. Reproduction: the same start line
  in the Memory Bank panel; in the run file `title` contains the flag.
  _Discovered: td-003 · 2026-12-06_ (a note from the second review round, cosmetic)
  _Candidate command: `/mb-van TD-004`_
  _Closed by the `TD-004` task (2026-12-07, a local commit the same day): the `--level` pattern accepts
  `-?\d+`, the minus reaches the 1–4 range check and gets a refusal; the tests — three spellings of the flag.
  Review `approved`, 0 blocking; a neighbouring finding was carried into `TD-007`, and the lost task description —
  into the feature ideas._

- **TD-002** — UI edits of the size of `ui-memory-bank` (one panel file, level 3, a plan +
  two gates) cost four rounds of waiting at GATE1 and give nothing: there is nothing in the plan to approve for a visual
  edit, and the agent cannot close the gate itself. Lower such edits to `quick`/`bug` with the criterion
  "only appearance, behaviour does not change".
  _Discovered: ui-memory-bank · 2026-12-06_ (agreed with the person together with the plan)
  _Closed by the `td-003` task (commit `9287383`). The person's decision on 2026-12-06: the lowering is not done by a "only appearance" heuristic but by a broader
  rule — **the mode is chosen by the change, not by the level** (decision "2" from the conversation's VAN question).
  A one-off edit of § Step 4.5 would not have solved the task: in `ui-memory-bank` the autonomous VAN chose `task`
  precisely because of level 3. The successor is `TD-003`._