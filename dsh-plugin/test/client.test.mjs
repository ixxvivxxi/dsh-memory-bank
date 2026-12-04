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

  it('says so when the checks were reported rather than run', () => {
    // `source: reported` means the caller stated the exit code; presenting that as an
    // ordinary pass would be the panel endorsing evidence nobody produced.
    const reported = {
      ...finishedRun,
      run: { ...finishedRun.run, checks: { passed: true, command: 'playwright test', source: 'reported' } },
    }
    const { captured } = mountPanel({ project: '/p', data: reported })
    assert.match(render(captured.tab, { mbSessionId: 's1' }), /не запускались, результат заявлен/)
  })

  it('does not mark an executed pass as reported', () => {
    const executed = {
      ...finishedRun,
      run: { ...finishedRun.run, checks: { passed: true, command: 'php artisan test', source: 'executed' } },
    }
    const { captured } = mountPanel({ project: '/p', data: executed })
    assert.doesNotMatch(render(captured.tab, { mbSessionId: 's1' }), /не запускались/)
  })

  it('offers a cross that hides it, without starting work', () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /aria-label="Скрыть завершённую задачу"/)
    // With a backlog, "В работу" belongs to the card, so a second start button is noise.
    assert.doesNotMatch(html, /Начать задачу/)
  })
})

