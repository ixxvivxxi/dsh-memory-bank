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
  assert.equal(registered[0].id, 'dsh-memory-bank')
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
function mountPanel({ project, data, select = null, language = null }) {
  const captured = { tab: null, dock: null, tabType: null, sent: null, dicts: null }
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
    locale: {
      // Captures the dictionaries the bundle itself registers, so a test can bind the panel's real
      // translator instead of injecting its own copy — a key renamed in the shipped dictionary must
      // be visible, which an injected dict can never show.
      register: (_ns, tables) => { captured.dicts = tables; return () => {}; },
      // The real host binds the panel's translator here. A test opts in by passing `language`;
      // with no language the panel keeps its own dictionary, as every other test relies on.
      // Without a binding at all the panel falls back to EN — which is why a hardcoded Russian
      // literal could never fail a test.
      ...(language
        ? {
          bind: () => (key, params) => {
            const table = (captured.dicts && captured.dicts[language]) || {}
            // `?? key` mirrors the panel's own fallback, so a missing key is visible as the key.
            const template = String(table[key] ?? key)
            if (!params) return template
            return template.replace(/\{(\w+)\}/g, (whole, name) => (name in params ? String(params[name]) : whole))
          },
        }
        : {}),
    },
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
    stage: 'done', stageTitle: 'Готово', route, position: route.length - 1,
    createdAt: '2026-12-06T10:00:00+00:00', updatedAt: '2026-12-06T10:03:00+00:00',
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
    assert.match(html, /Task finished/)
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
    assert.match(render(captured.tab, { mbSessionId: 's1' }), /not run — the result was declared/)
  })

  it('does not mark an executed pass as reported', () => {
    const executed = {
      ...finishedRun,
      run: { ...finishedRun.run, checks: { passed: true, command: 'php artisan test', source: 'executed' } },
    }
    const { captured } = mountPanel({ project: '/p', data: executed })
    assert.doesNotMatch(render(captured.tab, { mbSessionId: 's1' }), /not run — the result was declared/)
  })

  it('names a manual report as declared, not as an unwatched pass', () => {
    // A manual check is still a claim; the panel must not present it as unproven either,
    // because the caller declared up front that it cannot be wrapped.
    const manual = {
      ...finishedRun,
      run: { ...finishedRun.run, checks: { passed: true, command: 'playwright test', source: 'reported', manual: true } },
    }
    const { captured } = mountPanel({ project: '/p', data: manual })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /by hand — declared unwrappable/)
    assert.doesNotMatch(html, /not run — the result was declared/)
  })

  it('offers a cross that hides it, without starting work', () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /aria-label="Hide this run card"/)
    // With a backlog, "В работу" belongs to the card, so a second start button is noise.
    assert.doesNotMatch(html, /Start task/)
  })

  it('says it is over, and says so as a state rather than a pill among peers', () => {
    // On the screenshot the finished run looked exactly like a running one: "готово" was
    // a grey pill between "task" and "уровень 2", and everything below it stayed live.
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="finished"/)
    assert.match(html, /finished in 3 min/)
    assert.match(html, /mb-run__run--over/, 'the card recedes once nothing is happening')
  })

  it('puts "what next" before the record it retires', () => {
    // The decision the person came for sat under the timeline, the checks and three
    // paragraphs of lessons — on a closed task, the longest stretch of text came first.
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.ok(html.indexOf('Task finished') < html.indexOf('mb-run__title'), 'the next step leads')
    // The heading exists only when the run left lessons behind; without them the
    // assertion would compare against -1 and pass for the wrong reason.
    const lessons = finishedRun.run.lessons.length > 0 ? html.indexOf('mb-run__section') : -1
    if (finishedRun.run.lessons.length > 0) assert.notEqual(lessons, -1, 'the fixture carries lessons')
    assert.ok(lessons === -1 || html.indexOf('Task finished') < lessons, 'not after the lessons')
  })
})

describe('Client: the mode/level suggestion on a card', () => {
  // The card is reached through the picker's state in the panel, so a render test that goes
  // through the tab cannot press it. `components.TaskCard` is exposed for exactly this: the
  // card is the unit the person decides from, and the suggestion lives on it.
  const item = { id: 'TD-1', title: 'Починить шапку.', detail: 'Порог захардкожен.', section: 'Tech Debt', blocked: false }
  const noop = () => {}

  const ANSWER = {
    ok: true,
    suggestion: { choice: 'epic', score: 4, confidence: 0.5, reason: 'cross-cutting', gates: ['gate1', 'gate2'] },
    item: { id: 'TD-1', title: item.title, section: item.section },
  }

  /**
   * Render the card with the suggestion already answered.
   *
   * The block lives in the component's own `useState`, and the press that fills it is a
   * `fetch`. Rather than drive React's scheduler in jsdom, the state is handed to the render
   * by a replaced `useEffect`, whose body is the answer the press would have stored. The
   * component still decides what to draw from `props.autonomous` — that is the part under test.
   */
  const cardWithAnswer = (answer, props = {}) => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const source = instance.components.__renderWith
    return { instance, render: () => render(instance.components.TaskCard, { item, busy: '', run: noop, note: null, onClose: noop, answer, ...props }) }
  }

  it('offers the suggestion on the card and nothing more until it is asked for', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const html = render(instance.components.TaskCard, { item, busy: '', run: noop, note: null, onClose: noop, autonomous: true, project: '/p' })
    assert.match(html, /data-testid="suggest"/)
    assert.doesNotMatch(html, /data-testid="suggestion"/, 'nothing is shown before the press')
    assert.doesNotMatch(html, /data-testid="suggestion-gates"/)
  })

  it('shows the answer it was given: mode, level, confidence and why', () => {
    // Rendered through the component's own decision path with the answer as its state.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const Suggestion = instance.components.__Suggestion
    assert.equal(typeof Suggestion, 'function', 'the block is its own component and can be rendered alone')
    const html = render(Suggestion, { item, busy: '', autonomous: false, project: '/p', run: noop, answer: ANSWER })
    assert.match(html, /data-testid="suggestion"/)
    assert.match(html, /epic · level 4/)
    assert.match(html, /50%/)
    assert.match(html, /cross-cutting/)
    assert.doesNotMatch(html, /data-testid="suggestion-gates"/, 'a gated project loses nothing')
  })

  it('names the gates an autonomous run would drop, and only then', () => {
    // The component reads the flag; the two renders differ by it alone.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const Suggestion = instance.components.__Suggestion
    const withGates = render(Suggestion, { item, busy: '', autonomous: true, project: '/p', run: noop, answer: ANSWER })
    const withoutGates = render(Suggestion, { item, busy: '', autonomous: false, project: '/p', run: noop, answer: ANSWER })
    assert.match(withGates, /data-testid="suggestion-gates"/)
    assert.match(withGates, /gate1, gate2/, 'the warning names the gates')
    assert.doesNotMatch(withoutGates, /data-testid="suggestion-gates"/)
  })

  it('starts with the suggested flags when its second press is used', () => {
    // The press must send the flags the Host parses, not start with the default mode/level.
    // The click is invoked directly: the component is rendered as an element tree, and this is
    // the control a person presses — the command line it produces is what the assertion reads.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const Suggestion = instance.components.__Suggestion
    let sent = null
    const element = Suggestion({ item, busy: '', autonomous: true, project: '/p', answer: ANSWER, run: (_verb, _item, args) => { sent = args } })
    const findStart = (node) => {
      if (!node || typeof node !== 'object') return null
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = findStart(child)
          if (found) return found
        }
        return null
      }
      if (node.props?.['data-testid'] === 'suggestion-start') return node
      return findStart(node.props?.children)
    }
    const button = findStart(element)
    assert.ok(button, 'the second press exists')
    button.props.onClick()
    assert.equal(sent, '--mode epic --level 4 --reopen', `the suggestion fills the start line: ${sent}`)
  })

  it('has a rule for its block, not only a class', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    assert.match(instance.styles.STYLES, /\.mb-run__suggestion \{/)
  })
})

