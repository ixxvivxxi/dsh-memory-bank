# Reflection: FI-014 — a language setting that actually switches the panel

**Task ID:** `fi-014`
**Date:** 2026-12-11
**Complexity:** Level 2 (mode `task`)

## Summary

The plugin's settings page showed "Working language: en — taken from DSH; change it in the harness
settings", and DSH has no such switch. The setting now belongs to the plugin: a three-way choice
(follow DSH / ru / en) on `Settings → Memory Bank`, stored in the project's `memory-bank/workflow.md`
row the plugin already reads, with `Config.locale` as an optional override.

It took **three review rounds and four cancelled runs**, and almost none of that was the feature.

## What Went Well

- **The working language now reaches every consumer**: the panel card, the settings page, the run
  timeline's dates (`localeTag`) and the agent's `localeHint` all consult one precedence.
- **Every fix ended with a mutation that failed the matching test.** The three round-3 blockers and
  the round-2 ones all have one; the reviewer reproduced them independently each time.
- **Live verification, not just green tests**: with the real DSH, pressing "English" switched the
  page and the panel; pressing "Русский" switched both back; `git diff --numstat workflow.md` showed
  `1 1` — one line changed.

## Challenges

- **I spent hours building around a contract I had not read.** The `dsh-doc` skill, once I finally
  loaded it, gave the answer in one file: `SettingsSectionOwnerProps { close }` — a settings section
  gets nothing but `close`. So no session, no project, no cwd. Everything I had built to guess a
  project (props, a catalog subscription, polling, `window.__mbDebug`) was solving a problem that
  did not exist. **The skill was available the whole time.**
- **Two separate root causes hid behind one symptom** ("the page says `system`, the project says
  `ru`"): the status route ignored `Config.project` and fell back to `process.cwd()`, and `apply`
  reassigned `T = ctx.locale.bind(NS)`, shadowing the project dictionary. Fixing one never made the
  symptom disappear, which is why I kept guessing rather than measuring.
- **Twice I reported a fix as verified when I had measured the wrong branch**: my CRLF probe
  exercised the in-place edit, not the append, and my first wiring test matched text that the
  loading state also renders. The reviewer caught both.

## Lessons Learned

1. **Load the tooling skill for the platform before building against it.** A framework's slot
   contract is one file, and guessing it costs hours: the answer here was a two-line interface
   definition.
2. **When a symptom survives two plausible fixes, the remaining cause is elsewhere — instrument,
   don't patch.** The project's own lesson said this and I ignored it because each fix looked right
   in isolation.
3. **A probe must exercise the branch you claim to have fixed.** "I tested CRLF" was true and
   useless: it tested the edit path while the append path was the broken one.

## Process Improvements

- Four cancelled runs in one task is a signal about *me*, not about the route. Each restart was
  forced by the rule that a `checks` record cannot be rewritten — which is correct — but the deeper
  issue was closing `checks` before the reviewer had spoken. The lesson "do not close a stage while
  anything can still widen the change" now has a third instance.

## Technical Improvements / Follow-ups

- **A bare `| locale | system |` row is not matched**, so the append adds a second row and the read
  keeps the first: the route says it wrote, the read-back disagrees. Reachable only with an
  unbackticked row. (reviewer note 2)
- **A mixed-EOL file is normalised to CRLF** on write: no prose lost, a repair rather than damage,
  but a byte-level change nobody asked for. (note 1)
- **The `{value:'system', from:'plugin'}` combination is correct but unasserted.** (note 3)
- **The `ttl`-style lock lives in `renderLanguageRow` only**; the card inherits `projectDict` from
  the last status read. No divergence today, but the lock is in one component. (note 4)

## Feature Ideas

- The harness could expose the current project to a settings section directly; every plugin that
  needs "the project this page is about" would stop inventing its own bridge.

## Next Steps

- ARCHIVE: close FI-014, file the four notes as TD entries, commit locally.