describe('Client: the panel scrolls', () => {
  /**
   * The stylesheet the panel carries, taken from the bundle's own export.
   *
   * Rules are asserted against the shipped string rather than against a copy pasted
   * here: a rule that exists only in the test proves nothing. That it also reaches the
   * page is covered by 'attaches the stylesheet it carries'.
   */
  const stylesheet = () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    assert.match(instance.styles.STYLES, /\.mb-run \{/, 'the bundle carries its stylesheet')
    return instance.styles.STYLES
  }

  const rule = (selector) => {
    const start = stylesheet().indexOf(`${selector} {`)
    assert.notEqual(start, -1, `${selector} has a rule`)
    return stylesheet().slice(start, stylesheet().indexOf('}', start))
  }

  it('attaches the stylesheet it carries', () => {
    // Reading the constant alone would stay green if the effect stopped attaching it,
    // leaving the panel unstyled. Run the effect against a recorded head.
    const appended = []
    const document = globalThis.document
    const head = document.head
    document.head = { appendChild: (el) => appended.push(el) }
    try {
      const { instance } = mountPanel({ project: '/p', data: finishedRun })
      const cleanup = instance.styles.attach()
      assert.equal(appended.length, 1, 'one style element is attached')
      assert.equal(appended[0].textContent, instance.styles.STYLES)
      assert.equal(typeof cleanup, 'function', 'the effect returns its disposer')
      cleanup()
    } finally {
      document.head = head
    }
  })

  it('makes the panel itself the scroll container', () => {
    // The sidebar pane clips its tab body (`overflow: hidden`, fixed height). Unless the
    // panel scrolls, everything below the fold — the backlog and the start buttons of a
    // finished run — is unreachable, which is how the content was cut off in the GUI.
    const root = rule('.mb-run')
    assert.match(root, /height: 100%/)
    assert.match(root, /overflow-y: auto/)
  })

  it('does not give a region its own scroll inside the scrolling panel', () => {
    // Two nested scrollbars inside one pane capture the wheel mid-drag and leave dead
    // space below the shorter list, so the list keeps its natural height.
    for (const region of ['.mb-run__backlog', '.mb-run__next', '.mb-run__picker']) {
      assert.doesNotMatch(rule(region), /overflow-y/, `${region} must not scroll on its own`)
      assert.doesNotMatch(rule(region), /max-height/, `${region} must not be capped`)
      assert.doesNotMatch(rule(region), /flex: 1/, `${region} must keep its natural height`)
    }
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

describe('Client: a running stage', () => {
  const running = (minutesOpen) => ({
    ...finishedRun,
    run: {
      ...finishedRun.run, status: 'running', stage: 'van', stageTitle: 'Уточнение',
      position: 0, openGate: null, checks: null,
      stageSince: new Date(Date.now() - minutesOpen * 60_000).toISOString(),
    },
  })

  it('offers no button while the agent is on it', () => {
    // "Продолжить · Ретроспектива" under a stage that was already running read as
    // "start it" — the one thing the panel must not suggest about work in progress.
    const { captured } = mountPanel({ project: '/p', data: running(1) })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /Продолжить/)
    assert.match(html, /на стадии 1 мин/)
  })

  it('offers a quiet second chance once the stage looks abandoned', () => {
    const { captured } = mountPanel({ project: '/p', data: running(45) })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Агент не отвечает — напомнить/)
    assert.match(html, /стадия открыта 45 мин/)
    assert.doesNotMatch(html, /Продолжить ·/, 'it is a nudge, not a start')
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
  const ms = (minutes) => minutes * 60_000

  // Durations are measured by the runner (`ms`); the panel lays them on the axis. Every
  // closed attempt owns its own bar, which is what makes a retry visible.
  const run = {
    ...finishedRun.run,
    route,
    status: 'running',
    stage: 'checks',
    timeline: {
      createdAt: at(0),
      updatedAt: at(30),
      spans: [
        { stage: 'van', status: 'done', at: at(0), ms: ms(5) },
        { stage: 'plan', status: 'done', at: at(5), ms: ms(15) },
        { stage: 'build', status: 'done', at: at(20), ms: ms(1) },
        { stage: 'checks', status: 'failed', at: at(21), ms: ms(3) },
        { stage: 'checks', status: 'done', at: at(24), ms: ms(2) },
        { stage: 'checks', status: 'started', at: at(26) },
      ],
      decisions: [],
      gateOpenedAt: null,
    },
  }

  const rowsOf = (data) => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: data } })
    return instance.helpers.stageIntervals(data)
  }

  it('measures a stage by what the runner recorded, not by the gap to the next one', () => {
    const van = rowsOf(run).find((r) => r.stage === 'van')
    assert.equal(van.start, Date.parse(at(0)))
    assert.equal(van.totalMs, ms(5))
    assert.equal(van.end, Date.parse(at(5)))
  })

  it('keeps one bar per attempt, with the failure distinguishable', () => {
    const checks = rowsOf(run).find((r) => r.stage === 'checks')
    assert.deepEqual(checks.segments.map((s) => s.status), ['failed', 'done', 'open'])
    assert.equal(checks.failed, 1)
    assert.equal(checks.open, true)
  })

  it('runs an open attempt to the last write, because its end is not known', () => {
    const checks = rowsOf(run).find((r) => r.stage === 'checks')
    const open = checks.segments.find((s) => s.status === 'open')
    assert.equal(open.end, Date.parse(at(30)))
  })

  it('keeps a stage whose duration was never measured, and says so', () => {
    // A run closed by an older runner has no `ms`. The stage still happened: dropping
    // it from the chart would hide it, which is worse than showing a row without time.
    const withoutMs = {
      ...run,
      timeline: { ...run.timeline, spans: [{ stage: 'van', status: 'done', at: at(0) }] },
    }
    const [van] = rowsOf(withoutMs)
    assert.equal(van.stage, 'van')
    assert.equal(van.unmeasured, 1)
    assert.equal(van.totalMs, 0)
  })

  it('reports a stage total as measured time, not as the sum of its bars', () => {
    // The open attempt's bar runs to the end of the file; adding it to the closed
    // attempts' bars counted the same minutes twice.
    const checks = rowsOf(run).find((r) => r.stage === 'checks')
    assert.equal(checks.totalMs, ms(5), 'two closed attempts: 3 + 2 minutes')
    assert.equal(checks.end - checks.start > checks.totalMs, true, 'the bar may be longer than the time spent')
  })

  it('sorts a stage the route does not know after the known ones', () => {
    const odd = {
      ...run,
      timeline: { ...run.timeline, spans: [{ stage: 'mystery', status: 'done', at: at(1), ms: ms(1) }] },
    }
    const rows = rowsOf(odd)
    assert.equal(rows[rows.length - 1].stage, 'mystery')
  })

  it('renders the bars, the axis and the legend together', () => {
    // A closing paren once ended the outer call early, so the axis and the legend were
    // computed and never reached the tree. Rendering is the only way to see that.
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    assert.match(html, /mb-run__gbar/)
    assert.match(html, /mb-run__gaxis/, 'the axis carries the total span')
    assert.match(html, /mb-run__glegend/, 'the legend names what the colours mean')
    assert.match(html, /неудача/)
  })

  it('never places a bar beyond the axis', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    for (const m of html.matchAll(/left:([0-9.]+)%/g)) {
      assert.ok(Number(m[1]) <= 100, `left ${m[1]}% is outside the track`)
    }
  })

  it('draws a decided gate as a wait, from data the host actually sends', () => {
    // The previous version of this test set `gateOpenedAt` by hand, while the Host
    // withheld it for a decided gate — so it passed on a payload the panel never sees.
    // The run below is what `describe()` returns: `openGate: null` and the opening
    // timestamp still present.
    const decided = {
      ...run,
      openGate: null,
      timeline: { ...run.timeline, gateOpenedAt: at(8), decisions: [{ at: at(17), by: 'user', choice: 'approve' }] },
    }
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: decided } })
    const html = render(instance.components.RunTimeline, { run: decided })
    assert.match(html, /mb-run__gbar--wait/, 'a gate the user answered was still a wait')
    assert.match(html, /Решение/)
  })

  it('keeps a gate the host reports as open visible on the chart', () => {
    // The file stops being written while the run waits for a person, so the gate's
    // opening is the last write. The bar must still exist and be placed inside the
    // track — the failure mode this guards is a zero-width sliver at the right edge.
    const waiting = {
      ...run,
      status: 'waiting',
      stage: 'gate1',
      openGate: { kind: 'gate1', question: 'Утвердить?' },
      timeline: { ...run.timeline, updatedAt: at(10), gateOpenedAt: at(10), decisions: [] },
    }
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: waiting } })
    const html = render(instance.components.RunTimeline, { run: waiting })
    const wait = /mb-run__gbar--wait" style="left:([0-9.]+)%;width:([0-9.]+)%/.exec(html)
    assert.ok(wait, 'the wait row is drawn for an open gate')
    const left = Number(wait[1])
    const width = Number(wait[2])
    assert.ok(left >= 0 && left + width <= 100.01, `the wait stays inside the track: ${left}+${width}`)
    assert.match(html, /Решение/, 'the row is labelled for a person, not for the machine')
  })

  it('keeps the last bar inside the track when a minimum width is applied', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    for (const m of html.matchAll(/left:([0-9.]+)%;width:([0-9.]+)%/g)) {
      assert.ok(Number(m[1]) + Number(m[2]) <= 100.01, `bar ends at ${Number(m[1]) + Number(m[2])}%`)
    }
  })

  it('draws a bar per attempt so a retry is visible', () => {
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    assert.match(html, /mb-run__gbar--failed/)
    assert.match(html, /mb-run__gbar--open/)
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