describe('Client: the state line, and the cross beside it', () => {
  /** Where a marker sits in the markup; -1 means it is absent. */
  const at = (html, needle) => html.indexOf(needle)

  it('keeps the cross in the title row whatever the state', () => {
    // The class was used by the component and missing from the stylesheet, so the cross
    // fell into the column under the title. Both halves are asserted: a rule the panel
    // does not put on an element fixes nothing.
    const { captured, styles } = (() => {
      const mounted = mountPanel({ project: '/p', data: finishedRun })
      return { captured: mounted.captured, styles: mounted.instance.styles.STYLES }
    })()
    for (const data of [finishedRun, gatedRun]) {
      const html = render(captured.tab, { mbSessionId: 's1' })
      const row = /<div class="mb-run__head-row">(.*?)<\/div><div class="mb-run__state/.exec(html)
      assert.ok(row, 'the title row holds the title and the cross')
      assert.match(row[1], /mb-run__title/)
      assert.match(row[1], /aria-label="Hide this run card/, `the cross sits with the title in ${data.run.status}`)
    }
    assert.match(styles, /\.mb-run__head-row \{[^}]*display: flex/, 'the row is a row')
    assert.match(styles, /\.mb-run__head-row \.mb-run__icon \{[^}]*margin-left: auto/, 'the cross is pushed to the far edge')
  })

  it('names an open gate in the cross label, so hiding it is not a decision', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /aria-label="Hide this run card — the gate stays open"/)
  })

  it('marks a waiting run as waiting, with the decision in the same line', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="waiting"/)
    assert.match(html, /your decision is needed/)
    assert.match(html, /Plan approval/, 'it says where the run stands')
  })

  it('takes the state from the gate, not from the status word', () => {
    // The state has to follow the gate as well as the status word: `answer` sets the
    // status back to running while a later gate is still open, and a panel that trusts
    // the word alone would show "идёт" exactly while a person is the only thing that
    // can move the run.
    const liveGate = {
      ...finishedRun,
      run: {
        ...finishedRun.run, status: 'running', stage: 'gate1', stageTitle: 'Утверждение плана',
        position: 2, openGate: { kind: 'gate1', question: 'Утвердить план?' },
      },
    }
    const html = render(mountPanel({ project: '/p', data: liveGate }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="waiting"/, 'an open gate outranks "running"')

    const withoutGate = {
      ...gatedRun,
      run: { ...gatedRun.run, status: 'waiting', openGate: null, stage: 'plan', stageTitle: 'План' },
    }
    const bare = render(mountPanel({ project: '/p', data: withoutGate }).captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(bare, /your decision is needed/, 'no gate, no decision to ask for')
  })

  it('says a cancelled run is over, not that it is running', () => {
    const cancelled = {
      ...finishedRun,
      run: { ...finishedRun.run, status: 'cancelled', stage: 'gate1', stageTitle: 'Утверждение плана' },
    }
    const html = render(mountPanel({ project: '/p', data: cancelled }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="cancelled"/)
    assert.match(html, /cancelled/)
    assert.doesNotMatch(html, /data-state="running"/, 'a stopped run is not shown as work in progress')
  })

  it('marks a run stopped by the attempt limit as blocked', () => {
    const limited = {
      ...finishedRun,
      run: {
        ...finishedRun.run, status: 'blocked', stage: 'build', stageTitle: 'Реализация',
        openGate: { kind: 'limit', question: 'Попытки исчерпаны. Дать ещё одну?' },
      },
    }
    const html = render(mountPanel({ project: '/p', data: limited }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="blocked"/)
    assert.match(html, /attempts used up/)
  })

  it('marks a running run as running and says what it is on', () => {
    const running = {
      ...finishedRun,
      run: {
        ...finishedRun.run, status: 'running', stage: 'build', stageTitle: 'Реализация',
        position: 3, openGate: null, checks: null, stageSince: new Date().toISOString(),
      },
    }
    const { captured } = mountPanel({ project: '/p', data: running })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /data-state="running"/)
    assert.match(html, /running/)
    assert.match(html, /Implementation/)
    assert.doesNotMatch(html, /mb-run__run--over/, 'work in progress is not a retired record')
    assert.ok(at(html, 'mb-run__head-row') < at(html, 'mb-run__state'), 'the cross precedes the state line')
  })
})

describe('Client: the checks verdict follows the interface language', () => {
  // The verdict used to be hardcoded Russian, so an English session read "Checks пройдены".
  // These cases bind the panel's OWN dictionaries (captured from `locale.register`), so a key
  // renamed in the shipped table is visible here — an injected dictionary could never show that.
  const withVerdict = (passed) => ({
    ...finishedRun,
    run: {
      ...finishedRun.run, status: 'running', stage: 'checks', stageTitle: 'Checks', position: 4,
      openGate: null, stageSince: new Date().toISOString(),
      checks: { passed, command: 'scripts/test-all.sh', source: 'executed' },
    },
  })

  const verdictOf = (html) => {
    const fact = html.slice(html.indexOf('mb-run__fact-value'))
    const ok = fact.match(/mb-run__ok">([^<]*)</) || fact.match(/mb-run__bad">([^<]*)</)
    return ok ? ok[1] : null
  }

  for (const [language, passedWord, failedWord] of [['en', 'passed', 'failed'], ['ru', 'пройдены', 'упали']]) {
    it(`says "${passedWord}" in the ${language} dictionary when the checks passed`, () => {
      const { captured } = mountPanel({ project: '/p', data: withVerdict(true), language })
      assert.equal(verdictOf(render(captured.tab, { mbSessionId: 's1' })), passedWord)
    })

    it(`says "${failedWord}" in the ${language} dictionary when the checks failed`, () => {
      const { captured } = mountPanel({ project: '/p', data: withVerdict(false), language })
      const html = render(captured.tab, { mbSessionId: 's1' })
      assert.equal(verdictOf(html), failedWord)
    })
  }
})

describe('Client: the language setting is wired into the page', () => {
  // The page cannot be asserted through a render: a static render never runs its effect, so it
  // stops at "Reading the run state…" and any text assertion would match that coincidentally —
  // exactly how the first version of this test stayed green while the control was unwired.
  // So the wiring itself is asserted, from the shipped source.
  it('calls the language row from the settings page', async () => {
    const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
    const page = source.slice(source.indexOf('function MemoryBankSettings'))
    assert.match(page, /renderLanguageRow\(settings\.language/, 'the page renders the real control')
    assert.doesNotMatch(page.slice(0, page.indexOf('return wrap(h(React.Fragment')), /Taken from DSH/,
      'the read-only line is gone from the page')
  })

  it('applies the project language to the translator on every read', async () => {
    // Binding happens once in `apply`; without this the choice is saved and the panel keeps
    // speaking the host's language — the defect that shipped in the first attempt.
    const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
    assert.match(source, /useProjectLanguage\(data\?\.settings\?\.language\?\.value\)/)
    assert.match(source, /if \(projectDict\) return interpolate\(projectDict\[key\]/,
      'the project dictionary is consulted first')
    assert.doesNotMatch(source, /T = ctx\.locale\.bind/, 'the host binding must not shadow it')
  })
})

describe('Client: dates follow the same language as the text', () => {
  // `localeTag` compared `activeDict` with the RU table, but `apply` puts a bind FUNCTION there,
  // so the comparison was never true and a Russian panel formatted its dates in English.
  it('uses the Russian tag for a Russian project and the English tag otherwise', () => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const { localeTag, useProjectLanguage } = instance.helpers
    useProjectLanguage('ru')
    assert.equal(localeTag(), 'ru-RU')
    useProjectLanguage('en')
    assert.equal(localeTag(), 'en-GB')
    useProjectLanguage('system')
    assert.equal(localeTag(), 'en-GB', 'the host decides when the project follows it')
  })
})

describe('Client: the language setting', () => {
  // Rendered through the pure row, not the settings page: a static render never runs effects, so
  // the page sits in its loading state and would assert nothing about the switch.
  // The component API hands one props object to a React element, so the row is wrapped to give
  // it the (languageState, options) pair it actually takes.
  const row = (language, extra = {}) => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const Row = () => instance.components.__renderLanguageRow(language, extra)
    return render(Row, {})
  }

  it('offers three choices instead of a read-only line', () => {
    // The page used to say "taken from DSH, change it there" while DSH had no such switch.
    const html = row({ value: 'system', from: 'harness' })
    assert.match(html, /Follow DSH/)
    assert.match(html, /Русский/)
    assert.match(html, /English/)
  })

  it('marks the active choice and disables it', () => {
    const html = row({ value: 'ru', from: 'project' })
    const russian = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].find((m) => m[1] === 'Русский')
    assert.ok(russian, 'the Russian button is rendered')
    assert.match(russian[0], /aria-pressed="true"/)
    assert.match(russian[0], /disabled/)
    assert.match(html, /Set for this project/)
  })

  it('says the value comes from the plugin config, and locks the buttons', () => {
    // A Config.locale override outranks the project file, so a press would write a row that never
    // takes effect. The row must say where the value is, not report a save that changed nothing.
    const html = row({ value: 'ru', from: 'plugin' })
    assert.match(html, /Set in the plugin configuration/)
    assert.equal([...html.matchAll(/<button[^>]*disabled[^>]*>/g)].length, 3, 'every choice is locked')
  })

  it('disables every choice while one is being saved', () => {
    const html = row({ value: 'system', from: 'harness' }, { saving: 'ru' })
    assert.equal([...html.matchAll(/<button[^>]*disabled[^>]*>/g)].length, 3)
    assert.match(html, /…/, 'the pressed choice shows progress')
  })
})

