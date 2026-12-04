/**
 * The Client half, rendered with real React.
 *
 * The module is a `window.__ModuleLoader__` bundle, so a test has to do what the page
 * does: provide the loader, let the bundle register itself, and take the factory. React
 * comes from the caller, exactly as the browser supplies it.
 *
 * Rendering with `react-dom/server` means no effects run. The panel reads its data in an
 * effect, so these tests drive the *branches* the panel renders, and assert the small
 * behavioural contract each branch carries: what a state shows, which controls it
 * offers, and that a click sends the command the Host expects.
 *
 *     node --test dsh-plugin/test/
 */

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const here = path.dirname(fileURLToPath(import.meta.url))
const bundle = path.join(here, '..', 'client.js')

let module = null
let React = null
let bundleFactory = null

before(async () => {
  const source = await readFile(bundle, 'utf8')
  const registered = []
  const globals = globalThis
  globals.window = { __ModuleLoader__: { load: (definition) => registered.push(definition) } }
  globals.document = {
    createElement: () => ({ textContent: '', remove() {} }),
    head: { appendChild() {} },
  }
  // eslint-disable-next-line no-new-func
  new Function(source)()
  React = await import('react')
  assert.equal(registered[0].id, '@local/dsh-mb-run')
  bundleFactory = registered[0].factory
})

/**
 * Register the client plugin and capture what it contributes.
 *
 * `useState` is replaced for the render: the panel's state normally arrives from an
 * effect, which server rendering does not run. The replacement hands the component the
 * value a browser would have after loading, keyed by the initial value's shape so the
 * substitution cannot land on the wrong hook.
 */
/**
 * Register the client plugin and capture what it contributes.
 *
 * The hooks have to be substituted *before* the factory runs: the bundle destructures
 * them from the React object it is handed, so a React passed later never reaches the
 * component. The replacement hands each hook the value a browser would hold after
 * loading — the project for the first, the loaded run state for the one that starts as
 * 'loading', and `select` for the first null the picker asks for.
 */
function mountPanel({ project, data, select = null }) {
  const captured = { tab: null, dock: null, tabType: null, sent: null }
  const services = {
    slots: {
      inject: (_owner, factory) => factory(),
      register: (definition, component) => {
        if (definition.name === 'sidebar.right.pane.tab') captured.tab = component
        if (definition.name === 'conversation.input.dock') captured.dock = component
        return () => {}
      },
    },
    sessions: {
      list: {
        getSnapshot: () => ({ ids: ['s1'], byId: { s1: { cwd: project } } }),
        subscribe: () => () => {},
      },
    },
    locale: { register: () => () => {} },
    sidebarRightTabs: { register: (definition) => { captured.tabType = definition; return () => {} } },
    sidebarRight: { openTab: () => {} },
    remote: {
      commands: {
        execute: async (_session, line) => {
          captured.sent = line
          return { ok: true, value: { result: { kind: 'success', text: 'ok' } } }
        },
      },
    },
  }

  // Two hooks start as `null` in the empty state (the answer, then the selection), so a
  // position-based substitution lands on the wrong one. The marker is passed in the
  // data instead: the test names the id it wants selected, and the picker's own
  // `useState` is the only one that sees `data.__select`.
  const useState = (initial) => {
    const value = typeof initial === 'function' ? initial() : initial
    if (value === undefined) return [project, () => {}]
    if (value && value.phase === 'loading') {
      return [{ phase: 'ready', data: { ...data, __select: select }, error: null }, () => {}]
    }
    return [value, () => {}]
  }

  const instance = bundleFactory(() => ({ ...React, useState }))
  instance.apply({ ...services, effect: (fn) => fn(), get: (name) => services[name] })
  return { captured, instance }
}

const render = (component, props) => renderToStaticMarkup(createElement(component, props))

const route = ['van', 'plan', 'gate1', 'build', 'checks', 'review', 'gate2', 'reflect', 'done']
  .map((stage) => ({ stage, title: stage }))

