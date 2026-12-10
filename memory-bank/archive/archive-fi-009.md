# TASK ARCHIVE: the mode/level suggestion through `ctx.llm`

## Metadata
- **Task ID:** FI-009
- **Completed:** 2026-12-10
- **Complexity:** Level 3 — Feature

## Summary

A suggestion of `mode` and `level` for a backlog item, asked from the Memory Bank panel through the
conversation's own model, and carried into the run file by the runner. Off by default, never applied
without a second press, and honest about the gates that `autonomous: yes` removes.

## Requirements

- A model call through `ctx.llm`, answering `choice` (quick|bug|task|epic|refactor|review), `score` (1–4),
  `confidence` and a one-line reason.
- Enabled only by the `suggestModeLevel` setting; while it is off the model must not be called at all.
- Never applied on its own; the gates stay human.
- `autonomous: yes` drops every gate from the route, so the card must **say** which ones a mode loses
  rather than hide the difference or add `--autonomous` itself.
- The model is called only in the plugin; `mb-run.py` reads the answer and refuses without one.

## Implementation

### Changes Made

- `dsh-plugin/index.js` — `Config` gained `provider`, `model`, `targetModel`, `timeoutMs`;
  `suggestModeLevelFor()` (prepareCall → stream → strict parse → `{ok, suggestion}` or
  `{ok:false, code, reason}`); the `/mb-run/suggest` route with its guard order (setting → model service →
  item → route); `settings.suggestion` in the status payload. The `/mb-gate start` handler now sends
  `--mode`/`--level` only when the person named them, and forwards `--suggest --from-suggestion`.
- `dsh-plugin/client.js` — the `Suggestion` block on `TaskCard`: the answer with its confidence and
  reason, the gates warning driven by `props.autonomous`, and a separate "Start with these" press. ru/en
  strings and one CSS rule.
- `schemas/run.schema.json` — an optional `suggestion` object (additive; every existing run re-validated).
- `scripts/mb-run.py` — `--suggest` / `--from-suggestion`, `load_suggestion()` with its refusals,
  `--mode`/`--level` default to `None` with the documented `task`/`2` applied after a suggestion,
  `fallback_check` knows the field.
- `dsh-plugin/README.md` — the feature, with what it does not do.
- Tests: `dsh-plugin/test/host.test.mjs` (+24 cases), `client.test.mjs` (+5),
  `scripts/test-mb-run.py` (+4).

### Architecture Decisions

- **Optional service, not required.** `llm` is read with `ctx.get()`; in `inject` it would keep the whole
  plugin pending on a Host without a model.
- **Mode list and gates from `schemas/routes.json`**, so the prompt cannot drift from the runner.
- **The runner never calls a provider.** A second client would need a second copy of the credentials.

### Testing

- `scripts/test-all.sh`: **51 Python + 175 plugin, all pass**, 2026-12-10, working tree with the
  uncommitted FI-008 changes present. Re-run after the review-era comment edit, also green.
- Mutation checks: every new guard removed once and the suite went red (5 host, 4 runner, 2 client).
  `fallback_check` was not caught at first; a test was added.
- Manual verification (CDP, live Host, 2026-12-10): the route answered `task · level 2 · 0.95`; the panel
  tab showed the card; "Suggest the mode and level" was pressed and the block appeared with the gates
  warning. The backlog was reachable only because the page's `fetch` was served a finished-run copy of the
  real payload — no run file was touched, and the patch was reverted.
- **Not verified:** "Start with these" against a real run file; the conversation-model fallback.

## Documentation

- `dsh-plugin/README.md` — the suggestion and its limits, under "What appears in the interface".
- `memory-bank/context.md` — the rule that `autonomous: yes` erases every gate from the route.
- `memory-bank/lessons.md` — three lessons (optional service via `get()`; a flag the caller always sends;
  render tests substitute `useState`).

## Lessons Learned

1. An optional service is read with `ctx.get()`, never added to `inject`; a bundle cannot import
   `@deepseek-ai/dsh-llm`, so stream text is collected by hand.
2. A flag the caller always sends hides the callee's precedence rule — send `--mode`/`--level` only when
   the person named them.
3. Panel component tests substitute `useState`, so a press cannot be reached through them.

## Tech Debt & Follow-ups Added to Backlog

- **FI-010** — surface the run's suggestion provenance (`describe()`, `cmd_status`, the card's press).
- **FI-011** — cover the suggestion timeout; align `fallback_check` with the schema for `confidence`.

## References

- Reflection: [`../reflection/reflection-fi-009.md`](../reflection/reflection-fi-009.md)
- Plan and results: [`../tasks/fi-009.md`](../tasks/fi-009.md)
- Creative: N/A