# TASK ARCHIVE: TD-008 — a repeat start does not erase the run

## Metadata
- **Task ID:** TD-008
- **Completed:** 2026-12-07
- **Complexity:** Level 1 — Quick Fix (the run mode `task`, three review rounds)

## Summary

A second start of the same item from the panel no longer overwrites the run file: `start` refuses with the
name of the file, the status and the stage, and a repeat is done with the **«Ещё раз»** ("Once more") button on the item's card or
`/start <ID> --reopen`; the previous record is renamed to `<slug>.<n>.json` and stays alongside.
The panel passes the flag on both start paths, and the `mb_run` tool declares it in `parameters`.

## Requirements

From the backlog: a repeat start of the same item overwrites the run file, wiping the history of the finished
run (`.run/` is not in git, there is nothing to restore from). Expected: `start` refuses on a taken name; a repeat
through `--reopen` keeps the previous record.

## Implementation

### Changes Made

| File | What |
|---|---|
| `scripts/mb-run.py` | `cmd_start`: a refusal if `<slug>.json` exists (the status, the stage, the path, a hint); the `--reopen` flag — the previous file is renamed to `<slug>.<n>.json`; the docstring describes both rules |
| `scripts/test-mb-run.py` | 41 → 43: the refusal on a finished one (the file byte-for-byte) and `--reopen` keeping the previous record |
| `dsh-plugin/index.js` | the panel passes `--reopen` on both paths (`/start … --reopen`, `mb_run` with `reopen: true`), the flag is cut out of the title, `reopen` is declared in the tool's `parameters` |
| `dsh-plugin/client.js` | on the item's card — a «Ещё раз» ("Once more") button next to «В работу» ("Take into work"); `run()` appends the arguments to the command |
| `dsh-plugin/test/host.test.mjs` | 47 → 48: a repeat through the panel keeps the previous record |
| `dsh-plugin/test/client.test.mjs` | → 71: the card offers a repeat and passes `--reopen` |
| `README.md`, `dsh-plugin/README.md`, `dsh-plugin/test/COVERAGE.md` | the rule and the counters |

### Architecture Decisions

**A refusal + an explicit repeat, not a silent overwrite and not "name it differently".** The first version's plan proposed
"a repeat under another name" — the reviewer showed that this is not workable from the panel: it always starts
the item by its title. Hence `--reopen`, which **keeps** the previous file rather than deleting it.

### Testing

- `scripts/test-all.sh`: **43 Python + 119 plugin, 0 fail** — `source: executed`, the run record
  2026-12-07 06:53 UTC; the executable files did not change after it (verified with `find -newer` and hashes).
- Mutations: remove the rename → the python test fails; remove the flag from the panel's argv → the host test fails;
  remove `--reopen` from the button → the client test fails; disable the refusal → the overwrite test fails.
- Through the panel: "Take into work" → success; a repeat → a refusal; "Once more" → success, `td-008.json` + `td-008.2.json`,
  the saved record `cancelled`.
- Review: three rounds, the last — `approved`, 0 blocking.

## Documentation

- `README.md` — the start rule: a refusal on a taken file, a repeat through `--reopen`.
- `dsh-plugin/README.md` — how to repeat an item from the panel.
- `dsh-plugin/test/COVERAGE.md` — 43 / 48 / 71 and the new guarantees.
- `memory-bank/lessons.md` — two lessons.

## Lessons Learned

1. A guard that cuts off the user's only path is a breakage, not a guard.
2. Confirm the test numbers in the records with the last run: twice 117 was recorded instead of 119.

## Tech Debt & Follow-ups Added to Backlog

- **TD-009** — an item with a paired ID (`TD-3 / TD-4`) starts even though it is marked "needs a decision" (found by
  the reviewer, reproduced, a pre-existing defect).
- **TD-010** — a Cyrillic title gives the slug `task`.
- `FI-004` was moved to "Feature Ideas" (it had lain in Tech Debt by mistake).

## References

- Reflection: [`reflection/reflection-td-008.md`](../reflection/reflection-td-008.md)
- Task record: [`tasks/td-008.md`](../tasks/td-008.md)