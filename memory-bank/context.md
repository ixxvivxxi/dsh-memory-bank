# Context

**Active task:** *(none)* — Ready for next task — use `/mb-van`.

Carry into the next session: `mountPanel` takes `language` and binds the dictionaries the bundle
registers (`locale.register`), never an injected copy — an injected copy cannot see a renamed key.
Residual: an entry whose value equals its key (`failed: 'failed'`) is undetectable by value, so the
harness needs a sentinel fallback (TD-024); an unknown language tag silently binds an empty table
(TD-025).

## What is important to know before starting

- The repository is the Memory Bank plugin itself: the skills, the state machine, the schemas and the DSH plugin.
- Editing the Host part (`dsh-plugin/index.js`) requires restarting DSH; the Client (`client.js`) — F5.
- `dsh-plugin` is connected by a symlink (`~/.dsh/local-bundles/dsh-mb-run -> dsh-plugin`), so client edits
  reach a live DSH after a page reload; including when working through a subagent.
- Tests are the only gate: `scripts/test-all.sh` (43 Python + 119 plugin at the end of `TD-008`).
- **Verification on screen.** The Memory Bank tab has no URL, but it can be captured with the `dsh-computer-use`
  plugin helper: `python3 ~/.dsh/profiles/web/node_modules/dsh-computer-use/xw.py screenshot <path>`
  (KDE Wayland portal), and driven with `xw.py click <x> <y>`, `key <combo>`. Before saying "the screen is unreachable"
  try this path; still ask for permission.
- `mb-run.py start`: the project is accepted before and after the subcommand, `--title` is required. The old form silently
  exited with code 0 without writing a run.
- **The run on screen is the one that moved last, compared as a date** (`shownRun`, `index.js`). The card,
  the backlog row states and the version fingerprint all use it — do not add a fourth pick. A closed run
  does not block a start, and the panel has "Close the run" for a stage the agent abandoned.
- **`autonomous: yes` removes every gate in the route** (`route()`, `mb-run.py:194`), so a run's mode is
  the only thing that survives; anything named "epic" here runs the `task` stages minus gate1/gate2.
- Foreign JSON in `memory-bank/.run/` breaks `status`/the panel entirely — write reviewer verdicts outside `.run/`
  (`TD-005`).
- **The run filename is load-bearing now:** `start` refuses if the file is taken, and `--reopen` keeps
  the previous record as `<slug>.<n>.json`. The panel passes `--reopen` on both start paths.
- Record checks into the run only through `mb-run.py check`, otherwise `done --stage checks` will refuse.
- `mb-run.py done` moves the run straight to `done`, so ARCHIVE comes after the run is closed.
- Make multi-line file edits by line indices with verification (`grep` + `node --check`): `str.replace`
  silently failed twice in that task and cut a line once.