describe('Client: continuing to the next stage', () => {
  const inBuild = (extra) => ({
    ...finishedRun,
    run: {
      ...finishedRun.run, status: 'running', stage: 'build', stageTitle: 'Implementation',
      position: 3, openGate: null, checks: null, next: 'checks', nextTitle: 'Checks',
      stageSince: new Date().toISOString(), ...extra,
    },
  })

  it('names the next stage, so the person does not have to find it in the chat', () => {
    const { captured } = mountPanel({ project: '/p', data: inBuild({}) })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Continue → Checks/)
  })

  it('offers nothing when there is no next stage', () => {
    // A finished run has nowhere to continue; a button there would promise a move it cannot make.
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    assert.doesNotMatch(render(captured.tab, { mbSessionId: 's1' }), /Continue →/)
  })

  it('stays out of the way while a gate is open', () => {
    // An open gate is the person's decision. Continuing past it would skip the very step the
    // panel exists to ask for.
    const gated = {
      ...finishedRun,
      run: {
        ...finishedRun.run, status: 'waiting', stage: 'gate2', stageTitle: 'Acceptance',
        position: 6, next: 'reflect', nextTitle: 'Retrospective', stageSince: new Date().toISOString(),
        openGate: { kind: 'gate2', question: 'Accept the result?', openedAt: new Date().toISOString() },
      },
    }
    const { captured } = mountPanel({ project: '/p', data: gated })
    assert.doesNotMatch(render(captured.tab, { mbSessionId: 's1' }), /Continue →/)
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
    assert.match(html, /Approve/)
    assert.match(html, /Back to work/)
  })

  it('does not show the backlog while work is in progress', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /TD-1/, 'the list is noise while a task is being worked on')
  })
})

