# Ландшафт memory-bank / workflow-плагинов — декабрь 2026

Проверено через GitHub API 2026-12-01. Цифры и даты — из ответа API, не по памяти.

## Upstream

| Проект | Stars | Последний коммит в main | Состояние |
|---|---|---|---|
| [vanzan01/cursor-memory-bank](https://github.com/vanzan01/cursor-memory-bank) | 3 056 | **2026-01-07** | Заморожен. 9 открытых issues без ответа мейнтейнера. Формат `.cursor/rules` + custom modes |

Наш форк ушёл от upstream ещё в 2026: скилы вместо isolation_rules, DSH-адаптер вместо Cursor modes.
Обновления оттуда не приходят и не нужны.

## Альтернативы того же класса

| Проект | Stars | Push | Что это | relevance |
|---|---|---|---|---|
| [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 56 016 | 2026-12-01 (v7.1.0) | Agile AiDD: персоны-агенты, ticket tree, SKILL.md, `_bmad/` | Единственный зрелый проект, нативно решающий «один набор на несколько репо» |
| [github/spec-kit](https://github.com/github/spec-kit) | 153 318 | 2026-12-01 | Spec-driven development toolkit | Другой класс: spec → implementation, не persistent memory |
| [ruvnet/ruflo](https://github.com/ruvnet/ruflo) (бывш. claude-flow) | 82 742 | 2026-12-01 | Multi-agent orchestration + vector memory, MCP | Runtime-харнесс, не документационный флоу |
| [eyaltoledano/claude-task-master](https://github.com/eyaltoledano/claude-task-master) | 28 587 | 2026-04-28 | Task management, MCP | Стагнирует 7 месяцев |
| [buildermethods/agent-os](https://github.com/buildermethods/agent-os) | 5 655 | 2026-10-07 | Инъекция стандартов кодовой базы + specs | Дополнение, не замена; multi-project не решает |
| Cline Memory Bank | — | — | Встроенная концепция IDE-расширения | Не экспортируется в другие среды |

### BMAD v7.1 — что именно он решает

Из [release notes v7.1.0](https://github.com/bmad-code-org/BMAD-METHOD/releases/tag/v7.1.0) (2026-11-30):

- Весь конфиг в `{project-root}/_bmad/`; машинный `~/.bmad/` **удалён**, чтобы настройки не протекали
  между проектами.
- **Polyrepo workspaces:** несколько репозиториев делят один workspace `_bmad/` через общий родительский
  каталог или `git config bmad.workspace <path>`; до 7 слоёв конфигурации.
- Git worktrees наследуют конфиг основного чекаута по `.git → gitdir → commondir`.
- `core.standalone = true` / `--no-workspace` изолирует репозиторий; standalone-скилы работают вообще без
  `_bmad/`.
- Кросс-скиловые правила `rules.toml` / `rules.user.toml`, кастомизация без форка.

Это ровно наша задача. Но цена переезда — принять чужую методологию (персоны, ticket tree, facilitation
engine) вместо обкатанных формулировок, которые вытачивались месяцами на реальных задачах.

## Дистрибуция: как сейчас принято

| Способ | Оценка |
|---|---|
| **Симлинки из одного репо в `.agents/skills/`** | Работает во всех харнессах, читающих эту конвенцию. Выбрано здесь |
| [`npx skills add ./local-dir`](https://github.com/vercel-labs/skills) (41 606★, push 2026-12-01) | Готовый CLI: локальный источник, симлинки или копии, `skills-lock.json` с content-hash, `skills check` для CI, `-g` для глобальной установки. Совместим с нашим форматом |
| Home-install (`~/.agents/skills`) | Одна установка на машину; так подключён BMB. Минус: не видно другому разработчику и CI |
| Claude Code plugin marketplace | Работает для Claude; приватные наборы неудобны |
| Git submodule | Конфликты при обновлениях, боль в CI |
| npm-пакет + postinstall | Только для JS-проектов; Laravel мимо |

DSH сканирует корни в порядке: `<project>/.dsh/skills` → `<project>/.agents/skills` → `customSkillDirs` →
`~/.dsh/skills` → `~/.agents/skills`. Симлинки на каталоги резолвятся (`nodeEntryKind` следует за ссылкой),
watcher подхватывает изменения без рестарта.

## Решение

**Остаться на своём флоу, консолидировать упаковку.** Обоснование:

1. Проблема была не в методологии, а в том, что одна процедура лежала в 18 местах и версии разъехались
   по времени (hotels обновлён сегодня, desk — 24 ноября, profmed — 17 ноября, с разными правилами
   автономии).
2. Формат уже совпадает с экосистемным (Agent Skills), так что переносимость даром.
3. Переезд на BMAD даёт активного мейнтейнера, но требует выбросить работающие формулировки и переучиться.
   Выигрыш не окупает риск регрессии на обкатанном флоу.

**Что стоит взять у BMAD позже, если понадобится:** идея кросс-скиловых правил одним файлом
(`rules.toml`) и явные слои personal/workspace/project. Наш адаптер `workflow.md` — уже упрощённая версия
этого, только в Markdown и без рантайма.

**Если когда-нибудь захочется уйти от ручных симлинков:** `npx skills add ~/projects/dsh-memory-bank` даст
lock-файл и проверяемые обновления без смены формата.