/** A finished run, as the status route returns it. */
const finishedRun = {
  found: true,
  activeId: null,
  problems: [],
  backlog: [
    { id: 'TD-1', title: 'Починить шапку.', detail: 'Порог захардкожен.', section: 'Tech Debt', blocked: false },
    { id: 'TD-2', title: 'Отложено: ждёт решения.', detail: '', section: 'Tech Debt', blocked: true },
  ],
  run: {
    id: 'td-1', title: 'Свести дисклеймер', mode: 'refactor', level: 2, status: 'finished',
    stage: 'done', stageTitle: 'Готово', route, position: route.length - 1, updatedAt: '',
    openGate: null, checks: { passed: true, command: 'php artisan test' }, review: null,
    lessons: [], attempts: [], grants: 0,
  },
}

/** An open plan gate. */
const gatedRun = {
  ...finishedRun,
  run: {
    ...finishedRun.run, status: 'waiting', stage: 'gate1', stageTitle: 'Утверждение плана',
    position: 2, openGate: { kind: 'gate1', question: 'Утвердить план?' },
    checks: null,
  },
}

describe('Client: the tab is registered where the sidebar looks', () => {
  it('registers a tab type, a body and a composer strip', async () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    assert.equal(captured.tabType.kind, 'mb-run')
    assert.equal(captured.tabType.priority, 'extension')
    assert.equal(typeof captured.tabType.title(), 'string')
    assert.ok(Array.isArray(captured.tabType.guide) && captured.tabType.guide.length > 0)
    assert.equal(typeof captured.tab, 'function')
    assert.equal(typeof captured.dock, 'function')
  })

  it('declares the services it reads, including the namespaced one', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    // `remote.commands` must be injected on its own, or the gate buttons throw.
    assert.ok(instance.inject.includes('remote.commands'))
    assert.ok(instance.inject.includes('locale'))
  })
})

describe('Client: a finished run', () => {
  it('is a card, and ends with the backlog to pick from', () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /mb-run__card/, 'the finished run is a card, not page text')
    assert.match(html, /Задача завершена/)
    assert.match(html, /TD-1/, 'the backlog follows it')
  })

  it('offers a cross that hides it, without starting work', () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /aria-label="Скрыть завершённую задачу"/)
    // With a backlog, "В работу" belongs to the card, so a second start button is noise.
    assert.doesNotMatch(html, /Начать задачу/)
  })
})

describe('Client: an open gate', () => {
  it('shows the question and both decisions', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Утвердить план\?/)
    assert.match(html, /Утвердить/)
    assert.match(html, /На доработку/)
  })

  it('does not show the backlog while work is in progress', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /TD-1/, 'the list is noise while a task is being worked on')
  })
})

describe('Client: a stage nobody is working on', () => {
  const running = {
    ...finishedRun,
    run: {
      ...finishedRun.run, status: 'running', stage: 'van', stageTitle: 'Уточнение',
      position: 0, openGate: null, checks: null,
      stageSince: new Date(Date.now() - 45 * 60_000).toISOString(),
    },
  }

  it('offers the one action that exists: ask the agent to carry on', () => {
    const { captured } = mountPanel({ project: '/p', data: running })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Продолжить/)
    assert.match(html, /Уточнение/)
  })

  it('says how long the stage has been open', () => {
    const { captured } = mountPanel({ project: '/p', data: running })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /на стадии 4[0-9] мин/, 'a dead run must not look like a live one')
  })
})

describe('Client: no run yet', () => {
  const empty = { found: false, activeId: null, problems: [], run: null, backlog: finishedRun.backlog }

  it('lists the backlog so a task can be chosen', () => {
    const { captured } = mountPanel({ project: '/p', data: empty })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /TD-1/)
    assert.match(html, /Tech Debt/)
  })

  it('marks a held item instead of hiding it', () => {
    const { captured } = mountPanel({ project: '/p', data: empty })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /mb-run__item--held/)
    assert.match(html, /на паузе/)
  })

  it('keeps the title field for a project without a backlog', () => {
    const { captured } = mountPanel({ project: '/p', data: { ...empty, backlog: [] } })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Короткое название задачи/)
    assert.match(html, /Начать задачу/)
  })
})

