/**
 * The Host half of the plugin, driven the way the runtime drives it.
 *
 * Every test builds a throwaway project, registers the plugin on a fake context that
 * records what it contributes, and then calls the real tool, command or route handler.
 * The fake context mirrors the two rules that broke in production before: services are
 * resolved with `get()`, and a command receives the Session that issued it.
 *
 *     node --test dsh-plugin/test/          # from the repository root
 *     node --test dsh-plugin/test/host.test.mjs
 *
 * What a test must not do is claim behaviour it did not exercise: anything that needs
 * the live Harness (agent wake-up, slot props) is asserted through the exact call the
 * plugin makes, not through a mock of the thing under test.
 */

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'

import { apply } from '../index.js'

/** A project directory with whatever memory-bank files the case needs. */
async function project(files = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'mb-run-'))
  await mkdir(path.join(root, 'memory-bank', '.run'), { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(root, 'memory-bank', name), content)
  }
  return root
}

/**
 * Register the plugin and hand back what it contributed.
 *
 * The context records registrations and returns disposers, as Cordis does. `get` is the
 * documented way to read a service from an injected context; property access throws on
 * a real context, so the fake refuses it too — a plugin that only works against a
 * permissive fake is not tested.
 */
function mount(options = {}) {
  const tools = {}
  const commands = {}
  const routes = {}
  const services = {
    tools: { register(definition) { tools[definition.name] = definition; return () => {} } },
    commands: { register(definition) { commands[definition.name] = definition; return () => {} } },
    webServer: { register(route) { routes[route.path] = route; return () => {} } },
  }
  // Cordis gives a plugin its injected services as context properties, and refuses
  // every other service by property. `get` is the documented way to reach an optional
  // one. Both rules are mirrored here, or a plugin that only works by property access
  // would pass the tests and fail in the Host.
  const injected = project => ({
    get: (name) => project[name],
    effect: (fn) => fn(),
  })
  const ctx = {
    get: (name) => (name in injectedServices ? injectedServices[name] : undefined),
    inject: (names, callback) => {
      const available = {}
      for (const name of names) if (services[name]) available[name] = services[name]
      callback(injected({ ...services, ...available }))
    },
    effect: (fn) => fn(),
  }
  const injectedServices = { tools: services.tools }
  Object.assign(ctx, { tools: services.tools })
  for (const name of ['commands', 'webServer']) {
    Object.defineProperty(ctx, name, {
      get() { throw new Error(`cannot get property "${name}" without inject`) },
    })
  }
  apply(ctx, options)
  return { tools, commands, routes }
}

/** The command invocation the runtime builds for a Session. */
function invocation(sessionCwd, rawInput, extra = {}) {
  const woken = []
  const agent = {
    session: { header: { cwd: sessionCwd } },
    followup(message) { woken.push(message); },
    ...extra,
  }
  return { call: (input = rawInput) => commands['mb-gate'].handler({ agent, rawInput: input }), woken, agent }
}

const { commands } = mount()
const run = (cwd, input, extra) => invocation(cwd, input, extra).call()