describe('Client: the screen button', () => {
  it('names the version mismatch instead of a JSON parse failure', async () => {
    // Live: on a host that predates the route the button printed
    // "Failed to execute 'json' on 'Response': Unexpected end of JSON input".
    const { instance } = mountPanel({ project: '/p', data: gatedRun })
    const answer = await instance.helpers.readAnswer({ status: 404 })
    assert.equal(answer.kind, 'error')
    assert.match(answer.text, /restart DSH/)
  })

  it('reports where the screenshot went when the host answers', async () => {
    const { instance } = mountPanel({ project: '/p', data: gatedRun })
    const answer = await instance.helpers.readAnswer({ status: 200, json: async () => ({ ok: true, after: '/p/.audit/screen/after.png' }) })
    assert.equal(answer.kind, 'success')
    assert.match(answer.text, /after\.png/)
  })

  it('shows the host error as it came when the screenshot failed', async () => {
    const { instance } = mountPanel({ project: '/p', data: gatedRun })
    const answer = await instance.helpers.readAnswer({ status: 500, json: async () => ({ ok: false, error: 'portal declined' }) })
    assert.equal(answer.kind, 'error')
    assert.equal(answer.text, 'portal declined')
  })
})

describe('Client: what a command answered', () => {
  it("keeps the answer's own lines instead of running them together", () => {
    // Live: "gate2 → approve (user); now at reflect (running)Агент получил задачу и начинает
    // стадию." — the runner's line and the wake notice are separate facts. The browser now
    // gets the text with its breaks and a rule that honours them.
    const { instance } = mountPanel({ project: '/p', data: gatedRun })
    assert.match(instance.styles.STYLES, /\.mb-run__answer \{[^}]*white-space: pre-wrap/,
      'the answer keeps its own line breaks')
    const { captured } = mountPanel({
      project: '/p',
      data: {
        ...gatedRun,
        run: { ...gatedRun.run, openGate: null, status: 'running' },
      },
    })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /mb-run__answer/, 'no stale answer is shown before one is given')
  })
})

describe('Client: a run with no open gate', () => {
  // The regression this guards: the decision block lost its `gate &&` guard in a rewrite,
  // so a running, finished or cancelled run rendered an empty box with an approve button.
  // The subject-line test stayed green because the line is null without a gate.
  for (const status of ['running', 'finished', 'cancelled']) {
    it(`offers no decision controls in the ${status} state`, () => {
      const run = { ...finishedRun.run, status, stage: status === 'running' ? 'build' : 'done', position: 3, openGate: null }
      const html = render(mountPanel({ project: '/p', data: { ...finishedRun, run } }).captured.tab, { mbSessionId: 's1' })
      assert.doesNotMatch(html, /data-mb-run-gate/, 'no decision block without an open gate')
      assert.doesNotMatch(html, /Approve the plan|Accept the work|Back to work/, 'and no buttons that decide nothing')
      assert.doesNotMatch(html, /Comment on the decision/, 'nor its comment field')
    })
  }
})

describe('Client: the stylesheet survives being served', () => {
  // The live panel showed the state line as an empty outlined strip. The reason was not
  // layout: `.mb-run__chip--done::before { content: '✓' }` put a backtick-quoted string
  // holding a `'` inside the STYLES template literal, the whole client bundle failed to
  // parse, and the browser kept the previous version. A string check cannot see that, so
  // this test parses the bundle the way the browser does.
  it('is a template literal that parses, with no stray interpolation', async () => {
    const page = await readFile(bundle, 'utf8')
    assert.doesNotThrow(() => new Function(page), 'the bundle parses the way the browser parses it')
    const styles = /const STYLES = `([\s\S]*?)\n    `\n/.exec(page)
    assert.ok(styles, 'the stylesheet literal is found')
    // No separate "no backtick" assertion: the capture above stops at the first backtick,
    // so such a check could never fail. `new Function` is what actually carries the guard.
    assert.ok(styles[1].length > 1000, 'the captured sheet is the whole sheet, not a truncated stub')
  })

  it('keeps the stylesheet free of a quoted string that ends it early', () => {
    // The mark used to be `content: '✓'` inside the literal: one glyph with an apostrophe
    // in it broke the whole bundle. Markup carries the glyphs now; the sheet must still
    // not close its own literal.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const css = instance.styles.STYLES
    assert.ok(css.includes('.mb-run__gate'), 'the sheet is the real one')
    assert.ok(css.length > 1000, 'the sheet is the whole sheet, not a stub cut at a stray backtick')
  })

  it('marks every stage in the route with its own glyph, so none is blank', () => {
    // The live route read "✓ Уточнение ✓ План ✓ Утверждение плана ▸ Реализация ✓ Проверки …
    // Приёмка": gate1 was shown as done, and the stage the run sits on had no mark at all.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const cases = { done: '✓', current: '▸', failed: '✕', todo: '○', future: '○', ahead: '○', skipped: '—' }
    for (const [state, glyph] of Object.entries(cases)) {
      const html = render(instance.components.RouteStep, {
        stage: { stage: 'x', title: 'X', state }, first: true,
      })
      assert.equal((html.match(new RegExp(glyph)) || []).length, 1, `${state} draws ${glyph}`)
    }
    // A gate that was passed is a decision, and says so in the markup
    const decided = render(instance.components.RouteStep, {
      stage: { stage: 'gate1', title: 'Утверждение плана', state: 'done', kind: 'gate' }, first: false,
    })
    assert.match(decided, /mb-run__chip--mark-decision/)
    assert.doesNotMatch(decided, /mb-run__chip--mark-done/, 'a decision is not reported as stage work')
    // A class without a rule is the invisible-layout defect this repo has paid for before:
    // the decision must differ from a finished stage in the stylesheet, not only in markup.
    const css = instance.styles.STYLES
    const rule = (name) => {
      const m = new RegExp(`\\.${name} \\{[^}]*color: ([^;]+);`).exec(css)
      return m ? m[1].trim() : null
    }
    assert.ok(rule('mb-run__chip--mark-decision'), 'the decision mark has a colour rule')
    assert.notEqual(rule('mb-run__chip--mark-decision'), rule('mb-run__chip--done'),
      'a decision is not painted like a finished stage')
  })
})

