# Lessons — the rules of this repository

- The plugin's tests drive the same registration as the Host and the browser: a fake context must
  refuse access to a service that is not connected, otherwise the test is green but it crashes in DSH.
- The token trainer: in the light DSH theme `bg-layer-1/2/3` are white — the card surface is built from
  `card-fill` + `border-l2`.
- A message to the agent must have an `id`, `role: 'user'` and its own `source.kind`; without an `id` the session
  gets corrupted on replay.
- A Host edit is not visible until DSH restarts — F5 refreshes only the client.
- **Time is a fact, not an inference.** Closing a stage and opening the next one record the same second, so
  the duration cannot be obtained by subtraction: the runner writes it (`ms`). Anything built on the difference between
  timestamps draws dots instead of bars.
- **Assemble long `h(...)` markup into variables piece by piece**, not as one chain: three times in a row
  an error in a closing bracket silently dropped part of the tree (the axis and the legend), and the only way to see it
  was to look at the render.
- **Backticks and `${` in a CSS template string break JS.** It shows up immediately as a `SyntaxError`, but only if
  the check is actually run. The rule had already been recorded — and I repeated the mistake anyway: a comment with
  `` `flex: 1` `` took down the whole bundle. Before editing `client.js`: `node --check dsh-plugin/client.js`.
- **A mutation check is part of the test, not a luxury — and check both sides of a guard.** Two guards in
  `mb-run.py` lived with a green suite: delete one and 27/27 still pass. Delete every guard in a new
  branch and make sure the suite fails; then weaken it the other way (a real test into a blanket
  refusal) and make sure a *different* test fails, or the guard may be honest on one side only.
- **Fixed a bug — look for what was used to fix it.** Next to the guard "`--passed` contradicts `--exit-code`"
  there was, at the same time, a documented path that this same guard rejected: check the code and the procedures
  against each other, not separately.
- **`argparse`: a subcommand already occupies `dest='command'`.** An option with the same `dest` silently overwrites the subcommand
  name — hence `KeyError: 'true'`. Give options their own `dest`.
- **The session title service counts UTF-8 bytes** (`maxTitleBytes: 80`), not characters: Cyrillic
  runs out twice as fast. Do the truncation yourself, at a word boundary, with room for an ellipsis.
- **A record nobody reads does not exist.** `source: reported` was at first only in the JSON —
  the person saw "checks passed". A field introduced to tell a fact from a claim must
  come out in `status` and in the panel.
- **Check CSS scrolling by measuring, not by reading.** The panel lives in a container with `overflow: hidden`,
  and a root with `height: 100%` and no `overflow-y` simply cuts off the bottom. A stand made of the panel's real CSS plus
  headless Chrome (`scrollTop = scrollHeight`, the button landed in the visible area) answers it in a minute.
- **Two scrolls in a narrow panel is a bug.** A list with its own scroll inside a scrolling panel
  intercepts the wheel and leaves an empty strip. One scroll per panel, the regions — `flex: none`.
- **Define a rule with an exception in one file, the rest only link to it.** Three rounds in a row
  a restatement of the exception in `mb-go` diverged from the original in `mb-build`. What helps is not the most precise
  wording but the absence of a restatement: a pointer instead of a restatement.
- **A link is a statement of fact.** Linking to a rule without having read the document is the same mistake as
  reporting a check that was not run. In that same pass I invented a rule from `~/.dsh/AGENTS.md` that
  is not there.
- **Searching by words does not find leaks in authority carriers.** A step heading, a report template, a skill's
  description line and a file that was not edited (for example `mb-van`, from which all inherit) carry the same force as
  a "rule phrase". Search by structure and by *files under inheritance*, not by familiar words and
  edited files.
- **A restatement of a rule in a second file diverges from the original — sooner or later.** In four of the six rounds
  I fixed a leak with a restatement in `mb-go`/`mb-feature`/`mb-design`. A pointer helps, not an exact copy.
- **Do not turn the user's reason into a permission.** "Playwright misses interactive bugs" is
  grounds to **raise coverage**, not to switch the instrument. Gluing these two facts together produced
  the main mistake of that task.
