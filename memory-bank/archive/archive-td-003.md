# TASK ARCHIVE: The mode is chosen by the change

## Metadata
- **Task ID:** `td-003`
- **Completed:** 2026-12-06
- **Complexity:** Level 2 — Simple Enhancement

## Summary

The run mode is no longer derived from the complexity level. The rule in `mb-van` § Step 4.5 is replaced
by a "what the task changes → the mode" table; the level remained an estimate of size and must agree with the decision.
The panel passes `--mode`/`--level` into the start and rejects a level outside 1–4.

## Requirements

After `ui-memory-bank`: a visual edit in one file (level 3) got `task` with two gates and four
rounds of waiting at GATE1, while the "Start task" button set `--mode task --level 2` outright, depriving VAN of the
choice. The person's decision (VAN question 2026-12-06): **the mode is chosen by the change, not by the level.**

## Implementation

### Changes Made

| File | What changed |
|---|---|
| `skills/mb-van/SKILL.md` | § Step 4.5: the "what the task changes → the mode" table decides; the level only agrees. § Step 5: `/mb-feature` is bound to what the task builds, not to the level |
| `skills/mb-autopilot/SKILL.md` | The routes are listed by mode; the rule "ask what changes, not how big it is" |
| `skills/mb-build/SKILL.md` | The phase headings are neutral to the mode |
| `memory-bank/workflow.md` | § Modes: `mode_by_change: yes` |
| `dsh-plugin/index.js` | `start` parses `--mode`/`--level`, passes them to `mb-run.py`, refuses a level outside 1–4; the flags are cut out of the task name |
| `scripts/test-mb-run.py` | The `ModeRouteTests` class: `quick` opens no gates, `task` opens `gate1`, `refactor` keeps acceptance |
| `dsh-plugin/test/host.test.mjs` | A start with flags, the default, the refusal of a level outside 1–4 |

### Architecture Decisions

The rule for choosing the mode lives in `mb-van` (the procedure) and can be refined by the project's adapter
(`mode_by_change`): that is how the project decides where the mode comes from, while the state machine only executes the
route it already knows.

### Testing

- `scripts/test-all.sh` — exit 0 (38 Python + 94 plugin), after the review edits.
- Review: two rounds, both `approved` (DeepSeek V4 Pro, then Qwen 3.7 Max), 0 blocking.
- Mutations: ignore `--mode` → fails; leave the flags in the title → fails; remove the level
  check → fails; `quick` on the `task` route → 2 failures; `refactor` without `gate2` → fails.
- **Not checked:** a live click on the start with flags in the panel.

## Documentation

- `dsh-plugin/README.md` — the start with a mode and that the flags do not land in the name.
- `dsh-plugin/test/COVERAGE.md` — the composition and the suite counters.
- `skills/*` — see the table above.

## Lessons Learned

[reflection-td-003.md](../reflection/reflection-td-003.md): a rule "saved" in one file lives
in two more — searched for by the authority carriers; do not run your own test on `start` while a run is active;
`mb-run.py check` accepts only the `checks` stage.

## Tech Debt & Follow-ups Added to Backlog

- `TD-004` — `--level -1` is not parsed, the flag stays in the task name.

## References

- Reflection: [`reflection/reflection-td-003.md`](../reflection/reflection-td-003.md)
- Predecessor: `TD-002` in `backlog.md` § Closed (closed by the person's decision)
- Commits: `2bf5584` (a visual edit in a narrow panel, separately), `9287383` (this task)