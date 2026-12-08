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
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, realpath, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'

import { apply } from '../index.js'

/**
 * The Session package of the Harness this checkout belongs to.
 *
 * A bundle cannot import it, so the shape of a queued message is only checkable against
 * the installed copy. `DSH_SESSION_PACKAGE` overrides the lookup; without it the package
 * is found through the `dsh` binary on PATH, and the test skips when neither works.
 */
async function installedSession() {
  const explicit = process.env.DSH_SESSION_PACKAGE
  if (explicit) return import(explicit)
  // `dsh` is a symlink to `<prefix>/lib/node_modules/@deepseek-ai/dsh/lib/bin.js`. Walk up
  // from there and take the first ancestor that actually carries the package, rather than
  // assuming how deep the binary sits.
  const bin = execSync('command -v dsh', { encoding: 'utf8', shell: '/bin/sh' }).trim()
  let directory = path.dirname(await realpath(bin))
  for (let depth = 0; depth < 4; depth += 1) {
    const entry = path.join(directory, 'node_modules', '@deepseek-ai', 'dsh-session', 'lib', 'index.js')
    if (existsSync(entry)) return import(entry)
    directory = path.dirname(directory)
  }
  throw new Error(`@deepseek-ai/dsh-session not found near ${bin}`)
}

/** A project directory with whatever memory-bank files the case needs. */
async function project(files = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'mb-run-'))
  await mkdir(path.join(root, 'memory-bank', '.run'), { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(root, 'memory-bank', name)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, content)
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
    // Reassigned per invocation, because a rename belongs to one Session and is read
    // back through the invocation that caused it.
    sessionTitle: {
      rename(session, title) {
        return { session, title }
      },
    },
  }
  if (options.without) delete services[options.without]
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
    // Cordis runs the callback only once every listed service exists; a missing one
    // keeps the plugin pending instead of running it. Modelling that is what lets a test
    // catch `sessionTitle` being added to `inject` and taking the whole command with it.
    inject: (names, callback) => {
      const missing = names.filter((name) => !services[name])
      if (missing.length) return { pending: true, missing }
      const available = {}
      for (const name of names) available[name] = services[name]
      callback(injected({ ...services, ...available }))
      return { pending: false }
    },
    effect: (fn) => fn(),
  }
  const injectedServices = { tools: services.tools }
  Object.assign(ctx, { tools: services.tools })
  for (const name of ['commands', 'webServer', 'sessionTitle']) {
    Object.defineProperty(ctx, name, {
      get() { throw new Error(`cannot get property "${name}" without inject`) },
    })
  }
  apply(ctx, options)
  return { tools, commands, routes, sessionTitle: services.sessionTitle }
}

/** The command invocation the runtime builds for a Session. */
function invocation(sessionCwd, rawInput, extra = {}) {
  const woken = []
  const agent = {
    session: { header: { cwd: sessionCwd } },
    followup(message) { woken.push(message); },
    ...extra,
  }
  const renamed = []
  sessionTitle.rename = (session, title) => { renamed.push({ session, title }); return { title } }
  return { call: (input = rawInput) => commands['mb-gate'].handler({ agent, rawInput: input }), woken, agent, renamed }
}


/** The fingerprint the panel polls, through the real tool. */
async function commandVersion(root) {
  const tool = mount().tools.mb_run
  const state = await tool.execute({ action: 'version' }, { agent: { session: { header: { cwd: root } } } })
  return state && state.version
}

