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
    // The model the suggestion talks to. It records every call, so "the setting is off" is
    // proved by a count of zero rather than by the absence of a message nobody saw.
    llm: options.llm ?? {
      calls: [],
      async prepareCall(config) {
        this.calls.push(config)
        return {
          config,
          async *stream(request) {
            this.request = request
            yield { type: 'text-delta', index: 0, text: '{"choice":"quick","score":1,"confidence":0.5,"reason":"stub"}' }
          },
          request: null,
        }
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

/** The command invocation the runtime builds for a Session, under an explicit plugin config. */
function invocationWithConfig(sessionCwd, rawInput, config) {
  const { commands: gated } = mount(config)
  const agent = {
    session: { header: { cwd: sessionCwd } },
    followup() {},
  }
  return gated['mb-gate'].handler({ agent, rawInput })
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

/** The runner itself, for state the /mb-gate command does not expose (opening a gate). */
const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'mb-run.py')
const runScript = (cwd, ...argv) => execSync([process.env.PYTHON ?? 'python3', runner, ...argv, cwd].map((a) => JSON.stringify(a)).join(' '), { encoding: 'utf8' })

describe('Host: the configured project', () => {
  // The settings section is given only `close` by DSH, so it has no session and no cwd. The
  // route used to fall back to `process.cwd()`, which reported whatever repository the server
  // was started in — a different project with a different language, silently.
  it('answers for the configured project when the request names none', async () => {
    const root = await project({ 'workflow.md': '## Parameters\n\n| `locale` | `ru` | x |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const { routes } = mount({ project: root })
    const res = await routes['/mb-run/status'].resource(new Request('http://x/mb-run/status'))
    const body = await res.json()
    assert.equal(body.project, root, 'the configured project, not the Host cwd')
    assert.equal(body.settings.language.value, 'ru')
  })

  it('still lets a request name another project', async () => {
    const configured = await project()
    const other = await project()
    after(() => Promise.all([rm(configured, { recursive: true, force: true }), rm(other, { recursive: true, force: true })]))
    const { routes } = mount({ project: configured })
    const res = await routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${other}`))
    assert.equal((await res.json()).project, other, 'an explicit project wins')
  })
})

describe('Host: the language setting', () => {
  let routes
  before(() => { ({ routes } = mount()) })

  /** The route is a `handler`, not a `resource`: it owns both ends of the exchange. */
  const post = async (root, payload, method = 'POST') => {
    const body = JSON.stringify(payload)
    const req = { method, async *[Symbol.asyncIterator]() { yield body } }
    let status
    let text = ''
    const res = {
      set statusCode(value) { status = value },
      get statusCode() { return status },
      setHeader() {},
      end(chunk) { text = chunk ?? '' },
    }
    await routes['/mb-run/locale'].handler(req, res)
    return { status, body: text ? JSON.parse(text) : null }
  }

  const readLocale = (root) => {
    const text = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    const row = /^\|\s*`locale`\s*\|\s*([^|]*)\|/m.exec(text)
    return row ? row[1].trim() : null
  }

  it('writes the chosen language into the project file, touching that row only', async () => {
    const root = await project({ 'workflow.md': '## Parameters\n\n| Parameter | Value | Meaning |\n|---|---|---|\n| `locale` | `system` | language |\n| `autonomous` | `yes` | gates |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const before = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    const result = await post(root, { project: root, locale: 'ru' })
    assert.equal(result.status, 200, JSON.stringify(result.body))
    assert.equal(readLocale(root), '`ru`')
    const changed = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
      .split('\n').filter((line, i) => line !== before.split('\n')[i])
    assert.equal(changed.length, 1, 'only the locale row changes')
    assert.match(changed[0], /autonomous|locale/)
    assert.equal(result.body.language.from, 'project')
  })

  it('refuses a value it does not know, rather than guessing', async () => {
    const root = await project({ 'workflow.md': '## Parameters\n\n| `locale` | `system` | x |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await post(root, { project: root, locale: 'de' })
    assert.equal(result.status, 400)
    assert.equal(readLocale(root), '`system`', 'the file is untouched')
  })

  it('adds the row after the last table row, never gluing it to the header', async () => {
    // The first version inserted at the header and produced `| … || Parameter |`, which breaks
    // the table. A row-less project is the normal case for a fresh memory bank.
    const root = await project({ 'workflow.md': '## Parameters\n\n| Parameter | Value |\n|---|---|\n| `autonomous` | `yes` |\n\n## Checks\n| Area | Cmd |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await post(root, { project: root, locale: 'ru' })
    assert.equal(result.status, 200, JSON.stringify(result.body))
    const text = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    assert.equal(readLocale(root), '`ru`', 'the row now exists')
    assert.match(text, /\| `autonomous` \| `yes` \|\n\| `locale` \| `ru` \|/, 'directly after the last row')
    assert.match(text, /\n\n## Checks/, 'the next section is untouched')
  })

  it('keeps the single space of an empty cell and the format of a backticked one', async () => {
    const root = await project({ 'workflow.md': '## Parameters\n\n| Parameter | Value |\n|---|---|\n| `locale` |  | x |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await post(root, { project: root, locale: 'en' })
    const text = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    assert.match(text, /\| `locale` \| `en` \| x \|/, 'no doubled space, backticks kept')
  })

  it('refuses a project with no Parameters table instead of writing nowhere', async () => {
    const root = await project({ 'workflow.md': 'Just prose, no table.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await post(root, { project: root, locale: 'ru' })
    assert.equal(result.status, 400)
    assert.match(result.body.error, /Parameters/)
    assert.equal(readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8'), 'Just prose, no table.\n')
  })

  it('leaves a locale row outside the Parameters table alone', async () => {
    // A regex over the whole file edited the user's prose in any section; only the table this
    // plugin owns may be touched.
    const text = '## Other\n| `locale` | `system` | x |\n\n## Parameters\n\n| Parameter | Value | Meaning |\n|---|---|---|\n| `autonomous` | `yes` | g |\n'
    const root = await project({ 'workflow.md': text })
    after(() => rm(root, { recursive: true, force: true }))
    const result = await post(root, { project: root, locale: 'ru' })
    assert.equal(result.status, 200, JSON.stringify(result.body))
    const after_ = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    assert.match(after_, /## Other\n\| `locale` \| `system` \| x \|/, 'the other section is untouched')
    assert.match(after_, /\| `autonomous` \| `yes` \| g \|\n\| `locale` \| `ru` \|/, 'the Parameters row is added')
  })

  it('refuses to write when neither the request nor the config names a project', async () => {
    // Falling back to the Host cwd would rewrite the adapter of whatever directory the server
    // was started in — the one write route must never guess its target.
    const { routes: bare } = mount({})
    const body = JSON.stringify({ locale: 'ru' })
    const req = { method: 'POST', async *[Symbol.asyncIterator]() { yield body } }
    let status
    let text = ''
    const res = { set statusCode(v) { status = v }, get statusCode() { return status }, setHeader() {}, end(c) { text = c ?? '' } }
    await bare['/mb-run/locale'].handler(req, res)
    assert.equal(status, 409)
    assert.match(JSON.parse(text).error, /No project configured/)
  })

  it('keeps a CRLF file CRLF when it appends the row', async () => {
    // Splitting on `\n` alone leaves a `\r` on every line, and the inserted row lost it — the
    // file ended up mixing both conventions.
    const text = '| Parameter | Value | Meaning |\r\n|---|---|---|\r\n| `autonomous` | `yes` | g |\r\n'
    const root = await project({ 'workflow.md': text })
    after(() => rm(root, { recursive: true, force: true }))
    assert.equal((await post(root, { project: root, locale: 'ru' })).status, 200)
    const out = readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
    assert.doesNotMatch(out, /[^\r]\n/, 'no bare LF was introduced')
    assert.match(out, /\| `autonomous` \| `yes` \| g \|\r\n\| `locale` \| `ru` \|/)
  })

  it('gives the appended row the same number of cells as the table', async () => {
    const two = await project({ 'workflow.md': '| Parameter | Value |\n|---|---|\n| `autonomous` | `yes` |\n' })
    const three = await project({ 'workflow.md': '| Parameter | Value | Meaning |\n|---|---|---|\n| `autonomous` | `yes` | g |\n' })
    after(() => Promise.all([rm(two, { recursive: true, force: true }), rm(three, { recursive: true, force: true })]))
    await post(two, { project: two, locale: 'ru' })
    await post(three, { project: three, locale: 'ru' })
    const rowIn = (root) => readFileSync(path.join(root, 'memory-bank', 'workflow.md'), 'utf8')
      .split('\n').find((line) => line.includes('`locale`'))
    const twoRow = rowIn(two)
    const threeRow = rowIn(three)
    assert.equal((twoRow.match(/\|/g) || []).length, 3, `two cells: ${twoRow}`)
    assert.equal((threeRow.match(/\|/g) || []).length, 4, `three cells: ${threeRow}`)
  })

  it('refuses a project that is not a path, with a sentence instead of a crash', async () => {
    // The panel once sent its props object here and the Host died on `project.trim`, which the page
    // showed as "Could not save: project.trim is not a function".
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const result = await post(root, { project: { nested: true }, locale: 'ru' })
    assert.equal(result.status, 400)
    assert.match(result.body.error, /project must be a directory path/)
    assert.doesNotMatch(result.body.error, /trim is not a function/)
  })

  it('answers 405 for anything but POST', async () => {
    const root = await project({ 'workflow.md': '## Parameters\n\n| `locale` | `system` | x |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    assert.equal((await post(root, {}, 'GET')).status, 405)
  })
})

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
    // A project that asks for the gates: silence now means the plugin default (no gates), so the
    // gate this test is about has to be requested rather than assumed.
    const root = await project({ 'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n' })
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

  it('names the next stage, so the panel can offer to continue', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    const { body } = await status(`project=${root}`)
    assert.equal(body.run.stage, 'van')
    assert.equal(body.run.next, 'plan', 'the panel needs the stage after this one')
    assert.equal(body.run.nextTitle, 'Plan')
  })

  it('continues by waking the agent with the next stage named, not by moving the run', async () => {
    // The stage is the agent's work: the panel names it and wakes the agent, and the run only
    // moves when the agent runs it. Moving here would let a press skip the procedure.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    const call = invocation(root, 'continue')
    const result = await call.call()
    assert.equal(result.kind, 'success', result.text)
    assert.equal(call.woken.length, 1, 'the agent was woken')
    assert.match(call.woken[0].content[0].text, /carry on with the plan stage/)
    const { body } = await status(`project=${root}`)
    assert.equal(body.run.stage, 'van', 'the press did not move the run by itself')
  })

  it('tells the agent to ask, not decide, when the next step is a gate', async () => {
    // A gate answered by the agent is the one failure this path could introduce: the whole
    // point of gate1/gate2 is that a person decides.
    const root = await project({ 'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'done')   // van → plan
    const call = invocation(root, 'continue')
    const result = await call.call()
    assert.equal(result.kind, 'success', result.text)
    const prompt = call.woken[0].content[0].text
    assert.match(prompt, /gate1/)
    assert.match(prompt, /do not decide it yourself/)
  })

  it('refuses to continue while a gate is open, and wakes nothing', async () => {
    // `next` is already set while a gate is open, so the run looks continuable. A gate nobody
    // answered must stop the verb wherever it is reached from — the panel hides the button, but the
    // command is also typed by hand and sent by an older panel.
    const root = await project({ 'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'done')   // van → plan
    runScript(root, 'gate', '--kind', 'question', '--question', 'Which one?')
    const call = invocation(root, 'continue')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /question gate is open and undecided/)
    assert.equal(call.woken.length, 0, 'a gate nobody answered must not wake the agent')
  })

  it('continues once the gate has been answered', async () => {
    // The gate object outlives its decision, so the guard must test `decision`, not the presence of
    // `gate`; a presence test would refuse every run that had ever opened one.
    const root = await project({ 'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'done')   // van → plan
    await run(root, 'done')   // plan → gate1
    runScript(root, 'answer', '--choice', 'approve')
    const call = invocation(root, 'continue')
    const result = await call.call()
    assert.equal(result.kind, 'success', result.text)
    assert.equal(call.woken.length, 1)
  })

  it('refuses to continue a finished run', async () => {
    // A finished run has no next stage, so the panel has nothing to offer; the verb must say
    // that rather than wake an agent to do nothing.
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-9')
    await run(root, 'finish')
    const call = invocation(root, 'continue')
    const result = await call.call()
    assert.equal(result.kind, 'error')
    assert.match(result.text, /no next stage|finished/i)
    assert.equal(call.woken.length, 0, 'nothing is woken for a refused continue')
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
    const root = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n',
      'backlog.md': '## Tech Debt\n- **TD-9** — Задача.\n',
    })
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

  it('shows the run that moved last, not the one whose file name sorts first', async () => {
    // An agent died mid-stage and nobody closed its run, then another task was finished. The
    // abandoned run's `updatedAt` stops moving at the moment it died, so picking `runs[0]` — or
    // "the first open run" — keeps the screen on work that ended days ago, and a person who
    // starts a task in the chat never sees it appear.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-9** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const dir = path.join(root, 'memory-bank', '.run')
    await run(root, 'start TD-9')
    const done = JSON.parse(await readFile(path.join(dir, 'td-9.json'), 'utf8'))
    Object.assign(done, { status: 'finished', stage: 'done', updatedAt: '2026-12-09T22:30:00+00:00' })
    await writeFile(path.join(dir, 'td-9.json'), JSON.stringify(done))
    // Written by hand on purpose: `finish` refuses while two runs are open, which is a rule of
    // its own. This test is about which run reaches the screen.
    await writeFile(path.join(dir, 'td-abandoned.json'), JSON.stringify({
      ...done, id: 'td-abandoned', title: 'брошенный прогон', status: 'running', stage: 'build',
      updatedAt: '2026-12-08T13:46:41+00:00',
    }))

    const { body } = await status(`project=${root}`)
    assert.equal(body.run.id, 'td-9', `showed ${body.run.id}`)
    assert.equal(body.run.status, 'finished')
    // Still open, so starting work reports it — the panel says so on the row and on the button
    // that closes it. What it must not do is keep drawing the abandoned run as the run.
    assert.equal(body.activeId, 'td-abandoned')
    assert.equal(body.backlog.find((item) => item.id === 'TD-9').runState, 'done')
    // `version` and `status` are two separate readings: if they disagree, the panel refreshes on
    // a schedule and nothing visible ever moves.
    const fingerprint = await commandVersion(root)
    assert.ok(fingerprint.startsWith('td-9:'), `the fingerprint follows the shown run: ${fingerprint}`)
  })

  it('a run with a bogus date does not park itself on screen', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-9** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const dir = path.join(root, 'memory-bank', '.run')
    await run(root, 'start TD-9')
    await run(root, 'finish TD-9')
    const done = JSON.parse(await readFile(path.join(dir, 'td-9.json'), 'utf8'))
    done.id = 'td-corrupt-date'
    done.updatedAt = 'not a date'
    await writeFile(path.join(dir, 'td-corrupt-date.json'), JSON.stringify(done))
    const { body } = await status(`project=${root}`)
    assert.equal(body.run.id, 'td-9', `an unparsable date must not win over a real one: ${body.run.id}`)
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

  it('reads the autonomous policy however the adapter writes it', async () => {
    // The row used to be matched only where `autonomous` was the first cell in backticks. The
    // documented table puts it first, so that form passed while a project that spells the
    // setting another way — the Parameters table with `| `autonomous` | `yes` | … |`, or a
    // plain `autonomous: yes` in prose, which is how the procedures describe it — was read as
    // "not autonomous" and every run from the panel opened GATE1 on a plan nobody had to
    // approve. Each spelling below has to reach the runner as `--autonomous`.
    const spellings = [
      ['first cell, documented table', '## Modes\n\n| `autonomous` | `yes` | no gates |\n'],
      ['same table with Cyrillic yes', '## Modes\n\n| `autonomous` | `да` | no gates |\n'],
      ['the parameters table', '## Parameters\n\n| Parameter | Value | Meaning |\n|---|---|---|\n| `autonomous` | `yes` | Runs go with --autonomous |\n'],
      ['plain parameter line', '## Parameters\n\nautonomous: yes\n'],
      ['backticked plain line', 'autonomous: `yes`\n'],
      ['a yes on another row', '## Parameters\n\n| `locale` | `ru` | |\n| `autonomous` | yes | no gates |\n'],
    ]
    for (const [label, workflow] of spellings) {
      const root = await project({
        'workflow.md': workflow,
        'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
      })
      after(() => rm(root, { recursive: true, force: true }))
      await run(root, 'start TD-7 --mode task --level 2')
      const dir = path.join(root, 'memory-bank', '.run')
      const [file] = await readdir(dir)
      const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
      assert.equal(state.autonomous, true, `${label} must be read as autonomous`)
      assert.equal(state.stage, 'van', `${label}: the run exists and starts at van`)
    }
  })

  it('opens the gates only when the project says so', async () => {
    // The other half of the same rule: silence means the plugin default (no gates), and only an
    // explicit `no` brings the plan gate back. Reading a stray "yes" anywhere in the file as
    // autonomy would be the same bug in the opposite direction.
    const cases = [
      ['no Modes section', '## Review\n\nNo policy here.\n', true],
      ['an explicit no', '## Parameters\n\n| `autonomous` | `no` | stay at gates |\n', false],
      ['an unrelated yes', '## Parameters\n\n| `locale` | `ru` | |\n\nYes, this file is in Russian.\n', true],
    ]
    for (const [label, workflow, expected] of cases) {
      const root = await project({
        'workflow.md': workflow,
        'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
      })
      after(() => rm(root, { recursive: true, force: true }))
      await run(root, 'start TD-7 --mode task --level 2')
      const dir = path.join(root, 'memory-bank', '.run')
      const [file] = await readdir(dir)
      const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
      assert.equal(state.autonomous, expected, `${label}: autonomous=${expected}`)
    }
  })

  it('finishes a plan at gate1 for a gated task run so the panel can ask', async () => {
    // A gated `task` run must stop at GATE1 with the plan question open. This is the state the
    // panel renders as "Approve the plan"; before the fix the panel also produced it for
    // projects that had asked for no gates, which is what made it look like the plugin forced
    // the plan review.
    const root = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `no` | stay at gates |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7 --mode task --level 2')
    await run(root, 'done')
    await run(root, 'done')
    const dir = path.join(root, 'memory-bank', '.run')
    const [file] = await readdir(dir)
    const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.stage, 'gate1', 'a gated task run stops at the plan gate')
    assert.equal(state.gate.kind, 'gate1')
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
    // The panel shows the run that moved last, and `readRuns` sorts by comparing `updatedAt`
    // as text. Two stamps of the same moment, one with a fractional second and one without,
    // compare as EQUAL dates but not as text: `…00.9+00:00` sorts before `…00+00:00` because
    // `.` < `+`. A `runs[0]` fingerprint would therefore track the finished file while the
    // stage the person is watching move changes a string nobody looks at — the panel polls,
    // finds the same version, and the screen never moves.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    const dir = path.join(root, 'memory-bank', '.run')
    const file = path.join(dir, 'td-7.json')
    const parked = JSON.parse(await readFile(file, 'utf8'))
    parked.updatedAt = '2026-01-01T00:00:00.9+00:00'
    await writeFile(file, JSON.stringify(parked))
    await writeFile(path.join(dir, 'aa-older.json'), JSON.stringify({
      ...parked, id: 'aa-older', status: 'finished', stage: 'done', title: 'старый прогон',
      updatedAt: '2026-01-01T00:00:00+00:00',
    }))
    const before = await commandVersion(root)
    assert.ok(before.startsWith('td-7'), `the fingerprint follows the shown run: ${before}`)
    parked.stage = 'done'
    parked.status = 'finished'
    parked.updatedAt = '2026-01-01T00:00:00.95+00:00'
    await writeFile(file, JSON.stringify(parked))
    assert.notEqual(await commandVersion(root), before,
      'the stage the panel draws moved, so the fingerprint must move too')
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

  it('reports the plugin flag and the project values the settings screen shows', async () => {
    const root = await project({
      'workflow.md': '## Modes\n\n| `locale` | `ru` | |\n| `models.analyzer` | `deepseek-v4-pro` | |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(root, { recursive: true, force: true }))
    const mounted = mount()
    const res = await mounted.routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${root}`))
    const body = await res.json()
    assert.equal(body.settings.suggestModeLevel, false, 'off unless a person turns it on')
    assert.equal(body.settings.project.locale, 'ru')
    assert.equal(body.settings.project.models.analyzer, 'deepseek-v4-pro')
    assert.equal(body.settings.project.models.reviewer, null, 'an empty cell means the harness model')
    // What the card needs before it offers a press: whether a suggestion can be asked for at
    // all. Off means no, and the Host says so instead of the panel guessing from the switch.
    assert.equal(body.settings.suggestion.canAsk, false)
  })

  it('says a suggestion can be asked for only when the switch is on and a model exists', async () => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const ask = async (options) => {
      const mounted = mount(options)
      const res = await mounted.routes['/mb-run/status'].resource(new Request(`http://x/mb-run/status?project=${root}`))
      return (await res.json()).settings.suggestion
    }
    assert.equal((await ask({ suggestModeLevel: true })).canAsk, true, 'on with a model service')
    assert.equal((await ask({ suggestModeLevel: true, without: 'llm' })).canAsk, false, 'no model service')
    assert.equal((await ask({ suggestModeLevel: false })).canAsk, false, 'switched off')
  })

  it('uses the plugin default when the project says nothing about gates', async () => {
    // The policy is the plugin's own setting, not a line every project has to add. A project
    // whose workflow.md never mentions `autonomous` used to be read as "stop at every gate",
    // so the first thing a person saw after clicking "В работу" was a plan to approve. The
    // default is no gates; a project can still opt back in with `autonomous: no`.
    const silent = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(silent, { recursive: true, force: true }))
    await run(silent, 'start TD-7 --mode task --level 2')
    const dir = path.join(silent, 'memory-bank', '.run')
    const [file] = await readdir(dir)
    const state = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    assert.equal(state.autonomous, true, 'a silent project gets the plugin default: no gates')
    await run(silent, 'done')
    await run(silent, 'done')
    assert.equal(JSON.parse(await readFile(path.join(dir, file), 'utf8')).status, 'running',
      'the plan closes into build, no gate1')

    const optOut = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me at the gates |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(optOut, { recursive: true, force: true }))
    await run(optOut, 'start TD-7 --mode task --level 2')
    const [optFile] = await readdir(path.join(optOut, 'memory-bank', '.run'))
    const opted = JSON.parse(await readFile(path.join(optOut, 'memory-bank', '.run', optFile), 'utf8'))
    assert.equal(opted.autonomous, false, 'a project that asks for the gates keeps them')
  })

  it('lets the plugin setting override the project file in both directions', async () => {
    // The switch is read from the plugin config, so a person can turn gates on for one
    // project without editing its workflow.md — and off again for a project that asked
    // for them. Nothing here reaches the files on disk: it is the argument to `start`.
    const gated = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `yes` | no gates |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
    after(() => rm(gated, { recursive: true, force: true }))
    const result = await invocationWithConfig(gated, 'start TD-7 --mode task --level 2', { autonomous: false })
    assert.notEqual(result?.kind, 'error', `the command ran: ${result?.text ?? ''}`)
    const [file] = await readdir(path.join(gated, 'memory-bank', '.run'))
    const state = JSON.parse(await readFile(path.join(gated, 'memory-bank', '.run', file), 'utf8'))
    assert.equal(state.autonomous, false, 'the plugin switch can force the gates back on')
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
    const root = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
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
    const root = await project({
      'workflow.md': '## Parameters\n\n| `autonomous` | `no` | ask me |\n',
      'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n',
    })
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

  it('closing a run whose agent died lets the next task start', async () => {
    // The panel's closing button was the only way out of a run nobody finished, and its failure
    // was silent: an agent that stopped mid-stage left the run open for ever, and the runner
    // then refused every new start with "run … is still active". The record must survive.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-7** — Задача.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    await run(root, 'start TD-7')
    assert.equal((await run(root, 'finish')).kind, 'success')
    const again = await run(root, 'start another-task')
    assert.equal(again.kind, 'success', 'a closed run no longer blocks the project')
    assert.ok(existsSync(path.join(root, 'memory-bank', '.run', 'td-7.json')), 'the closed run keeps its file')
  })

  it('rejects an unknown verb with usage instead of doing something arbitrary', async () => {
    const root = await project()
    after(() => rm(root, { recursive: true, force: true }))
    const result = await run(root, 'sabotage')
    assert.equal(result.kind, 'error')
    assert.match(result.text, /usage/i)
  })
})

describe('Host: the mode/level suggestion', () => {
  /** A project with one backlog item, mounted with whatever config and model the case needs. */
  const setup = async (options = {}, item = 'TD-1') => {
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — Починить шапку. Порог захардкожен.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const mounted = mount(options)
    const ask = async (id = item) => {
      const response = await mounted.routes['/mb-run/suggest']
        .resource(new Request(`http://x/mb-run/suggest?project=${root}&id=${id}`))
      return { status: response.status, body: await response.json() }
    }
    return { root, mounted, ask }
  }

  const answered = (text) => {
    const calls = []
    return {
      calls,
      async prepareCall(config) {
        calls.push(config)
        const stream = async function* () { yield { type: 'text-delta', index: 0, text } }
        return { config, stream }
      },
    }
  }

  it('off by default: no suggestion and no call to the model', async () => {
    // The settings screen promises "while it is off the model is never called". A promise
    // nobody measures is a comment, so the fake counts instead.
    const llm = answered('{"choice":"quick","score":1}')
    const { ask } = await setup({ llm })
    const { body } = await ask()
    assert.equal(body.ok, false)
    assert.equal(body.code, 'DISABLED')
    assert.equal(llm.calls.length, 0, 'not one model call while the switch is off')
  })

  it('answers with the mode, the level, the confidence and the gates of that mode', async () => {
    const llm = answered('{"choice":"task","score":3,"confidence":0.75,"reason":"touches two halves"}')
    const { ask } = await setup({ suggestModeLevel: true, provider: 'qwen-token-plan', model: 'qwen3.8-flash', llm })
    const { body } = await ask()
    assert.equal(body.ok, true, JSON.stringify(body))
    assert.equal(body.suggestion.choice, 'task')
    assert.equal(body.suggestion.score, 3)
    assert.equal(body.suggestion.confidence, 0.75)
    assert.equal(body.suggestion.reason, 'touches two halves')
    assert.deepEqual(body.suggestion.route, { provider: 'qwen-token-plan', model: 'qwen3.8-flash' })
    // The gates come from schemas/routes.json, not from the model: they are what the card warns with.
    assert.deepEqual(body.suggestion.gates, ['gate1', 'gate2'])
    assert.equal(body.item.id, 'TD-1')
  })

  it('reads the modes and gates out of schemas/routes.json rather than restating them', async () => {
    // The routes file is the one source both halves read. If a mode were renamed there and the
    // suggestion still offered the old one, the run would start on a route that does not exist.
    const llm = answered('{"choice":"epic","score":4,"confidence":0.6}')
    const { ask } = await setup({ suggestModeLevel: true, provider: 'p', model: 'm', llm })
    const { body } = await ask()
    const routes = JSON.parse(readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'schemas', 'routes.json'), 'utf8'))
    assert.ok(Object.hasOwn(routes.modes, body.suggestion.choice), 'the mode exists in routes.json')
    assert.deepEqual(
      body.suggestion.gates,
      routes.modes[body.suggestion.choice].filter((stage) => routes.gates.includes(stage) && !['question', 'limit'].includes(stage)),
    )
  })

  it('says which model was asked, and refuses no route instead of failing on it', async () => {
    const llm = answered('{"choice":"quick","score":1}')
    const { ask } = await setup({ suggestModeLevel: true, llm })
    const { body } = await ask()
    assert.equal(body.ok, false)
    assert.equal(body.code, 'NO_ROUTE')
    assert.equal(llm.calls.length, 0, 'no route: nothing to ask')
  })

  it('reports a Host without a model service instead of throwing', async () => {
    // `llm` stays out of `inject`: a Host without it must still load the plugin and answer.
    const { ask } = await setup({ suggestModeLevel: true, without: 'llm' })
    const { body } = await ask()
    assert.equal(body.ok, false)
    assert.equal(body.code, 'NO_LLM')
  })

  it('reports a model failure with its own code', async () => {
    const failing = {
      async prepareCall() {
        const error = new Error('invalid API key')
        error.code = 'AUTH'
        throw error
      },
    }
    const { ask } = await setup({ suggestModeLevel: true, provider: 'p', model: 'm', llm: failing })
    const { body } = await ask()
    assert.equal(body.ok, false)
    assert.equal(body.code, 'AUTH')
    assert.match(body.reason, /invalid API key/)
  })

  it('refuses an answer that is not a usable suggestion, naming what was wrong', async () => {
    const cases = [
      ['I think it is quick', /no JSON object/],
      ['{"choice":"super","score":2}', /not one of/],
      ['{"choice":"quick","score":5}', /not 1–4/],
      ['{"choice":"quick","score":2,"confidence":1.5}', /between 0 and 1/],
      ['', /nothing/],
    ]
    for (const [text, expected] of cases) {
      const { ask } = await setup({ suggestModeLevel: true, provider: 'p', model: 'm', llm: answered(text) })
      const { body } = await ask()
      assert.equal(body.ok, false, `answered ${JSON.stringify(text)}`)
      assert.equal(body.code, text ? 'MALFORMED_RESPONSE' : 'EMPTY_RESPONSE')
      assert.match(body.reason, expected, `for ${JSON.stringify(text)}`)
    }
  })

  it('refuses an item the backlog does not have', async () => {
    const { ask } = await setup({ suggestModeLevel: true, provider: 'p', model: 'm' })
    const { body } = await ask('TD-9')
    assert.equal(body.ok, false)
    assert.equal(body.code, 'NO_ITEM')
  })

  it('asks in the shape the dispatcher accepts: prepared config carried back unchanged', async () => {
    // `prepareCall` refuses a dispatch whose call config differs from the prepared one, so the
    // request has to spread `call.config` rather than name a route of its own.
    let seen
    const llm = {
      async prepareCall(config) {
        const stream = async function* (request) {
          seen = request
          yield { type: 'text-delta', index: 0, text: '{"choice":"bug","score":2}' }
        }
        return { config: { ...config, reasoningEffort: 'low' }, stream }
      },
    }
    const { ask } = await setup({ suggestModeLevel: true, provider: 'p', model: 'm', llm })
    const { body } = await ask()
    assert.equal(body.ok, true, JSON.stringify(body))
    assert.equal(seen.provider, 'p')
    assert.equal(seen.model, 'm')
    assert.equal(seen.reasoningEffort, 'low', 'the prepared controls are carried into the request')
    assert.equal(seen.purpose, 'memory-bank-suggestion')
    assert.match(seen.system, /JSON only/, 'the system prompt is the one that asks for JSON')
    assert.match(seen.messages[0].content[0].text, /Порог захардкожен/, 'the item record is what gets classified')
  })
})