- **`/…/g` flags in text checks cripple the meaning.** `/gmkey--failed/` does not match
  `mb-run__gkey--failed`: two `doesNotMatch` were green on unchecked text, and `match` failed with
  an unclear reason. Write a check on a fragment without `g`.
  A mutation that breaks the syntax is not a mutation either: `node --test` on a broken file prints
  `tests 0 / fail 0`; after every mutation look at `node --check` and a non-zero `ℹ tests`.
- **The class is in the markup but the rule is missing — that is an invisible layout bug.** `.mb-run__head-row` was set by
  the component but absent from `STYLES`, and the cross fell under the header. Assert both halves:
  the element in the HTML and the rule in the styles.
- **The panel can be rendered without a live DSH.** The components are exposed through `instance.components`, the CSS —
  through `instance.styles.STYLES`: static HTML in headless Chrome at the real panel's width answers
  layout questions in a minute (it found the three-line legend and the wrapping time).
- **Do not run your own test on `start` while a run is active.** It will fail with "run is still active";
  take a snapshot of `memory-bank/.run/<id>.json`, run it in a copy of the project, restore — otherwise the test
  takes away the person's run. Once more, and the same way: `mb-run.py check` accepts only the `checks` stage.
- **The live screen is the only thing that sees runs of states that are not in the fixtures.** An edit to
  existing markup (a new line in a block) silently removed the outer `gate &&` condition; 59 tests
  green, while the empty frame with the "Approve" button is visible only on a screen with no open gate.
- **A backtick in `STYLES` is invisible to a string test, yet breaks the whole bundle.** The capture of the literal
  stops at the first backtick, so the check "there is no `` ` `` in STYLES" is a tautology. What catches it is
  `new Function(source)` (the bundle parses as it does in a browser) — and only then look at the strings.
- **`argparse` + "the project before the subcommand": the documented form needs its own test.** The README, the procedures
  and the panel write `start <project> --title …`; a plain `subparsers` does not parse that and exits with 0
  having done nothing. A custom parse — and a test specifically for the documented form from a `tmp` project.
- **A multi-line edit through `str.replace` — only with a check that the pattern is still there.** Five times
  the replacement silently did nothing (the pattern went stale after the previous edit), and once it cut
  a line out. After every edit: `grep` the affected place + `node --check`, and do not rewrite
  multi-line blocks if you can edit by line indices with verification.
- **Edit memory files in place, never overwrite them wholesale.** Twice in the project a full
  write (`tasks.md`, `backlog.md`) wiped history that nobody asked to touch: the
  "Recently Completed" table with the archives and the backlog item blocks. First `git checkout --` the file, then
  `edit` by anchor with `assert s.count(anchor) == 1`; after that — `git diff` and make sure there are no deleted
  lines except the one being edited.
- **"The gate is open" is a statement made by a command, not by a picture** — the line `GATE OPEN`
  from `python3 scripts/mb-run.py status <project>`. The same holds for "the host serves it": a client
  test with its own fixture proves the client, never the host.
- **Flags in the panel's start line: only the first one is parsed.** The `--mode`/`--level` patterns start
  with `^|\s` and take the first match, so `start X --level 4 --level -1` is level 4 and a flag
  in the title (TD-007). Check any new flag with a set of spellings: at the end, at the start, `=`,
  two in a row — and with a test for the refusal, not only for success.
- **A guard that cuts off the path is not a guard, it is a breakage.** Before a "refusal", ask: how will the person
  get what they used to get? For the Memory Bank panel `start` always goes by the item's title, not
  by `--id`, so "start it under another name" is not workable there: an explicit `--reopen` is needed, which
  keeps the previous record alongside.
- **Confirm the numbers in the records with the last run, not from memory.** Twice in the task a record claimed a
  number of tests that was already wrong (117 against 119); the reviewers caught it. After every round:
  `scripts/test-all.sh` → rewrite the numbers in the task record, the context and COVERAGE, then the gate.