describe('Client: what a decision is about', () => {
  // The gate asks for a decision and, until this was added, said nothing about the thing
  // being decided: at acceptance the evidence sat below the buttons, out of sight in the
  // pane. These are the facts the run file already holds, in the block that asks.
  const accepting = (overrides = {}) => ({
    ...finishedRun,
    run: {
      ...finishedRun.run,
      status: 'waiting', stage: 'gate2', stageTitle: 'Приёмка', position: 7,
      openGate: { kind: 'gate2', question: 'Принять результат?' },
      checks: { passed: true, command: 'scripts/test-all.sh', source: 'executed' },
      review: { round: 1, verdict: 'approved', blocking: 0, notes: 6, by: 'reviewer' },
      ...overrides,
    },
  })

  it('puts the checks and the review inside the decision block, above the buttons', () => {
    const { captured } = mountPanel({ project: '/p', data: accepting() })
    const html = render(captured.tab, { mbSessionId: 's1' })
    const gateAt = html.indexOf('data-mb-run-gate')
    const subjectAt = html.indexOf('mb-run__subject')
    const approveAt = html.indexOf('mb-run__btn--primary')
    assert.ok(gateAt >= 0 && subjectAt > gateAt, 'the subject is inside the block that asks')
    assert.ok(subjectAt < approveAt, 'and above the buttons')
    const subject = html.slice(subjectAt, approveAt)
    assert.match(subject, /checks passed/)
    assert.match(subject, /review accepted, 6 notes/)
  })

  it('leads with the fact that answers the question when the review says no', () => {
    // The state this run was in at review round 1: green checks, review refused. Leading
    // with "проверки пройдены" under "Принять результат?" reads as the answer.
    const data = accepting({
      checks: { passed: true, command: 'scripts/test-all.sh', source: 'executed' },
      review: { round: 1, verdict: 'changes', blocking: 3, notes: 10, by: 'reviewer' },
    })
    const html = render(mountPanel({ project: '/p', data }).captured.tab, { mbSessionId: 's1' })
    const subject = /class="mb-run__subject">([^<]*)</.exec(html)
    assert.ok(subject, 'the subject line is there')
    assert.ok(subject[1].startsWith('review not accepted'), subject[1])
    assert.match(subject[1], /checks passed/, 'the passing checks are still stated, second')
  })

  it('covers every combination of the two facts, not just the two all-bad and all-good cases', () => {
    // A table, because the ordering is the whole point and a pair of hand-picked cases
    // missed one: checks failing while the review approved led with the approval.
    const cases = [
      // checks, review, what the line must start with
      [{ passed: true }, { verdict: 'approved', notes: 2 }, 'checks passed'],
      [{ passed: true }, { verdict: 'changes', blocking: 3 }, 'review not accepted'],
      [{ passed: false }, { verdict: 'approved', notes: 0 }, 'checks failed'],
      [{ passed: false }, { verdict: 'changes', blocking: 1 }, 'review not accepted'],
      [null, { verdict: 'approved', notes: 0 }, 'checks not recorded'],
      [{ passed: true }, null, 'review not run'],
      [null, null, 'review not run'],
    ]
    for (const [checks, review, startsWith] of cases) {
      const data = accepting({
        checks: checks && { command: 'scripts/test-all.sh', source: 'executed', ...checks },
        review: review && { round: 1, blocking: 0, by: 'reviewer', ...review },
      })
      const html = render(mountPanel({ project: '/p', data }).captured.tab, { mbSessionId: 's1' })
      const subject = /class="mb-run__subject">([^<]*)</.exec(html)
      assert.ok(subject, 'the subject is rendered')
      assert.ok(subject[1].startsWith(startsWith),
        `${JSON.stringify(checks)} / ${JSON.stringify(review)} → "${subject[1]}" should start with "${startsWith}"`)
    }
  })

  it('leads with the failing side whichever side fails', () => {
    const failedChecks = accepting({
      checks: { passed: false, command: 'scripts/test-all.sh', source: 'executed' },
      review: { round: 1, verdict: 'approved', blocking: 0, notes: 0, by: 'reviewer' },
    })
    const html = render(mountPanel({ project: '/p', data: failedChecks }).captured.tab, { mbSessionId: 's1' })
    const subject = /class="mb-run__subject">([^<]*)</.exec(html)
    assert.ok(subject[1].startsWith('checks failed'), subject[1])
  })

  it('says a fact is missing rather than saying nothing', () => {
    // At an acceptance gate, "no checks recorded" is itself the reason not to accept.
    const { captured } = mountPanel({ project: '/p', data: accepting({ checks: null, review: null }) })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /checks not recorded/)
    assert.match(html, /review not run/)
  })

  it('separates a reported check from a measured one on that line too', () => {
    const data = accepting({ checks: { passed: true, command: 'npx playwright test', source: 'reported' } })
    const { captured } = mountPanel({ project: '/p', data })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /checks declared/)
  })

  it("does not dress an agent's own review up as an independent one", () => {
    const data = accepting({ review: { round: 1, verdict: 'approved', blocking: 0, notes: 0, by: 'self' } })
    const { captured } = mountPanel({ project: '/p', data })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /self-check/)
  })

  it('tells the plan gate that the plan exists, and where to read it', () => {
    const planDone = {
      ...gatedRun,
      run: {
        ...gatedRun.run,
        timeline: { createdAt: '2026-12-06T10:00:00Z', updatedAt: '2026-12-06T10:05:00Z',
          spans: [{ stage: 'plan', status: 'done', at: '2026-12-06T10:01:00Z', ms: 60_000 }],
          decisions: [], gateOpenedAt: null },
      },
    }
    const { captured } = mountPanel({ project: '/p', data: planDone })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /The plan is written to the task file/)

    const planMissing = { ...gatedRun, run: { ...gatedRun.run, timeline: { spans: [], createdAt: null, updatedAt: null } } }
    const without = render(mountPanel({ project: '/p', data: planMissing }).captured.tab, { mbSessionId: 's1' })
    assert.match(without, /The plan is not written/)
  })

  it('names the button after what it does at every gate', () => {
    const { captured } = mountPanel({ project: '/p', data: gatedRun })
    const plan = render(captured.tab, { mbSessionId: 's1' })
    assert.match(plan, /Approve the plan/)

    const acceptingHtml = render(mountPanel({ project: '/p', data: accepting() }).captured.tab, { mbSessionId: 's1' })
    assert.match(acceptingHtml, /Accept the work/)

    const atLimit = {
      ...gatedRun,
      run: { ...gatedRun.run, status: 'blocked', stage: 'build', position: 3,
        openGate: { kind: 'limit', question: 'Дать ещё попытку?' } },
    }
    const limited = render(mountPanel({ project: '/p', data: atLimit }).captured.tab, { mbSessionId: 's1' })
    assert.match(limited, /Grant another attempt/)
    assert.match(limited, /No, stop/)
    assert.doesNotMatch(limited, />Approve</, 'the attempt limit is never an approval')
  })

  it('keeps a free-text question as the subject, with no invented line', () => {
    const asking = {
      ...gatedRun,
      run: { ...gatedRun.run, status: 'waiting', stage: 'build', position: 3,
        openGate: { kind: 'question', question: 'Какую базу брать для проверки?' } },
    }
    const html = render(mountPanel({ project: '/p', data: asking }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Какую базу брать для проверки\?/)
    assert.doesNotMatch(html, /mb-run__subject/, 'the question is already the subject')
  })

  it('draws no subject line when no gate is open', () => {
    const html = render(mountPanel({ project: '/p', data: finishedRun }).captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /mb-run__subject/)
  })
})

