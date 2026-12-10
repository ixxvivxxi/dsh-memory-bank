# Reflection: the mode/level suggestion through `ctx.llm`

**Task ID:** FI-009
**Date:** 2026-12-10
**Complexity:** Level 3

## Summary

A suggestion of `mode` and `level` for a backlog item, in two passes: the panel asks the conversation's
model through `ctx.llm` and shows the answer with its confidence, and the runner reads the answer the
panel produced (`--suggest --from-suggestion`) into the run file. The switch is off by default, and a
test counts the calls to prove the model is not touched while it is off. Delivered: 175 plugin tests,
51 Python tests, one independent review round, and a screen check on the live Host.

## What Went Well

- **The guard order in the route came out right the first time.** Setting → model service → item → route,
  each with its own message. The operator behind the button reads a sentence, not a stack trace.
- **The prompt is generated from `schemas/routes.json`**, so the mode list and the gate count cannot drift
  from what the runner actually does. The test compares the answer against that file's own contents.
- **The end-to-end test was worth writing.** It drove `start … --suggest --from-suggestion <file>` through
  the real command handler and caught a defect nobody would have seen by reading: the Host sent
  `--mode`/`--level` on **every** start, so the runner's "an explicit flag wins" rule silently overrode
  the suggestion the card had just displayed.
- **The person's decision about autonomy was carried literally.** With `autonomous: yes` the runner drops
  every gate, so the card names the gates that would be lost and never adds `--autonomous` itself. The
  live screen shows exactly that sentence.

## Challenges

- **`@deepseek-ai/dsh-llm` cannot be imported by a bundle.** `BlockAssembler` was the natural tool for
  collecting the stream; resolution fails at module level, so the text is collected from `text-delta`
  chunks directly, the way `wake()` already builds a message by hand.
- **The live Host answered `NO_ROUTE` with an empty `provider`/`model`.** Whether the agent route is
  reachable through `scoped.get('agents')` was never established: there is no inspector port on the
  running process, and attaching one would have killed the person's session. The fix went to the message
  only, because a code change under an unknown cause is a guess.
- **The panel does not draw the backlog while a run is in progress**, so reaching the card mid-task needed
  a substituted `fetch` that served a finished-run copy of the real payload. The task record says so.

## Lessons Learned

1. **A model call is a service lookup, not a module import.** `ctx.get('llm')` inside the branch that needs
  it; putting `llm` in `inject` keeps the whole plugin pending on a Host without one.
2. **A parameter that has always been sent can hide a precedence rule.** The Host always sent
  `--mode`/`--level`; sending them only when the person names them is what lets the runner's rule work.
3. **The screen finds what the render tests cannot.** The panel's component tests substitute `useState`, so
  a press is unreachable there; a direct call of the component checks the command line but not that the
  button appears.

## Process Improvements

- The mutation check earned its keep twice: it found `fallback_check` untested, and it proved the
  client's autonomy warning was not decoration.
- Writing the `NO_ROUTE` message from what was **measured** rather than from what was assumed is the pattern
  to keep: the first version blamed a setting that may well have been correct.

## Technical Improvements / Follow-ups

- **FI-010** — `run.suggestion` is recorded but never surfaced: `describe()` omits it, `cmd_status` does
  not print it, and the card's press sends only `--mode`/`--level`, so such a run stores
  `suggestion: null`. `python3 scripts/mb-run.py status .` shows no provenance line.
- **FI-011** — the timeout path has a code (`MB_SUGGESTION_TIMEOUT`) and no test: `grep -n "TIMEOUT"
  dsh-plugin/test/*.mjs` finds nothing. `fallback_check` validates `choice` and `score` but not
  `confidence` (`scripts/mb-run.py`, the `kind == "run"` branch).
- The `--from-suggestion` regex cannot match a quoted path containing spaces — reachable only by a
  hand-typed command, never by the panel.
- Two run files violate the schema **before** this change (`memory-bank/.run/fi-003.json` has `timeline`,
  `td-001-memory-bank-dsh.json` has `note`); both fail `jsonschema` against `HEAD`'s schema too.

## Feature Ideas

- **FI-012 (idea)** — show the suggestion's confidence and reason in `status` for the agent, so VAN can see
  what the model proposed when it started from the chat rather than from the panel.

## Next Steps

- `/mb-archive` — close FI-009, move its backlog entry to the closed section, commit.
- FI-010 and FI-011 are already in `backlog.md` with their own IDs.