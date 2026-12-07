# TASK ARCHIVE: FI-001 — ссылки на артефакты задачи

## Metadata
- **Task ID:** FI-001 · **Completed:** 2026-12-07 · **Complexity:** Level 2

## Summary

В карточке завершённого прогона появились пути к рефлексии и архиву задачи.

## Implementation

### Changes Made
- `dsh-plugin/index.js` — `artifactsOf()` + поле `artifacts` в `describe()`; поиск по ID пункта и
  префиксу имени прогона.
- `dsh-plugin/client.js` — строки «Рефлексия» и «Архив» у завершённого прогона.
- `dsh-plugin/test/host.test.mjs` — 52 → 54 (артефакты находятся; отсутствие даёт `null`), фикстура
  научилась создавать вложенные каталоги.
- `dsh-plugin/test/client.test.mjs` — 80 → 82 (строки есть у завершённого, нет у идущего).

### Testing
- `scripts/test-all.sh`: 46 Python + 136 плагина, 0 fail.
- Мутация: убрать `artifacts` из `describe()` → падают 2 теста.

## Documentation
- `memory-bank/backlog.md` — пункт перенесён в `## Closed`.

## Lessons Learned
- Имя прогона и имя артефакта расходятся: связывать по ID, не по имени файла.
- Фикстура должна создавать каталоги, в которые пишет.

## References
- Reflection: [`reflection/reflection-fi-001.md`](../reflection/reflection-fi-001.md)

## Verification (2026-12-07, live DSH через CDP)

Прочитано **из DOM**, а не с кадра: карточка завершённого прогона содержит
`Рефлексия memory-bank/reflection/reflection-…md` и `Архив memory-bank/archive/archive-…md`.
До этого было три неверных вывода по обрезанным снимкам — исправлено, когда появился
`--remote-debugging-port`.