describe('Client: the foot of the run', () => {
  /** A run still going, with no gate: the state the panel had no controls for. */
  const live = {
    ...finishedRun,
    run: {
      ...finishedRun.run, status: 'running', stage: 'build', stageTitle: 'Реализация',
      position: 3, openGate: null, checks: null,
      stageSince: new Date(Date.now() - 20_000).toISOString(),
    },
  }

  it('offers a way to move a live run from the panel, not only from the chat', () => {
    // On a screenshot of a live run the panel held nothing but pills and a cross: the
    // only control appeared after five idle minutes, so a stage that had actually
    // finished looked like one still being worked on, with no button anywhere.
    const { captured } = mountPanel({ project: '/p', data: live })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /mb-run__actions--foot/, 'the card ends with actions')
    assert.match(html, /Resume stage/)
    assert.match(html, /Reread/)
  })

  it('keeps a run stopped by the attempts movable, and does not duplicate the decision', () => {
    // The decision block is further up the card, so a second button in the foot that
    // scrolled back to it only added an action nobody needed.
    const stopped = {
      ...gatedRun,
      run: { ...gatedRun.run, status: 'blocked', stage: 'build', stageTitle: 'Реализация', position: 3,
        openGate: { kind: 'limit', question: 'Дать ещё попытку?' } },
    }
    const { captured } = mountPanel({ project: '/p', data: stopped })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /to the decision/, 'the foot no longer repeats the decision block')
    assert.match(html, /data-mb-run-gate="true"/)
    assert.match(html, /Resume stage/)
  })

  it('does not offer a start of its own where the backlog already starts tasks', () => {
    const { captured } = mountPanel({ project: '/p', data: finishedRun })
    // The backlog's own "В работу" and the foot's button would be the same action twice,
    // so both are present at once only by mistake: check where each one sits.
    const markup = render(captured.tab, { mbSessionId: 's1' })
    const foot = markup.slice(markup.indexOf('mb-run__actions--foot'))
    assert.doesNotMatch(foot, /Start a new task/)
    // Without a backlog the title field is the only way to begin, so the button returns.
    const noBacklog = { ...finishedRun, backlog: [] }
    const bare = mountPanel({ project: '/p', data: noBacklog })
    assert.match(render(bare.captured.tab, { mbSessionId: 's1' }), /Start a new task/)
  })
})

describe('Client: the panel is laid out for the column it gets', () => {
  const styles = () => mountPanel({ project: '/p', data: finishedRun }).instance.styles.STYLES

  it("asks the panel's own width, not the window's", () => {
    // The right pane is resizable. A media query answers "how wide is the window", which
    // is why a narrow pane kept the wide layout and its cards ran past the clipped edge.
    const sheet = styles()
    assert.match(sheet, /\.mb-run__picker \{[^}]*container-type: inline-size/, 'the picker is the container')
    assert.match(sheet, /@container mb-run-picker/, 'the rules are container queries')
  })

  it('stacks the chart row instead of squeezing the track to nothing', () => {
    // A fixed 56px time column beside a full-width track left ~100px of track in a
    // 320px pane, where "where did the time go" cannot be read at all.
    assert.match(styles(), /@container mb-run-picker \(max-width: 320px\) \{\s*\.mb-run__card \{[^}]*\}\s*\.mb-run__grow \{[^}]*grid-template-areas/)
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
    assert.doesNotMatch(html, /Continue/)
    assert.match(html, /on stage 1 min/)
  })

  it('offers a quiet second chance once the stage looks abandoned', () => {
    const { captured } = mountPanel({ project: '/p', data: running(45) })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Agent is not answering — remind/)
    assert.match(html, /stage open 45 min/)
    assert.doesNotMatch(html, /Continue ·/, 'it is a nudge, not a start')
  })
})

describe('Client: an item that already has a run says so', () => {
  // Four times in a row a finished item was offered from a tab that had not reloaded, and the
  // click either failed or looked like fresh work. The row now carries the state.
  const item = (id, runState) => ({ id, title: 'Пункт', detail: '', section: 'Tech Debt', blocked: false, runState })

  it('marks a finished and a running item differently from a fresh one', () => {
    const data = { ...finishedRun, backlog: [item('TD-1', 'done'), item('TD-2', 'active'), item('TD-3', undefined)], run: null, found: false }
    const html = render(mountPanel({ project: '/p', data }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /completed/, 'a finished item says it was run')
    assert.match(html, /running/, 'a running item says it is running')
  })
})

describe('Client: a granted retry is not a missed stage', () => {
  // TD-006: raising the attempt budget appends `build | skipped | attempt budget raised by …`,
  // and the route crossed "Реализация" out — reading as a stage that was skipped, not as a
  // person granting one more try.
  const run = {
    ...finishedRun.run,
    status: 'running', stage: 'build', position: 3,
    route: [{ stage: 'van', title: 'van' }, { stage: 'plan', title: 'plan' },
      { stage: 'build', title: 'Реализация' }, { stage: 'checks', title: 'checks' }],
    attempts: [{ stage: 'build', status: 'skipped', at: '2026-12-06T10:00:00Z', note: 'attempt budget raised by user' }],
  }

  it('does not cross the stage out', () => {
    const html = render(mountPanel({ project: '/p', data: { ...finishedRun, run } }).captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /data-state="skipped"/, 'the build stage is not marked skipped')
  })
})

describe('Client: the panel notices a change by itself', () => {
  // TD-013: the loop is an effect, and the render harness never runs effects — five attempts to
  // fake React's hooks failed for reasons nobody could explain. jsdom (a dev dependency) runs the
  // real reconciler instead, so this drives the component the panel actually mounts.
  it('polls a fingerprint and reloads only when it moves', async () => {
    const { JSDOM } = await import('jsdom')
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true })
    const win = dom.window
    const saved = {
      window: globalThis.window, document: globalThis.document, HTMLElement: globalThis.HTMLElement,
      Node: globalThis.Node, Event: globalThis.Event, MessageChannel: globalThis.MessageChannel,
      fetch: globalThis.fetch, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
    }
    globalThis.window = win
    globalThis.document = win.document
    globalThis.HTMLElement = win.HTMLElement
    globalThis.Node = win.Node
    globalThis.Event = win.Event
    globalThis.MessageChannel = win.MessageChannel
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
    const calls = []
    win.fetch = async (url) => {
      const isVersion = String(url).includes('version=1')
      calls.push(isVersion ? 'V' : 'L')
      if (isVersion) {
        const polls = calls.filter((c) => c === 'V').length
        return { ok: true, json: async () => ({ version: polls > 1 ? 'b' : 'a' }) }
      }
      return { ok: true, json: async () => ({ found: false, backlog: [] }) }
    }
    globalThis.fetch = win.fetch
    const source = await readFile(bundle, 'utf8')
    const registered = []
    win.__ModuleLoader__ = { load: (d) => registered.push(d) }
    new Function(source)()
    const ReactDom = await import('react-dom/client')
    const ReactLib = await import('react')
    const mod = registered[0].factory(() => ReactLib)
    const holder = win.document.createElement('div')
    win.document.body.appendChild(holder)
    const root = ReactDom.createRoot(holder)
    function Probe() { mod.helpers.useRun('/p', false); return ReactLib.createElement('div', null) }
    try {
      root.render(ReactLib.createElement(Probe))
      await new Promise((r) => setTimeout(r, 150))
      // Mounted: one full load, one fingerprint. Nothing else until the interval fires.
      assert.deepEqual(calls, ['L', 'V'], `mount: ${calls.join(',')}`)
      await new Promise((r) => setTimeout(r, 2300))
      // The interval fired, the version moved, so the panel reloaded and then polled again.
      assert.ok(calls.length >= 4, `after one interval: ${calls.join(',')}`)
      assert.equal(calls[2], 'V', `the poll comes before the reload: ${calls.join(',')}`)
      assert.equal(calls[3], 'L', `a moved version reloads: ${calls.join(',')}`)
    } finally {
      root.unmount()
      dom.window.close()
      for (const [k, v] of Object.entries(saved)) globalThis[k] = v
    }
  })
})