describe('Host: the run route', () => {
  let routes
  before(() => { ({ routes } = mount()) })

  const status = async (query) => {
    const response = await routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?${query}`))
    return { status: response.status, body: await response.json() }
  }

  it('reports a project with no run and still lists the backlog', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — Первая.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const { status: code, body } = await status(`project=${root}`)
    assert.equal(code, 200)
    assert.equal(body.found, false)
    assert.equal(body.run, null)
    assert.equal(body.backlog.length, 1)
    assert.equal(body.backlog[0].id, 'TD-1')
  })

  it('returns the active run with its route and open gate', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'done')   // van → plan
    await run(root, 'done')   // plan → gate1
    const { body } = await status(`project=${root}`)
    assert.equal(body.run.stage, 'gate1')
    assert.equal(body.run.status, 'waiting')
    assert.equal(body.run.openGate.kind, 'gate1')
    assert.deepEqual(body.run.route.map((s) => s.stage),
      ['van', 'plan', 'gate1', 'build', 'checks', 'review', 'gate2', 'reflect', 'done'])
  })

  it('returns each attempt with the duration the runner measured', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await new Promise((r) => setTimeout(r, 20))
    await run(root, 'done')
    const { body } = await status(`project=${root}`)
    const spans = body.run.timeline.spans
    assert.equal(spans[0].stage, 'van')
    assert.equal(spans[0].status, 'done')
    assert.equal(typeof spans[0].ms, 'number', 'a closed attempt carries its measured duration')
    assert.ok(spans[0].ms >= 10, `measured ${spans[0].ms}ms for a real interval`)
    const open = spans.filter((s) => s.status === 'started')
    assert.ok(open.every((s) => s.ms === null), 'an open attempt is not measured yet')
  })

  it('keeps the gate opening time after the gate is answered', async () => {
    // The panel draws a wait from the gate's opening. Withholding that timestamp for a
    // decided gate made every answered decision invisible on the chart, and the client
    // test could not see it because it supplies its own payload.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-9** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'done')
    await run(root, 'done')
    const waiting = await status(`project=${root}`)
    assert.ok(waiting.body.run.timeline.gateOpenedAt, 'while open, the opening time is reported')
    await run(root, 'approve')
    const decided = await status(`project=${root}`)
    assert.equal(decided.body.run.openGate, null, 'the gate is no longer open')
    assert.ok(decided.body.run.timeline.gateOpenedAt, 'and its opening time is still known')
  })

  it('hides a finished run when asked for the active one only', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'finish')
    const all = await status(`project=${root}`)
    assert.equal(all.body.found, true)
    assert.equal(all.body.run.status, 'cancelled')
    const active = await status(`project=${root}&active=1`)
    assert.equal(active.body.found, false)
    assert.equal(active.body.run, null)
  })

  it('reports a run file it cannot read instead of dropping it silently', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await writeFile(path.join(root, 'memory-bank', '.run', 'broken.json'), '{ not json')
    const { body } = await status(`project=${root}`)
    assert.equal(body.problems.length, 1)
    assert.match(body.problems[0], /broken\.json/)
  })

  it('ignores a file in .run/ that is not a run', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    // An agent's review verdict left beside the runs must not read as a broken run.
    await writeFile(path.join(root, 'memory-bank', '.run', 'review-td-1.json'),
      JSON.stringify({ verdict: 'changes_requested', blocking: [] }))
    const { body } = await status(`project=${root}`)
    assert.deepEqual(body.problems, [])
    assert.equal(body.found, false)
  })

  it('refuses a run file from a newer format rather than guessing its fields', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    // A future run: same identifying fields, a version this reader does not know.
    await writeFile(path.join(root, 'memory-bank', '.run', 'future.json'),
      JSON.stringify({ version: 99, id: 'x', status: 'running', stage: 'van', attempts: [] }))
    const { body } = await status(`project=${root}`)
    assert.equal(body.found, false)
    assert.match(body.problems[0], /format 99/)
  })
})

describe('Host: the backlog reader', () => {
  let routes
  before(() => { ({ routes } = mount()) })
  const backlogOf = async (root) => {
    const response = await routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${root}`))
    return (await response.json()).backlog
  }

  it('reads entries with the grammar the backlog checker enforces', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-10** — Первая.\n- **FI-2** — Вторая.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const items = await backlogOf(root)
    assert.deepEqual(items.map((i) => i.id), ['TD-10', 'FI-2'])
  })

  it('skips a closed section', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — Открыта.\n## Closed\n- **TD-0** — Закрыта.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const items = await backlogOf(root)
    assert.deepEqual(items.map((i) => i.id), ['TD-1'])
  })

  it('skips an entry already marked done', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — ✅ Готово.\n- **TD-2** — Открыта.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const items = await backlogOf(root)
    assert.deepEqual(items.map((i) => i.id), ['TD-2'])
  })

  it('keeps a held entry but flags it', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — Отложено: ждёт решения.\n- **TD-2** — Открыта.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const items = await backlogOf(root)
    assert.equal(items[0].blocked, true)
    assert.equal(items[1].blocked, false)
  })

  it('carries the record as plain prose for the card and the prompt', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — **Жирный** текст с `кодом` и [ссылкой](../x.md).\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const [item] = await backlogOf(root)
    assert.equal(item.detail, 'Жирный текст с кодом и ссылкой.')
  })

  it('reports a missing backlog as an empty list, not an error', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    assert.deepEqual(await backlogOf(root), [])
  })
})

describe('Host: starting work', () => {
  it('creates the run in the session project, names it after the record, and wakes the agent', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Починить шапку.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    const result = await call.call()
    assert.equal(result.kind, 'success')
    const files = await readdir(path.join(root, 'memory-bank', '.run'))
    assert.deepEqual(files, ['td-7.json'])
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8'))
    assert.equal(state.title, 'TD-7 — Починить шапку.')
    assert.equal(state.stage, 'van')
    assert.equal(call.woken.length, 1, 'the agent must be woken, or no work starts')
  })

  it('queues a message the session can replay: id, role and source', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    await call.call()
    const [message] = call.woken
    // The session format refuses a durable message without these, and a write that
    // skips the check fails on replay: the session becomes unreadable.
    assert.equal(typeof message.id, 'string')
    assert.ok(message.id.length > 0, 'a message without an id corrupts the session on replay')
    assert.equal(message.role, 'user')
    assert.equal(message.source.kind, 'mb-run')
    assert.ok(Array.isArray(message.content) && message.content[0].type === 'text')
  })

  it('gives every queued message its own id', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    await call.call()
    await call.call('resume')
    assert.equal(call.woken.length, 2)
    assert.notEqual(call.woken[0].id, call.woken[1].id)
  })

  it('queues the turn with a producer-owned source kind', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    await call.call()
    // Session format v4 refuses the retired `plugin` wrapper.
    assert.notEqual(call.woken[0].source.kind, 'plugin')
    assert.equal(call.woken[0].source.kind, 'mb-run')
  })

  it('refuses a second run and names the one that holds the project', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n- **TD-8** — Другая.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const second = await run(root, 'start TD-8')
    assert.equal(second.kind, 'error')
    assert.equal(second.busyWith, 'td-7')
    assert.match(second.text, /TD-7/)
  })

  it('refuses an item the backlog marks as held', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-5** — 🟡 Отложен, нет данных.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-5')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /отложенный/)
    assert.equal(call.woken.length, 0, 'nothing starts, so nothing is woken')
  })

  it('says so when no agent can be woken instead of reporting success', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-3** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const { commands: bare } = mount()
    const result = await bare['mb-gate'].handler({
      agent: { session: { header: { cwd: root } } },
      rawInput: 'start TD-3',
    })
    assert.match(result.text, /Агента нет в этом разговоре/)
    assert.equal(result.hint, true, 'a recorded decision is not a failure')
  })
})