- **Check the screen through the DOM, the frame — only for the look.** Three times in a row a conclusion from a cropped screenshot
  ("there is no block", "the panel is not rendered", "there is no button") was disproved by a single `querySelector`. An open
  `--remote-debugging-port` gives `document`, `fetch` and the page's console; find the button by its text,
  check `getBoundingClientRect()` and press `element.click()` — that is the user's behaviour,
  not a guess from pixels.
- **An optional service is read with `get()`, never added to `inject`.** A bundle cannot import
  `@deepseek-ai/dsh-llm` by name, so the stream text is collected from `text-delta` chunks by hand — as
  `wake()` already builds a message by hand. `llm` in `inject` would keep the plugin pending on a Host
  without one.
- **A flag the caller always sends hides the callee's precedence rule.** The Host sent
  `--mode`/`--level` on every start, so "an explicit flag wins" silently overrode the suggestion the card
  had shown. Send a flag only when the person named it.
- **Do not close a stage while anything can still widen the change — the person *or* the reviewer.**
  `checks` takes a one-shot record, and the state machine refuses to rewrite it once the run has moved
  on; the only way back is `finish --cancelled` plus `start --reopen`, which costs the whole route.
  Hit twice from two sides: a stage closed on a 175-test run before the person asked for the panel half
  (176), and again before the reviewer's host-side guard was known. Before `done --stage checks`, ask
  "has everything that could still change this been consulted?", not "did my tests pass?".
- **A gate that reads one field of a two-field fact is not a gate.** `checks` carried both `passed`
  and `source` from the day it was written, and the guard read only `passed`, so 12 runs in one
  project recorded `reported` and none recorded `executed`. When a record separates a fact from a
  claim, every consumer must read the field that separates them — otherwise the distinction lives
  only in the JSON.
- **Hiding a control is not a refusal — and a guard needs a test on both sides.** The button hides
  with `!gate && run.next`, but the verb it calls checked nothing, so `/mb-gate continue` woke the
  agent past a gate that was open. A guard tested only on the refusal side can be turned into a
  blanket refusal and still pass; the test for the state it *allows* is what keeps it honest (here:
  a presence test for `gate` would refuse every run that ever opened one).
- **A test can pass for the wrong reason when its setup silently fails.** `/mb-gate` has no `gate`
  verb — opening a gate is an `mb_run` tool action — so `run(root, 'gate --kind question …')`
  returned a usage error nothing asserted, and the test exercised a state it never created. Assert
  the setup, or print the real state once; a single diagnostic found it after two wrong conclusions.
- **A test that supplies its own dictionary proves the wrong thing.** It shows the panel asks for the
  right *key*, never that the shipped table *has* it: renaming or deleting an entry left 189/189 green
  while the panel silently rendered the key name. Capture what the bundle registers
  (`ctx.locale.register`) and bind that. Two corollaries: a two-word verdict needs both words
  asserted, and `dict[key] ?? key` makes an entry whose value equals its own name (`failed: 'failed'`)
  undetectable by any value-based assertion.
- **`next` is not permission.** `mb-run.py gate` writes the gate and leaves `next` alone, and
  `answer` leaves it stale too, so "next exists" and "the run may proceed" are different facts
  (`stage: gate1, next: build` with a gate open is a real shape). Ask `gate && !decision`, never
  `next`.
- **"The screen is unreachable" and "the API does not allow it" are conclusions after exhausting the
  means.** I declared the screen unreachable when `grim` failed, while `dsh-computer-use` captures
  through the KDE portal; and I spent a night building a session bridge for a settings section when
  the platform's own contract (`SettingsSectionOwnerProps { close }`) said it gets nothing else. Load
  the platform's skill first — its slot contract is one file — and name what you tried before
  concluding.
- **When a symptom survives two plausible fixes, the cause is elsewhere — instrument, do not patch.**
  "The page says `system`, the project says `ru`" had two independent causes at once (the route fell
  back to `process.cwd()`, and `apply` reassigned `T` over the project dictionary). Each fix looked
  right alone, so the symptom's persistence was the only clue, and I read it as the fix failing.
- **A probe must exercise the branch you claim to have fixed.** "I tested CRLF" was true and useless:
  it drove the in-place edit while the append path — the one that was broken — never ran. State the
  branch, then run it.