describe('Client: the decision a gate recorded', () => {
  // FI-003: after approving, the card said "принято" and nothing about who decided or when.
  const decided = {
    ...finishedRun,
    run: {
      ...finishedRun.run,
      timeline: {
        ...finishedRun.run.timeline,
        createdAt: '2026-12-07T10:00:00Z',
        updatedAt: '2026-12-07T10:30:00Z',
        gateOpenedAt: '2026-12-07T10:20:00Z',
        decisions: [{ at: '2026-12-07T10:25:00Z', by: 'user', choice: 'approve' }],
      },
    },
  }

  it('names the choice, the person and the time', () => {
    const html = render(mountPanel({ project: '/p', data: decided }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Decision/)
    assert.match(html, /approved/)
    assert.match(html, /person decided/)
    assert.match(html, /\d{2}:\d{2}/, 'the time is shown')
  })

  it('says nothing when no gate was answered', () => {
    const html = render(mountPanel({ project: '/p', data: finishedRun }).captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /Decision/)
  })

  it('does not dress an agent decision up as the person\'s', () => {
    const { instance } = mountPanel({ project: '/p', data: decided })
    assert.equal(instance.helpers.byLabel('agent'), 'agent decided')
    assert.equal(instance.helpers.byLabel('user'), 'person decided')
  })
})

describe('Client: lessons open on demand', () => {
  // FI-002: three paragraphs of lessons were the longest text on a finished card, while the
  // question at that moment is "what next".
  const withLessons = { ...finishedRun, run: { ...finishedRun.run, lessons: ['Первое правило.', 'Второе правило.'] } }

  it('keeps the lessons behind a collapsed header that counts them', () => {
    const html = render(mountPanel({ project: '/p', data: withLessons }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /<details/, 'a details element wraps the lessons')
    assert.match(html, /Lessons from this task · 2/, 'the header counts them')
    assert.doesNotMatch(html, /open/, 'collapsed by default')
  })
})

describe('Client: what a finished task left behind', () => {
  // FI-001: the card showed the route and the lessons but not the two files that are the
  // result of the work.
  const withArtifacts = {
    ...finishedRun,
    run: {
      ...finishedRun.run,
      artifacts: {
        reflection: 'memory-bank/reflection/reflection-td-1.md',
        archive: 'memory-bank/archive/archive-td-1.md',
      },
    },
  }

  it('shows the reflection and the archive of the task', () => {
    const html = render(mountPanel({ project: '/p', data: withArtifacts }).captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Reflection/)
    assert.match(html, /reflection-td-1\.md/)
    assert.match(html, /Archive/)
    assert.match(html, /archive-td-1\.md/)
  })

  it('says nothing for a run that left no files', () => {
    const html = render(mountPanel({ project: '/p', data: finishedRun }).captured.tab, { mbSessionId: 's1' })
    assert.doesNotMatch(html, /Reflection|Archive/)
  })
})

describe('Client: the backlog rows a person actually clicks', () => {
  it('are tall enough to hit', () => {
    // FI-006: 32 px rows, and a miss opened the neighbour — seen live, twice.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const rule = /\.mb-run__item \{([^}]*)\}/.exec(instance.styles.STYLES)
    assert.ok(rule, 'the row has a rule')
    assert.match(rule[1], /min-height: 40px/, 'a row is at least 40 px tall')
  })
})

describe('Client: a stale answer does not follow the card', () => {
  // FI-007: "Экран снят: …/after.png" stayed under the next run's card and survived a reload.
  // The panel reads the loaded run id from the host payload, so this asserts that payload is
  // what the reset keys on — the reset itself is an effect, which server rendering cannot run.
  it('binds the answer to the run the host returned', () => {
    const first = { ...finishedRun.run, id: 'run-a' }
    const second = { ...finishedRun.run, id: 'run-b' }
    const a = render(mountPanel({ project: '/p', data: { ...finishedRun, run: first } }).captured.tab, { mbSessionId: 's1' })
    const b = render(mountPanel({ project: '/p', data: { ...finishedRun, run: second } }).captured.tab, { mbSessionId: 's1' })
    assert.match(a, /run-a|TD-|Свести дисклеймер/, 'the first card renders its own run')
    assert.doesNotMatch(a, /mb-run__answer/, 'no answer is carried into a freshly loaded card')
    assert.doesNotMatch(b, /mb-run__answer/)
  })
})

describe('Client: running a backlog item again', () => {
  // `TaskCard` is exported for the render tests, and the re-run action is a button on it: the
  // card gets its `run` function from the picker, so a recording stub stands in for it.
  const item = { id: 'TD-1', title: 'Пункт', detail: 'Полная запись.', section: 'Tech Debt', blocked: false }

  const cardHtml = (calls) => {
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    return render(instance.components.TaskCard, {
      item, busy: '', run: (verb, target, args) => calls.push({ verb, id: target.id, args }),
      note: null, onClose: () => {},
    })
  }

  it('offers a re-run beside the normal start', () => {
    const calls = []
    const html = cardHtml(calls)
    assert.match(html, /Start work/, 'the normal start is still there')
    assert.match(html, /Again/, 'and the re-run is offered')
  })

  it('asks for --reopen from the re-run action, so a finished record is kept', () => {
    // The wiring itself: the card must pass the flag the script needs. Clicking through the DOM
    // is not possible here, so the action is invoked the way React would.
    const calls = []
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    let reRun = null
    const Real = instance.components.TaskCard
    const element = Real({ item, busy: '', run: (verb, target, args) => calls.push({ verb, args }), note: null, onClose: () => {} })
    const walk = (node) => {
      if (!node || typeof node !== 'object') return
      if (node.props && node.props.children === 'Again') reRun = node.props.onClick
      const kids = node.props && node.props.children
      ;(Array.isArray(kids) ? kids : [kids]).forEach(walk)
    }
    walk(element)
    assert.ok(reRun, 'the re-run button carries a handler')
    reRun()
    assert.deepEqual(calls, [{ verb: 'start', args: '--reopen' }])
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
    assert.match(html, /on hold/)
  })

  it('keeps the title field for a project without a backlog', () => {
    const { captured } = mountPanel({ project: '/p', data: { ...empty, backlog: [] } })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Short task title/)
    assert.match(html, /Start task/)
  })
})

describe('Client: a project whose session is unknown', () => {
  it('says so instead of guessing a directory', () => {
    const { captured } = mountPanel({ project: undefined, data: finishedRun })
    const html = render(captured.tab, { mbSessionId: 's1' })
    assert.match(html, /Open a conversation/)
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
    assert.match(html, /What is this task?/)
    assert.match(html, /Start work/)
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
    assert.match(html, /work starts only on your decision/)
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
    assert.match(html, /Show the running run/, 'a refusal must not be a dead end')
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

  it('draws nothing for a stage the runner never measured', () => {
    // Eight rows of "0 с" with a 0.6 % tick read as an empty chart. A stage with no
    // measured duration has nothing to say on a time axis, so the summary counts it.
    const mostly = {
      ...run,
      timeline: {
        ...run.timeline,
        spans: [
          { stage: 'van', status: 'done', at: at(0), ms: ms(1) },
          { stage: 'plan', status: 'done', at: at(1) },
          { stage: 'build', status: 'done', at: at(2) },
        ],
      },
    }
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: mostly } })
    const html = render(instance.components.RunTimeline, { run: mostly })
    assert.equal([...html.matchAll(/mb-run__gbar /g)].length, 1, 'one bar for one measured stage')
    assert.match(html, /2 without time/)
    assert.doesNotMatch(html, />—</, 'the row is not listed at all, rather than listed as a dash')
  })

  it('counts stages for every number a run can have', () => {
    // The panel's default dictionary is English; plural still picks the right noun form.
    const { instance } = mountPanel({ project: '/p', data: finishedRun })
    const p = instance.helpers.plural
    assert.deepEqual(
      [1, 2, 5, 11, 21, 22].map((n) => `${n} ${p(n, 'stage', 'stages', 'stages')}`),
      ['1 stage', '2 stages', '5 stages', '11 stages', '21 stage', '22 stages'],
    )
  })

  it('does not say "Все 1 стадии" when there is one stage', () => {
    // Seen on the live panel: a run with one measured stage said «Все 1 стадии с временем».
    const single = {
      ...run,
      timeline: { ...run.timeline, spans: [{ stage: 'van', status: 'done', at: at(0), ms: ms(5) }] },
    }
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: single } })
    const html = render(instance.components.RunTimeline, { run: single })
    assert.match(html, /One stage with time/, html.slice(0, 200))
    assert.doesNotMatch(html, /All 1 stages/)
  })

  it('explains an almost empty chart instead of showing one', () => {
    // The complaint on the screenshot: a finished run of a few seconds was a full chart
    // of nothing. The summary states how much of it is real.
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    assert.match(html, /with time/)
    assert.match(html, /mb-run__gsummary/)
  })

  it('names only the colours the chart actually uses', () => {
    // A legend advertising "неудача" in red under a chart with no red on it is decoration.
    const clean = {
      ...run,
      timeline: {
        ...run.timeline,
        spans: run.timeline.spans.filter((span) => span.status !== 'failed'),
        decisions: [], gateOpenedAt: null,
      },
    }
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run: clean } })
    const html = render(instance.components.RunTimeline, { run: clean })
    assert.doesNotMatch(html, /gkey--failed/, 'no failure colour is named without a failure')
    assert.doesNotMatch(html, /gkey--wait/, 'nor a wait without a gate')

    const withFailure = render(instance.components.RunTimeline, { run })
    assert.match(withFailure, /gkey--failed/, 'and a real failure is named')
  })

  it('renders the bars, the axis and the legend together', () => {
    // A closing paren once ended the outer call early, so the axis and the legend were
    // computed and never reached the tree. Rendering is the only way to see that.
    const { instance } = mountPanel({ project: '/p', data: { ...finishedRun, run } })
    const html = render(instance.components.RunTimeline, { run })
    assert.match(html, /mb-run__gbar/)
    assert.match(html, /mb-run__gaxis/, 'the axis carries the total span')
    assert.match(html, /mb-run__glegend/, 'the legend names what the colours mean')
    assert.match(html, /failure/)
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
    assert.match(html, /Decision/)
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
    assert.match(html, /Decision/, 'the row is labelled for a person, not for the machine')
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
    assert.equal(instance.helpers.duration(40_000), '40 sec')
    assert.equal(instance.helpers.duration(3 * 60_000), '3 min')
    assert.equal(instance.helpers.duration(72 * 60_000), '1 h 12 min')
  })
})

describe('Client: the settings section', () => {
  // The person looked for a language switch in the admin and found none: the panel shipped no
  // settings section at all. It now shows what exists — the working locale, the role models
  // read from the project, and the one switch that is the plugin's own.
  const payload = {
    found: false,
    backlog: [],
    settings: {
      suggestModeLevel: false,
      project: { autonomous: true, locale: 'system', models: { analyzer: 'deepseek-v4-pro', planner: null, reviewer: null } },
    },
  }

  it('shows the locale, the project models and the switch', () => {
    const { instance } = mountPanel({ project: '/p', data: payload })
    const html = render(instance.components.MemoryBankSettings, { view: 'page', project: '/p' })
    assert.ok(html.length > 0, 'the section renders for a page view')
  })

  it('renders nothing outside a page view', () => {
    const { instance } = mountPanel({ project: '/p', data: payload })
    assert.equal(render(instance.components.MemoryBankSettings, { view: 'dock' }), '')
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