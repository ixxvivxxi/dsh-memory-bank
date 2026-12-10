# TASK ARCHIVE: TD-014 — the checks stage accepted a reported result as proof

## Metadata
- **Task ID:** `td-014`
- **Completed:** 2026-12-10
- **Complexity:** Level 2 — Simple Enhancement (mode `bug`)

## Summary

`done --stage checks` closed the checks stage on a check recorded as `source: reported` — a result
nobody ran, which `schemas/run.schema.json` itself describes as "nothing proves it was run". The
guard read only `passed` and never `source`, so the distinction the record made existed only in the
JSON. The fix adds `--manual`, the caller's declaration that a check genuinely cannot be wrapped,
and makes the gate refuse a `reported` result without it — naming the declaration in `status` and on
the panel so an undeclared claim cannot pass silently.

## Requirements

From the backlog item: make `done --stage checks` require `executed` for the commands the adapter
declares scriptable, and let `reported` through only for what genuinely cannot be wrapped. The user chose the
implementation by flag (`--manual`) plus surfacing the state, rather than by parsing the adapter.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `scripts/mb-run.py` | `cmd_check` gains `--manual`, refused together with a wrappable `--command`; `manual` is recorded only for a reported result. The `cmd_done` checks-gate refuses `reported` without `manual` and names both ways out. `cmd_status` labels three origins: bare (`executed`), `(reported, not executed)`, `(reported by hand)`. |
| `schemas/run.schema.json` | `checks.manual` — optional boolean, described as the declaration that lets a reported result complete the stage. Backwards compatible: older blocks without the field still validate. |
| `scripts/test-mb-run.py` | 4 new tests; `test_a_reported_exit_code_is_recorded_as_reported_not_executed` updated to pass `--manual`. |
| `skills/mb-build/SKILL.md` | The `--manual` escape hatch and the new refusal documented next to `--exit-code`. |
| `skills/mb-van/SKILL.md` | Runtime contract: two rules — a wall that needs a human is asked for help with instructions, and every question is re-anchored in the problem before it is asked. (Carried in from the preceding investigation.) |
| `dsh-plugin/index.js` | The `checks` payload carries `manual`. |
| `dsh-plugin/client.js` | The card names a manual report `by hand — declared unwrappable`, in RU and EN. |
| `dsh-plugin/test/client.test.mjs` | One rendering test for the manual label. |
| `dsh-plugin/test/COVERAGE.md` | The coverage line distinguishes a manual report from an unproven one. |
| `memory-bank/*` | Task record, context, backlog, reflection, archive. |

### Architecture Decisions

- **The escape hatch is a declaration, not a detection.** Nothing can tell from a run file whether a
  check was genuinely unwrappable, so the caller must say so. The choice was a flag on `check`
  rather than teaching `mb-run.py` to parse the adapter's § Checks: the adapter is prose, and a
  parser for it would become a second source of truth.
- **The declaration is made visible, not just accepted.** A flag that silently unlocks a gate only
  moves the problem; `status` and the panel naming it is what makes an abuse observable.
- **A reported check still completes the stage when declared manual** — the pre-existing behaviour,
  preserved deliberately: a watched browser check is legitimate and cannot be wrapped.

### Testing

- `scripts/test-all.sh`: 176/176 plugin + 55/55 Python — exit 0, 2026-12-10, local Node 24 / Python 3.
  Recorded in the run file as `source: executed` (not `reported`) — the fix applied to its own record.
- Mutation checks, all restored: disabling the new gate → 1 failure; forcing `manual: false` → 2
  failures; removing the client's manual branch → the new rendering test is the only failure.
  Reproduced independently by the reviewer, plus a fourth on the client label.
- Manual verification: the live panel was read through CDP — the checks fact block renders
  `Checks | пройдены | ./scripts/test-all.sh`. This also exposed TD-017 (a hardcoded Russian string).

## Documentation

- `dsh-plugin/test/COVERAGE.md` — the panel-labelling line now covers the manual case.
- `skills/mb-build/SKILL.md` — the checking contract with the escape hatch.
- `README.md` / `dsh-plugin/README.md` — not updated: neither described the checks contract.

## Lessons Learned

1. **Do not close a stage while the person can still widen the change.** `checks` takes a one-shot
   record; the state machine refuses to rewrite it once the run has moved on. This task lost a full
   route pass to that mistake (cancelled, then repeated with `--reopen`).
2. **A gate that reads one field of a two-field fact is not a gate.** The record carried `passed` and
   `source` from the start; the guard read one.

## Tech Debt & Follow-ups Added to Backlog

- **TD-015** — `checks.manual` reaches the Host payload but no test pins it.
- **TD-016** — One refusal assertion is weaker than it reads (a token both messages share).
- **TD-017** — The panel hardcodes `'пройдены'`/`'упали'` at `client.js:685` instead of `T(...)`.
- **FI-012** — The panel cannot start a stage, so it is never self-sufficient.

## References

- Reflection: [`reflection/reflection-td-014.md`](../reflection/reflection-td-014.md)
- Creative: not applicable (Level 2, no design decisions)