describe('Client: a project whose session is unknown', () => {
  it('says so instead of guessing a directory', () => {
    const { captured } = mountPanel({ project: undefined, data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Открой разговор/)
  })
})

describe('Client: the task card', () => {
  it('shows the whole record and the two actions a person decides from', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(instance.components.TaskCard, {
      item: {
        id: 'TD-1',
        section: 'Tech Debt',
        blocked: false,
        title: 'Починить шапку.',
        detail: 'Порог захардкожен в actions-desktop.blade.php.',
      },
      busy: '',
      run: async () => {},
      note: null,
      onClose: () => {},
    })
    assert.match(html, /TD-1/)
    assert.match(html, /Порог захардкожен/, 'the record, not the one-line summary')
    assert.match(html, /Что это за задача\?/)
    assert.match(html, /В работу/)
  })

  it('says a held item will not start by itself', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(instance.components.TaskCard, {
      item: { id: 'TD-2', section: 'Tech Debt', blocked: true, title: 'Отложено.', detail: '' },
      busy: '',
      run: async () => {},
      note: null,
      onClose: () => {},
    })
    assert.match(html, /на паузе/)
  })

  it('offers a way out when a start was refused for a run already open', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(instance.components.TaskCard, {
      item: { id: 'TD-1', section: 'Tech Debt', blocked: false, title: 'Задача', detail: '' },
      busy: '',
      run: async () => {},
      note: { kind: 'error', text: 'Сейчас идёт прогон «TD-9».', busyWith: 'td-9' },
      onClose: () => {},
    })
    assert.match(html, /Показать идущий прогон/, 'a refusal must not be a dead end')
  })
})

describe('Client: the timeline intervals', () => {
  const at = (minutes) => new Date(Date.parse('2026-12-04T10:00:00Z') + minutes * 60_000).toISOString()

  const run = {
    ...finishedRun.run,
    route,
    status: 'running',
    stage: 'checks',
    timeline: {
      createdAt: at(0),
      updatedAt: at(30),
      spans: [
        { stage: 'van', status: 'done', at: at(0) },
        { stage: 'plan', status: 'done', at: at(5) },
        { stage: 'build', status: 'done', at: at(20) },
        { stage: 'checks', status: 'started', at: at(21) },
        { stage: 'checks', status: 'failed', at: at(24) },
        { stage: 'checks', status: 'started', at: at(25) },
      ],
      decisions: [],
      gateOpenedAt: null,
    },
  }

  it('gives every stage one interval, from its first attempt to its close', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const rows = instance.helpers.stageIntervals(run)
    assert.deepEqual(rows.map((r) => r.stage), ['van', 'plan', 'build', 'checks'])
    // A stage holds the time until work moved on: it opens at its own first attempt and
    // ends where the next stage opens, which is what gives a finished stage its width.
    const van = rows.find((r) => r.stage === 'van')
    assert.equal(van.start, Date.parse(at(0)))
    assert.equal(van.end, Date.parse(at(5)))
    const plan = rows.find((r) => r.stage === 'plan')
    assert.equal(plan.start, Date.parse(at(5)))
    assert.equal(plan.end, Date.parse(at(20)))
  })

  it('counts attempts and failures per stage', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const checks = instance.helpers.stageIntervals(run).find((r) => r.stage === 'checks')
    assert.equal(checks.failed, 1, 'one attempt was reported failed')
    assert.equal(checks.open, true, 'the last attempt is still open')
  })

  it('ends an open stage at the last write, not at a guess', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const checks = instance.helpers.stageIntervals(run).find((r) => r.stage === 'checks')
    assert.equal(checks.end, Date.parse(at(30)))
  })

  it('formats a duration the way a person reads it', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    assert.equal(instance.helpers.duration(40_000), '40 с')
    assert.equal(instance.helpers.duration(3 * 60_000), '3 мин')
    assert.equal(instance.helpers.duration(72 * 60_000), '1 ч 12 мин')
  })
})

describe('Client: the composer strip', () => {
  it('renders nothing when there is no run to report', () => {
    const { captured } = mountPanel({ project: '/p', data: { ...finishedRun, run: null, found: false } })
    // The strip reads its own state from an effect; without one it must stay empty
    // rather than throwing.
    const html = render(captured.dock, { sessionId: 's1' })
    assert.equal(html, '')
  })
})