const { commands, sessionTitle } = mount()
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

  it('starts in the mode the caller named, not in a fixed one', async () => {
    // VAN decides the mode; the panel used to overwrite that decision with task/2, so
    // a look-only correction paid an approval gate it never needed. The route in the run
    // file is the evidence: `quick` starts at build, `task` at van with a plan gate.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Починить шапку.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await invocation(root, 'start TD-7 --mode quick --level 1').call()
    assert.equal(result.kind, 'success')
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', 'td-7.json'), 'utf8'))
    assert.equal(state.mode, 'quick')
    assert.equal(state.level, 1)
    assert.equal(state.stage, 'build', 'a quick run has no plan and no gate to wait behind')
    assert.equal(state.title, 'TD-7 — Починить шапку.', 'the flags are not part of the title')
  })

  it('refuses a level outside 1-4 instead of starting a malformed run', async () => {
    // The first parser read one digit, so "--level 33" set 3 and left "--level 33" in
    // the title. Levels are 1-4 by schema, so the panel must not start anything with a
    // level the run file would refuse half a second later.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await invocation(root, 'start новая задача --level 33').call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /1, 2, 3 or 4/)
  })

  it('keeps its documented default for a bare start', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await invocation(root, 'start новое название').call()
    const files = await readdir(path.join(root, 'memory-bank', '.run'))
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', files[0]), 'utf8'))
    assert.equal(state.mode, 'task')
    assert.equal(state.level, 2)
    assert.equal(state.title, 'новое название')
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

  it('queues a message the installed Harness accepts, not merely a plausible shape', async (t) => {
    const session = await installedSession().catch(() => undefined)
    if (session === undefined) return t.skip('@deepseek-ai/dsh-session is not resolvable from here')
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    await call.call()
    // Hand-checking the fields above missed the real defect once: the writer accepted a
    // message the loader then rejected, so the session would not open again. Route the
    // captured message through the same adoption and surface code the loader runs.
    const events = [
      { type: 'turn/start', seq: 0, time: 1, data: { turn: 1 } },
      { type: 'step/start', seq: 1, time: 2, data: { turn: 1, step: 1 } },
      { type: 'user/message', seq: 2, time: 3, data: call.woken[0], surfaceOp: 'append' },
    ]
    assert.doesNotThrow(() => {
      const adopted = events.map((event) => session.adoptSessionEvent(event))
      const folded = session.foldSurface(adopted, [])
      assert.deepEqual(folded.nodes, [2], 'the message must reach the model-visible surface')
    })
  })

  it('names the chat after the task it starts, so the list is not a wall of "Untitled"', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Починить шапку.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7')
    await call.call()
    // The session title the GUI derives from the first message is unreadable, and a chat
    // started from a button never sees a first message at all: without this the row stays
    // "Untitled" until the person renames it by hand.
    assert.equal(call.renamed.length, 1, 'starting a task must name its chat')
    assert.match(call.renamed[0].title, /^TD-7 /, 'the backlog id leads, as VAN step 0.0 prescribes')
    assert.match(call.renamed[0].title, /Починить шапку/)
  })

  it('keeps a long Cyrillic title within the service byte budget, ellipsis included', async () => {
    const long = 'MB-0012 Исправить отображение статуса проверки в панели прогона при красных тестах'
    const root = await project({ 'backlog.md': `## Tech Debt\n- **MB-0012** — ${long.slice('MB-0012 '.length)}.\n` })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start MB-0012')
    await call.call()
    const [{ title }] = call.renamed
    // The service counts UTF-8 bytes (maxTitleBytes 80) and silently cuts the tail, so a
    // title that merely looks short in characters arrives mulched and without its
    // ellipsis. The plugin does the cutting itself, on a word boundary.
    assert.ok(Buffer.byteLength(title, 'utf8') <= 80, `over budget: ${Buffer.byteLength(title, 'utf8')} bytes`)
    assert.ok(title.endsWith('…'), `lost its ellipsis: ${title}`)
    assert.ok(title.startsWith('MB-0012 '), `lost its id: ${title}`)
  })

  it('reserves room for the ellipsis instead of letting it push past the budget', async () => {
    // A description whose word boundary sits just under the byte limit: cutting there and
    // then appending "…" would exceed the service's budget, which is why the ellipsis is
    // subtracted before the cut rather than added after it.
    const long = `${'A'.repeat(76)} bbcccccc`
    const root = await project({ 'backlog.md': `## Tech Debt\n- **TD-9** — ${long}.\n` })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-9')
    await call.call()
    const [{ title }] = call.renamed
    assert.ok(Buffer.byteLength(title, 'utf8') <= 80, `over budget: ${Buffer.byteLength(title, 'utf8')} bytes`)
    assert.ok(title.endsWith('…'), title)
  })

  it('leaves the chat name alone when the start is refused', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const second = invocation(root, 'start TD-8')
    const result = await second.call()
    assert.equal(result.kind, 'error', 'one run per project')
    // The second conversation did not begin this task, so it must not be named after it.
    assert.equal(second.renamed.length, 0)
  })

  it('starts the task even when the Host has no title service', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    // A missing title service is cosmetic; refusing to start the run is not. The command
    // must therefore depend on `commands` only and reach the title service with `get()`.
    const bare = mount({ without: 'sessionTitle' })
    const call = { agent: { session: { header: { cwd: root } }, followup() {} }, rawInput: 'start TD-7' }
    const result = await bare.commands['mb-gate'].handler(call)
    assert.equal(result.kind, 'success')
    assert.ok(existsSync(path.join(root, 'memory-bank', '.run', 'td-7.json')))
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

  it('refuses a negative level instead of swallowing the flag into the title', async () => {
    // TD-004: `--level -1` was not matched by the flag pattern, so the level silently stayed
    // 2 and "--level -1" stayed in the title — the run was even named after it (`level-1`).
    // The schema allows 1-4, so a negative value has no meaning to fall back to.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    // All three spellings the panel can receive: the flag last, first, and with `=`.
    for (const line of ['start Задача с минусом --level -1', 'start --level -1 Задача', 'start Задача --level=-1']) {
      const call = invocation(root, line)
      const result = await call.call()
      assert.equal(result.kind, 'error', `${line}: a negative level is refused`)
      assert.match(result.text, /1, 2, 3 or 4, not -1/)
      assert.equal(call.woken.length, 0, `${line}: nothing is started, so nothing is woken`)
    }
    const dir = path.join(root, 'memory-bank', '.run')
    assert.equal(existsSync(dir) ? (await readdir(dir)).length : 0, 0, 'no run file is written')
  })

  it('still reads a normal level, and strips a flag written after it', async () => {
    // The guard against over-correcting: a negative sign in the pattern must not start
    // eating ordinary values. The second call puts `--level` LAST, so the stripper (not the
    // reader, which leaves the match in `rest`) is what has to remove it from the title.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start Первая --level 3')
    let dir = path.join(root, 'memory-bank', '.run')
    let [file] = await readdir(dir)
    let state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.level, 3)
    assert.doesNotMatch(state.title, /--level/)
    await rm(dir, { recursive: true, force: true })

    await run(root, 'start --level 3 Вторая')
    dir = path.join(root, 'memory-bank', '.run')
    ;[file] = await readdir(dir)
    state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.level, 3)
    assert.equal(state.title, 'Вторая', `the trailing flag is stripped from the title: ${state.title}`)
  })

  it('runs a finished item again when the command says --reopen, keeping the old record', async () => {
    // The panel always starts an item by its title, so the refusal's "use another name" is not
    // something a panel user can act on. `--reopen` is the panel's way to say "again".
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const dir = path.join(root, 'memory-bank', '.run')
    await run(root, 'start TD-7')
    const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'mb-run.py')
    execSync(`python3 ${JSON.stringify(script)} finish ${JSON.stringify(root)} --cancelled`)
    const refused = await run(root, 'start TD-7')
    assert.equal(refused.kind, 'error', 'a plain re-run is still refused')

    const reopened = await invocation(root, 'start TD-7 --reopen').call()
    assert.equal(reopened.kind, 'success', reopened.text)
    const files = await readdir(dir)
    assert.equal(files.length, 2, `the previous record is kept beside the new one: ${files}`)
    const kept = files.find((f) => f.startsWith('td-7.') && f !== 'td-7.json')
    assert.ok(kept, `kept copy present: ${files}`)
    const old = JSON.parse(await readFile(path.join(dir, kept), 'utf8'))
    assert.equal(old.status, 'cancelled', 'the kept record is the finished one')
    const fresh = JSON.parse(await readFile(path.join(dir, 'td-7.json'), 'utf8'))
    assert.equal(fresh.status, 'running')
    assert.doesNotMatch(fresh.title, /--reopen/, 'the flag is not part of the title')
  })

  it('follows the project policy: a run started from the panel has no gates', async () => {
    // workflow.md § Modes `autonomous: да` — the person asked to be stopped only for what the
    // agent cannot do itself, so a click on "В работу" must not create a gated run.
    const root = await project({
      'workflow.md': '## Modes\n\n| `autonomous` | `да` | no gates |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const dir = path.join(root, 'memory-bank', '.run')
    const [file] = await readdir(dir)
    const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.autonomous, true)
    await run(root, 'done')
    await run(root, 'done')
    assert.equal(JSON.parse(await readFile(path.join(dir, file), 'utf8')).status, 'running',
      'plan closes straight into build instead of opening gate1')
  })

  it('reads every --level, and refuses two that disagree', async () => {
    // TD-007: `--level 4 --level -1` took 4, left the second flag in the title and named the run
    // after it. Every occurrence is read now, and disagreement is a refusal, not a coin toss.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start Задача --level 4 --level -1')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /1, 2, 3 or 4, not -1/)
    const mixed = await invocation(root, 'start Задача --level 1 --level 3').call()
    assert.equal(mixed.kind, 'error', 'two different levels are refused')
    assert.match(mixed.text, /twice/)
    const same = await invocation(root, 'start Задача --level 3 --level 3').call()
    assert.equal(same.kind, 'success', 'the same level twice is harmless')
    const dir = path.join(root, 'memory-bank', '.run')
    const names = await readdir(dir)
    const state = JSON.parse(await readFile(path.join(dir, names[0]), 'utf8'))
    assert.equal(state.level, 3)
    assert.doesNotMatch(state.title, /--level/)
  })

  it('refuses a held item whose id is a pair', async () => {
    // TD-009: `TD-3 / TD-4` was not accepted as an id, the record was never found, and the
    // hold marker was skipped. Reproduced live from the panel.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-3 / TD-4** — 🟡 Отложено, ждёт решения.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-3 / TD-4')
    const result = await call.call()
    assert.equal(result.kind, 'error', result.text)
    assert.match(result.text, /marked as held/)
    assert.equal(call.woken.length, 0)
  })

  it('names a free-text run after its own title, in any alphabet', async () => {
    // TD-010: two Russian titles shared the run name `task`, so the second could not start.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const first = await run(root, 'start Продолжить работу')
    assert.equal(first.kind, 'success', first.text)
    const dir = path.join(root, 'memory-bank', '.run')
    assert.deepEqual(await readdir(dir), ['продолжить-работу.json'])
  })

  it('finds a finished task\'s reflection and archive even when the names differ', async () => {
    // FI-001: the run is `td-7-some-long-title`, the reflection is `reflection-td-7.md`.
    const root = await project({
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
      'reflection/reflection-td-7.md': '# Reflection\n',
      'archive/archive-td-7.md': '# Archive\n',
    })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const mounted = mount()
    const res = await mounted.routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${root}`))
    const body = await res.json()
    assert.deepEqual(body.run.artifacts, {
      reflection: 'memory-bank/reflection/reflection-td-7.md',
      archive: 'memory-bank/archive/archive-td-7.md',
    })
  })

  it('says nothing when a task left no artefacts', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-8** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-8')
    const mounted = mount()
    const res = await mounted.routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${root}`))
    const body = await res.json()
    assert.equal(body.run.artifacts, null)
  })

  it('keeps the request as typed, and tells the agent what was asked', async () => {
    // FI-004: the run kept only the title, and the wake message said "Задача <title> взята в
    // работу" — an agent in another chat had no idea what the task was.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7 --mode bug --level 1')
    await call.call()
    const dir = path.join(root, 'memory-bank', '.run')
    const [file] = await readdir(dir)
    const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.request, 'TD-7 --mode bug --level 1', 'the request is kept as typed')
    assert.ok(state.title.startsWith('TD-7'), 'the title is still the readable one')
    assert.ok(!/--mode|--level/.test(state.title), 'flags never reach the title')
  })

  it('fingerprints the run the panel shows, not merely the newest file', async () => {
    // The panel shows the ACTIVE run; `readRuns` sorts by `updatedAt`. Here the active run is
    // given an older timestamp than a finished one, so a `runs[0]` fingerprint would track the
    // wrong file and the visible stage change would move nothing.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const dir = path.join(root, 'memory-bank', '.run')
    const file = path.join(dir, 'td-7.json')
    const parked = JSON.parse(await readFile(file, 'utf8'))
    parked.updatedAt = '2026-01-01T00:00:00+00:00'
    await writeFile(file, JSON.stringify(parked))
    await writeFile(path.join(dir, 'zz-older.json'), JSON.stringify({
      ...parked, id: 'zz-older', status: 'finished', stage: 'done', title: 'старый прогон',
      updatedAt: '2030-01-01T00:00:00+00:00',
    }))
    const before = await commandVersion(root)
    assert.ok(before.startsWith('td-7'), `the fingerprint follows the active run: ${before}`)
    parked.stage = 'checks'
    parked.updatedAt = '2026-01-01T00:00:05+00:00'
    await writeFile(file, JSON.stringify(parked))
    assert.notEqual(await commandVersion(root), before, 'a visible change moves the fingerprint')
  })

  it('offers a cheap fingerprint that moves exactly when a run file does', async () => {
    // The panel polls this instead of reloading: a reload that changed nothing looked the same
    // as one never made, so a finished run stayed on screen.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const before = await commandVersion(root)
    assert.equal(before, 'none')
    await run(root, 'start TD-7')
    const started = await commandVersion(root)
    assert.notEqual(started, 'none')
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await run(root, 'done')
    assert.notEqual(await commandVersion(root), started, 'a stage change moves the fingerprint')
  })

  it('finds the runner beside the bundle, wherever the checkout lives', () => {
    // The bundle sits at <root>/dsh-plugin and the script at <root>/scripts: installing the whole
    // checkout anywhere must work without MB_PLUGIN_ROOT or a fixed home path.
    const bundle = fileURLToPath(new URL('..', import.meta.url))      // .../dsh-plugin
    const root = path.dirname(bundle)                                  // the checkout
    const script = path.join(root, 'scripts', 'mb-run.py')
    assert.ok(existsSync(script), `the runner exists beside the bundle: ${script}`)
    const fromIndex = path.join(bundle, '..', 'scripts', 'mb-run.py')
    assert.equal(path.resolve(fromIndex), path.resolve(script), 'the plugin resolves its runner from its own directory')
  })

  it('reads the stage route from the shared routes file, not a private table', () => {
    // The route per mode was duplicated in Python and JS; it now lives in schemas/routes.json
    // and both sides read it. A test that only checked the rendered route would stay green if the
    // JS table were re-hard-coded out of sync, so this asserts the source.
    const checkout = fileURLToPath(new URL('../..', import.meta.url))
    const routes = JSON.parse(readFileSync(path.join(checkout, 'schemas', 'routes.json'), 'utf8'))
    assert.deepEqual(routes.modes.task, ['van', 'plan', 'gate1', 'build', 'checks', 'review', 'gate2', 'reflect', 'done'])
    assert.ok(Array.isArray(routes.modes.quick), 'every mode has a route')
  })

  it('hints the model and the language to the agent from the project settings', async () => {
    // The Modes table in workflow.md names a preferred model per role and a working locale;
    // the panel forwards them as a hint, never a switch (the harness owns the model).
    const root = await project({
      'workflow.md': '## Modes\n\n| `locale` | `ru` | |\n| `models.analyzer` | `deepseek-v4-pro` | |\n| `models.reviewer` | `qwen-max` | |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-7 --mode bug --level 1')
    await call.call()
    const text = call.woken[0].content[0].text
    assert.match(text, /deepseek-v4-pro/, 'the analyzer model is named')
    assert.match(text, /qwen-max/, 'the reviewer model is named')
    assert.match(text, /“ru”/, 'the working locale is named')
  })

  it('says nothing about models when the project leaves them empty', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-8** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start TD-8 --mode bug --level 1')
    await call.call()
    const text = call.woken[0].content[0].text
    assert.doesNotMatch(text, /Предпочитаемые модели/, 'no model hint when none is set')
    assert.doesNotMatch(text, /на языке/, 'no locale hint when it is system')
  })

  it('asks for a name instead of starting an unnamed run', async () => {
    // The script requires --title; a bare /start used to build the command without one.
    // Asking is the honest answer, and nothing is created or woken.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const call = invocation(root, 'start')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /Name the task/)
    assert.equal(call.woken.length, 0)
    assert.equal(existsSync(path.join(root, 'memory-bank', '.run')) ? (await readdir(path.join(root, 'memory-bank', '.run'))).length : 0, 0)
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
    assert.match(result.text, /marked as held/)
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
    assert.match(result.text, /No agent in this conversation/)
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
    assert.match(call.woken[0].content[0].text, /gate/)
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

  it('advances the run through the tool, in the argument order the script reads', async () => {
    // The tool and the command line are two callers of the same script, and the script
    // used to read only one of their two argument orders: `mb_run done` sent
    // `done <project>` and a start sent `<project>` before the command. Both must work,
    // and a start must actually produce the run rather than exiting 0 with nothing.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const exec = { agent: { session: { header: { cwd: root } }, followup() {} } }
    const started = await tools.mb_run.execute({ action: 'start', title: 'Задача' }, exec)
    assert.ok(started, 'start returned a run')

    const dir = path.join(root, 'memory-bank', '.run')
    const state = async () => JSON.parse(await readFile(path.join(dir, (await readdir(dir))[0]), 'utf8'))
    assert.equal((await state()).stage, 'van')

    const done = await tools.mb_run.execute({ action: 'done', note: 'разведка сделана' }, exec)
    assert.ok(done)
    assert.equal((await state()).stage, 'plan')
  })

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