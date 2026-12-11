# TASK ARCHIVE: FI-014 — a language setting that belongs to the plugin

## Metadata
- **Task ID:** `fi-014`
- **Completed:** 2026-12-11
- **Complexity:** Level 2 — Simple Enhancement (mode `task`)

## Summary

The plugin's settings page showed "Working language: en — taken from DSH; change it in the harness
settings", and DSH has no such switch. The setting now belongs to the plugin: a three-way choice
(follow DSH / ru / en) on `Settings → Memory Bank`, stored in the project's `memory-bank/workflow.md`
row the plugin already reads, with `Config.locale` as an optional override. The panel card, the
settings page, the timeline dates and the agent's hint all consult one precedence.

## Requirements

From the user's request ("установи русский для memory bank в этом проекте") and the follow-up:
a language setting **of the plugin**, not of DSH, that actually switches the panel.

## Implementation

### Changes Made

| File | Change |
|---|---|
| `dsh-plugin/index.js` | `Config.project` declared (it was read but never offered); `Config.locale` added; `describeLanguage` is the single precedence (plugin config → project row → host); `writeProjectLocale` edits only the `locale` row **inside the Parameters table**, detecting the line ending and matching the table's column count; `POST /mb-run/locale` is a `handler` (a `resource` answers GET only) that refuses 409 without a named project, 400 for an unknown language, 405 for any other method, 413 past 8 KB; both status routes now honour `defaultProject` before `process.cwd()`; the agent `localeHint` uses the same precedence. |
| `dsh-plugin/client.js` | `projectDict` outranks the host binding in `T` (which `apply` used to shadow outright); `localeTag` follows the same order so dates match the text; `renderLanguageRow` shows three buttons, marks and disables the active one, and **locks all three when the value comes from the plugin config**, saying where it comes from instead of reporting a save that changed nothing. |
| Tests | Host: the row is written inside the table only, CRLF survives an append, the appended row matches the column count, an unknown value and a nameless project are refused, the configured project is used. Client: three buttons, the active one marked, the locked state, `localeTag` per language, the page wiring asserted from the source. |
| `memory-bank/*` | Task record, lessons, backlog, reflection, archive. |

### Architecture Decisions

- **`workflow.md` is the store.** The plugin already parses that row, so a second store would drift;
  a project-scoped setting in the project's own file also survives a DSH restart.
- **The language is applied in the panel, not through `ctx.locale.setLocale`.** That one switches the
  whole harness; changing every other panel to satisfy one project's setting is not what the setting
  means.
- **A settings section has no session.** DSH hands it only `close` (`SettingsSectionOwnerProps`), so
  the project comes from `Config.project` through the status answer — no session, no cwd, no guessing.

### Testing

- `scripts/test-all.sh`: **209/209**, exit 0, 2026-12-11, recorded as `source: executed`.
- Mutations (each caught by its own test): removing the `defaultProject` fallback, restoring the
  `T = ctx.locale.bind` shadow, removing the `localeTag` project branch, dropping the 409 refusal,
  forcing the EOL to `\n`, appending a fixed-width row, and unlocking the plugin-config state.
- **Live verification (CDP, real DSH):** the page rendered `Рабочий язык | ru | Как в DSH | Русский |
  English | Задан для этого проекта`; pressing "English" switched the page **and** the panel, pressing
  "Русский" switched both back; `git diff --numstat memory-bank/workflow.md` was `1 1`.
- Three review rounds. Rounds 1 and 2 were rejected (7 and then 3 blocking items); round 3 was
  approved with 0 blocking and 5 notes.

## Documentation

- `dsh-plugin/test/COVERAGE.md` — the language control, its locked state and the date tag.
- `README.md` / `dsh-plugin/README.md` — not updated: neither describes the settings page.

## Lessons Learned

1. **Load the platform's skill before building against it.** `dsh-doc` gave the slot contract in one
   file; hours went into bridging a session that is never provided.
2. **When a symptom survives two plausible fixes, the cause is elsewhere — instrument, do not patch.**
3. **A probe must exercise the branch you claim to have fixed.**

## Tech Debt & Follow-ups Added to Backlog

- **TD-026** — a bare unbackticked `locale` row is not matched, so the append duplicates it.
- **TD-027** — a mixed-line-ending file is normalised to CRLF on write.
- **TD-028** — two test gaps: the `{system, plugin}` combination, and source-grep wiring tests.

## References

- Reflection: [`reflection/reflection-fi-014.md`](../reflection/reflection-fi-014.md)
- Creative: not applicable (Level 2)