describe('Host: gate decisions', () => {
  it('records a decision as the user made it and wakes the agent', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    await run(root, 'done')
    await run(root, 'done')            // at gate1
    const call = invocation(root, 'approve выглядит хорошо')
    const result = await call.call()
    assert.equal(result.kind, 'success')
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8'))
    assert.equal(state.gate.decision.choice, 'approve')
    assert.equal(state.gate.decision.by, 'user')
    assert.equal(state.stage, 'build')
    assert.equal(call.woken.length, 1)
  })

  it('refuses a decision when no gate is open', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const result = await run(root, 'approve')
    assert.equal(result.kind, 'error')
    assert.match(result.text, /no open gate/i)
  })
})

describe('Host: explain', () => {
  it('asks the agent about the record and wakes it', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-4** — Разобрать порог шапки.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'explain TD-4')
    const result = await call.call()
    assert.equal(result.kind, 'success')
    assert.equal(call.woken.length, 1)
    assert.match(call.woken[0].content[0].text, /TD-4/)
    assert.match(call.woken[0].content[0].text, /порог шапки/)
  })

  it('rejects an unknown id without waking anything', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-4** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'explain TD-999')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.equal(call.woken.length, 0)
  })
})

describe('Host: resume', () => {
  it('re-queues the agent for the stage the run is on, without touching the file', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const before = await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8')
    const call = invocation(root, 'resume')
    const result = await call.call()
    assert.equal(result.kind, 'success')
    assert.equal(call.woken.length, 1, 'the point is to wake the agent')
    assert.match(call.woken[0].content[0].text, /van/)
    assert.equal(await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8'), before)
  })

  it('names the open gate when one is waiting', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    await run(root, 'done')
    await run(root, 'done')
    const call = invocation(root, 'resume')
    await call.call()
    assert.match(call.woken[0].content[0].text, /гейт/)
  })

  it('refuses when there is no active run', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const result = await run(root, 'resume')
    assert.equal(result.kind, 'error')
  })
})

describe('Host: finish and the command grammar', () => {
  it('hides a finished run through the command', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    assert.equal((await run(root, 'finish')).kind, 'success')
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8'))
    assert.equal(state.status, 'cancelled')
  })

  it('rejects an unknown verb with usage instead of doing something arbitrary', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const result = await run(root, 'sabotage')
    assert.equal(result.kind, 'error')
    assert.match(result.text, /usage/i)
  })
})

describe('Host: the tools the model calls', () => {
  let tools
  before(() => { ({ tools } = mount()) })

  it('declares the output the tool registry requires', () => {
    for (const name of ['mb_status', 'mb_run']) {
      const definition = tools[name]
      assert.ok(definition, `${name} is registered`)
      assert.equal(typeof definition.output.render, 'function')
      assert.deepEqual(definition.output.render({}, { a: 1 }), [{ type: 'text', text: '{\n  "a": 1\n}' }])
    }
  })

  it('reads the run through the session the call belongs to', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const result = await tools.mb_status.execute({}, { agent: { session: { header: { cwd: root } } } })
    assert.equal(result.found, true)
    assert.equal(result.run.id, 'td-7')
  })

  it('advances the run through mb_run and reports a refusal with its reason', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const exec = { agent: { session: { header: { cwd: root } } } }
    const started = await tools.mb_run.execute({ action: 'start', title: 'Задача' }, exec)
    assert.equal(started.ok, true)
    const refused = await tools.mb_run.execute({ action: 'start', title: 'Другая' }, exec)
    assert.equal(refused.ok, false)
    assert.match(refused.stderr, /still active/)
  })

  it('rejects an unknown action rather than guessing one', async () => {
    await assert.rejects(
      () => tools.mb_run.execute({ action: 'teleport' }, {}),
      /unknown action/,
    )
  })
})