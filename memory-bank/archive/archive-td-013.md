# TASK ARCHIVE: TD-013 — тест поллинга панели

## Metadata
- **Task ID:** TD-013 · **Completed:** 2026-12-07 · **Complexity:** Level 2

## Summary

Эффект обновления панели покрыт тестом: `jsdom` + `react-dom/client` вместо подмены хуков.

## Changes Made
- `dsh-plugin/package.json` — `jsdom` в devDependencies.
- `dsh-plugin/test/client.test.mjs` — тест эффекта: `L,V` при монтировании, `V,L` на интервале.

## Testing
- `scripts/test-all.sh`: 47 Python + 144 плагина, 0 fail.
- Мутации: не перезагружать при изменении → падает; не заводить интервал → падает.

## Lessons
- Подмена хуков в тестах проверяет имитацию, а не поведение; для эффектов нужен настоящий DOM.

## References
- Reflection: [`reflection/reflection-td-013.md`](../reflection/reflection-td-013.md)