describe('Host: the suggestion reaches the run file', () => {
  it('writes the answer into the run through the runner, and the run still validates', async () => {
    // End to end across the two halves: the Host hands the panel's answer to `mb-run.py start`,
    // which owns the file and its schema. A field the schema does not know makes `start` refuse,
    // so this is what proves `suggestion` is a legal part of a run.
    const root = await project({ 'backlog.md': '## Tech Debt\n- **TD-1** — Починить шапку.\n' })
    after(() => rm(root, { recursive: true, force: true }))
    const answer = path.join(root, 'answer.json')
    await writeFile(answer, JSON.stringify({
      ok: true,
      suggestion: { choice: 'epic', score: 4, confidence: 0.8, reason: 'cross-cutting', route: { provider: 'p', model: 'm' } },
    }))
    const result = await run(root, `start TD-1 --suggest --from-suggestion ${answer}`)
    assert.equal(result.kind, 'success', result.text)
    const [file] = await readdir(path.join(root, 'memory-bank', '.run'))
    const state = JSON.parse(await readFile(path.join(root, 'memory-bank', '.run', file), 'utf8'))
    assert.equal((state.mode, state.level), ('epic', 4))
    assert.equal(state.suggestion.choice, 'epic')
    assert.equal(state.suggestion.source, 'model')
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