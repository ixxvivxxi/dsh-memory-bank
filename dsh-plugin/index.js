/**
 * Host half of dsh-mb-run.
 *
 * The plugin is a *view* over a file, not an owner of state. `memory-bank/.run/<id>.json`
 * in the project directory is written by `scripts/mb-run.py` from the Memory Bank
 * plugin and read here; the tools below only read it and advance it through the same
 * script, so the CLI flow, a `.agents/skills` harness, and this GUI cannot disagree
 * about where a run stands.
 *
 * No Cordis imports at module top level: the bundle is loaded through the manifest
 * loader, which does not resolve `@deepseek-ai/*` by name.
 */

import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Locations tried, in order, to find the runner this plugin drives.
 *
 * The checkout's own directory comes first: the bundle lives at `<root>/dsh-plugin` and the script
 * at `<root>/scripts`, so wherever the checkout is dropped, the plugin finds its runner without
 * being told. The environment variable and the conventional ~/projects location stay as fallbacks
 * for installs that put the bundle somewhere else.
 */
const SCRIPT_CANDIDATES = [
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'mb-run.py'),
  process.env.MB_PLUGIN_ROOT && path.join(process.env.MB_PLUGIN_ROOT, 'scripts', 'mb-run.py'),
  path.join(process.env.HOME ?? '', 'projects', 'dsh-memory-bank', 'scripts', 'mb-run.py'),
].filter(Boolean)

const MAX_RUN_BYTES = 256 * 1024

/** Stage route per mode, gates, decisions and attempt limits — one source shared with the runner. */
function readRoutes() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'routes.json')
  const parsed = JSON.parse(readFileSync(file, 'utf8'))
  const modes = { ...parsed.modes }
  // The panel only needs the route; the other tables are the runner's own policy.
  Object.keys(modes).forEach((mode) => {
    if (!Array.isArray(modes[mode]) || modes[mode].length === 0) {
      throw new Error(`routes.json: mode ${JSON.stringify(mode)} has no stage route`)
    }
  })
  return parsed
}

// Read once at load: the file changes only with a release, so a live re-read buys nothing.
const MODE_ROUTES = readRoutes().modes

function scriptPath() {
  for (const candidate of SCRIPT_CANDIDATES) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(
    `mb-run.py not found. Looked in: ${SCRIPT_CANDIDATES.join(', ')}. `
    + 'Set MB_PLUGIN_ROOT to the memory-bank checkout.',
  )
}

/**
 * Queue the agent's next turn with the reason, and say so in the result.
 *
 * A command is not a user turn, so writing the run file alone changes nothing: the
 * agent has to be woken for the stage to actually run. The same call is used by every
 * action that starts or advances work, so one branch cannot forget it.
 */
function wake(agent, text) {
  if (!agent || typeof agent.followup !== 'function') {
    return { woken: false, hint: true, text: 'Saved. No agent in this conversation — continue with the mb-go command in the chat.' }
  }
  try {
    // A durable user message needs a stable `id`, a `role` and a producer-owned source.
    // Writing the object by hand without `id` was accepted by the session writer and
    // then failed replay with "lacks an identified message", which corrupted the
    // session. `@deepseek-ai/dsh-llm` is not resolvable from a bundle, so the shape its
    // `createUserMessage` produces is built here.
    agent.followup({
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source: { kind: 'mb-run' },
    })
    return { woken: true, text: '\n\nThe agent received the task and is starting the stage.' }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { woken: false, hint: true, text: `Saved, but the agent could not be woken: ${message}` }
  }
}

/**
 * The title service's byte budget for an accepted name (`maxTitleBytes`, which the
 * shipped profile sets to 80). It counts UTF-8 bytes, not characters, so a Cyrillic
 * description runs out twice as fast as a Latin one — measuring in `length` would cut
 * mid-word and drop the ellipsis entirely.
 */
const TITLE_MAX_BYTES = 80

/**
 * The chat name a started run should carry, in the form VAN step 0.0 prescribes:
 * the backlog id first, then a short description of the task itself.
 *
 * The GUI derives a title from the first human message, and a run started from a
 * button produces no such message — so without this the conversation stays "Untitled"
 * in the list until the person renames it by hand.
 */
function chatTitle(title) {
  const trimmed = typeof title === 'string' ? title.trim() : ''
  if (!trimmed) return undefined
  if (Buffer.byteLength(trimmed, 'utf8') <= TITLE_MAX_BYTES) return trimmed
  // Cut on a word boundary when there is one close to the limit, then reserve the three
  // bytes the ellipsis itself costs so the result never exceeds the service's budget.
  const ellipsis = '…'
  const budget = TITLE_MAX_BYTES - Buffer.byteLength(ellipsis, 'utf8')
  let cut = ''
  let used = 0
  for (const character of trimmed) {
    const bytes = Buffer.byteLength(character, 'utf8')
    if (used + bytes > budget) break
    cut += character
    used += bytes
  }
  const lastSpace = cut.lastIndexOf(' ')
  const head = (lastSpace > cut.length / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()
  return `${head}${ellipsis}`
}

/**
 * Name the conversation that started this run.
 *
 * Optional on purpose: `sessionTitle` is contributed by the base bundle, but a Host
 * without it must still be able to start work — an unnameable chat is cosmetic, an
 * unstarted task is not.
 */
function renameChat(sessionTitle, agent, title) {
  const name = chatTitle(title)
  const session = agent && agent.session
  if (!name || !sessionTitle || typeof sessionTitle.rename !== 'function' || !session) return false
  try {
    sessionTitle.rename(session, name)
    return true
  } catch {
    return false
  }
}

/**
 * Absolute directory of the Session that owns a call.
 *
 * The header is the durable record (`session.header.cwd`); `agent.meta` mirrors it only
 * where a factory supplied creation metadata, and is absent for sessions opened by the
 * web UI. Reading only `meta` sent a panel action to the Host's own directory and wrote
 * a run into `~/memory-bank` instead of the project.
 */
function sessionCwd(agent) {
  const candidates = [
    agent && agent.session && agent.session.header && agent.session.header.cwd,
    agent && agent.meta && agent.meta.cwd,
  ]
  for (const cwd of candidates) {
    if (typeof cwd === 'string' && cwd.trim()) return cwd
  }
  return undefined
}

function resolveProject(project, agent) {
  const raw = (project && project.trim()) || sessionCwd(agent) || process.cwd()
  return path.resolve(raw)
}

/**
 * Run one mb-run.py command and return its settled outcome.
 * The script's exit code is the contract: 0 ok, 1 refused (stderr carries the rule),
 * 2 usage/IO. A refusal is a normal answer for the caller, not an exception.
 */
async function runScript(args) {
  const script = scriptPath()
  return await new Promise((resolve, reject) => {
    const child = spawn(process.env.PYTHON || 'python3', [script, ...args], {
      cwd: process.cwd(),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    const limit = (text, chunk) => (text + chunk).slice(-MAX_RUN_BYTES)
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout = limit(stdout, chunk) })
    child.stderr.on('data', (chunk) => { stderr = limit(stderr, chunk) })
    child.on('error', reject)
    child.on('close', (code) => resolve({ code: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() }))
  })
}

/**
 * Whether a JSON file in `.run/` is a run this plugin owns.
 *
 * The directory is a working area, not a private one: an agent may leave a review
 * verdict or a draft beside the runs. Those are silently skipped rather than reported
 * as files of an unknown format, which is what made a reviewer's verdict look like a
 * corrupted run.
 */
function isRunFile(value) {
  return Boolean(value) && typeof value === 'object'
    && typeof value.id === 'string'
    && typeof value.status === 'string'
    && typeof value.stage === 'string'
    && 'version' in value
}

/** Read every run file in a project, newest first. Unreadable files are reported, not dropped. */
async function readRuns(project) {
  const dir = path.join(project, 'memory-bank', '.run')
  if (!existsSync(dir)) return { runs: [], problems: [] }
  const problems = []
  const runs = []
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json')) continue
    // `.run/` also collects artifacts an agent writes there (a reviewer's verdict, a
    // draft). A run file is one the state machine wrote, and it always carries `version`
    // and `id`; anything else is not ours to interpret.
    const file = path.join(dir, name)
    try {
      const text = await readFile(file, 'utf8')
      if (text.length > MAX_RUN_BYTES) {
        problems.push(`${name}: larger than ${MAX_RUN_BYTES} bytes, skipped`)
        continue
      }
      const run = JSON.parse(text)
      if (!isRunFile(run)) continue
      if (run.version !== 1) {
        // A newer format is not something to guess at: the run exists, it is just not ours to read.
        problems.push(`${name}: run format ${JSON.stringify(run?.version)} — this plugin reads version 1`)
        continue
      }
      runs.push(run)
    } catch (error) {
      problems.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  runs.sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
  return { runs, problems }
}

/**
 * Fallback stage labels for consumers that read the raw payload (the panel localizes by the
 * stage key itself, so its language is independent of these).
 */
const STAGE_TITLES = {
  van: 'Refinement',
  plan: 'Plan',
  creative: 'Design decisions',
  gate1: 'Plan approval',
  build: 'Implementation',
  checks: 'Checks',
  review: 'Review',
  gate2: 'Acceptance',
  reflect: 'Retrospective',
  archive: 'Archive',
  done: 'Done',
}


/**
 * Open backlog entries, read from `memory-bank/backlog.md`.
 *
 * The entry grammar is the one `scripts/check-backlog.py` enforces — a top-level
 * `- **ID** — title` line — so the panel lists exactly the records the checker
 * considers real. Sections that hold finished work are skipped, because a closed
 * item is not a candidate for starting.
 */
const BACKLOG_ENTRY = /^- \*\*([A-Z]{1,6}-\d+(?:\s*[+/]\s*[A-Z]{1,6}-\d+)*)\*\*(.*)$/
const BACKLOG_SECTION = /^#{2,3} (.+)$/
// Matches section headings in the user's own backlog, which may be in any language.
const CLOSED_SECTION = /closed|готово|done|архив/i
const DONE_MARK = /✅|resolved-as-stale|\bDone\s*\(|\*\*Done\*\*|—\s*Done\b/i

/** First sentence of a record, bounded: enough to recognise the item in a list. */
function summarize(text) {
  const plain = text
    .replace(/\*\*/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  // Leading status emoji repeat what the held flag already says.
  const first = plain.replace(/^[—·-]\s*/, '').replace(/^[🟡🔴🟢⏸️\u{1F7E0}-\u{1F7EB}\u{FE0F}]\s*/u, '')
  const cut = first.split(/(?<=[.!?])\s/)[0] || first
  return cut.length > 180 ? `${cut.slice(0, 177).trimEnd()}…` : cut
}

/**
 * Whether this project's runs go autonomously — the adapter's § Modes row `autonomous`.
 *
 * A project that declares it wants the agent to carry a task through without stopping at the plan
 * and acceptance gates. Read from `memory-bank/workflow.md`, so the policy lives in one place per
 * project instead of being hard-coded in the panel.
 */
function readProjectSettings(project) {
  const file = path.join(project, 'memory-bank', 'workflow.md')
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { autonomous: false, locale: 'system', models: {} }
  }
  const cell = (key) => {
    // The param name is written as `key` (backticks) in the Modes table.
    const row = new RegExp(`^\\|\\s*` + '`' + key.replace('.', '\\.') + '`' + `\\s*\\|\\s*([^|]*)\\|`, 'm').exec(text)
    return row ? row[1].trim() : null
  }
  // A value written with backticks or as a bare word; an empty (or placeholder) cell means unset.
  const clean = (value) => (value ? value.replace(/^`|`$/g, '').trim() : null)
  const model = (role) => {
    const value = clean(cell(`models.${role}`) || '')
    return value && !/^\(/.test(value) ? value : null
  }
  return {
    autonomous: /да|yes|true/i.test(cell('autonomous') || ''),
    locale: clean(cell('locale') || '') || 'system',
    models: {
      analyzer: model('analyzer'),
      planner: model('planner'),
      reviewer: model('reviewer'),
    },
  }
}

function projectRunsAutonomously(project) {
  return readProjectSettings(project).autonomous
}

async function readBacklog(project, limit = 60) {
  const file = path.join(project, 'memory-bank', 'backlog.md')
  if (!existsSync(file)) return { items: [], problems: [] }
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    return { items: [], problems: [`backlog.md: ${error instanceof Error ? error.message : String(error)}`] }
  }
  const items = []
  let section = ''
  for (const line of text.split('\n')) {
    const heading = BACKLOG_SECTION.exec(line)
    if (heading) { section = heading[1].trim(); continue }
    const entry = BACKLOG_ENTRY.exec(line)
    if (!entry) continue
    if (CLOSED_SECTION.test(section)) continue
    if (DONE_MARK.test(entry[2])) continue
    const body = entry[2]
    // The backlogs in these projects mark held items with ⏸ / "нужно решение" /
    // "отложено". They stay listed — the marker explains why they are not done — but
    // they are not offered as a next step.
    const held = /⏸|нужно решение|отложен|не брать в работу|on hold/i.test(body)
    items.push({
      id: entry[1].trim(),
      title: summarize(body),
      // The card shows the whole record: a summary line is enough to scan a list but
      // not to decide what a task involves.
      // Plain text: the card and the agent prompt both read this, and neither should
      // have to parse the record's markdown.
      detail: body
        .replace(/\*\*/g, '')
        // The dash separates the id from the text; strip it after the markdown, or a
        // record written as "— **Heading.**" keeps it.
        .replace(/^\s*[—–·-]\s*/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2000),
      section,
      blocked: held,
    })
    if (items.length >= limit) break
  }
  return { items, problems: [] }
}

/** The active run (first unfinished one) plus enough context for a reader to render it. */
/**
 * The files a finished task leaves behind: its reflection and its archive.
 *
 * The run name is not the artefact name — a run started from a backlog title ends up as
 * `td-001-memory-bank-dsh` while its reflection is `reflection-td-001.md` — so the search
 * tries the backlog id first and then the longest prefix of the run name that exists.
 * Returns paths relative to the project, or null: the panel shows what is really there.
 */
function artifactsOf(project, run) {
  const dirs = { reflection: 'memory-bank/reflection', archive: 'memory-bank/archive' }
  const ids = [run.id]
  const first = /^([a-z]{1,6}-\d+)/i.exec(run.id)
  if (first) ids.push(first[1].toLowerCase())
  const found = {}
  for (const [kind, dir] of Object.entries(dirs)) {
    found[kind] = null
    for (const id of ids) {
      for (const ext of ['.md']) {
        const rel = `${dir}/${kind}-${id}${ext}`
        if (existsSync(path.join(project, rel))) { found[kind] = rel; break }
      }
      if (found[kind]) break
    }
  }
  return found.reflection || found.archive ? found : null
}

async function describe(project, { activeOnly = false } = {}) {
  const { runs, problems } = await readRuns(project)
  const active = runs.find((run) => run.status !== 'finished' && run.status !== 'cancelled') ?? null
  const run = active ?? (activeOnly ? null : runs[0] ?? null)
  const backlog = await readBacklog(project)
  // Which items already have a run file: a finished run cannot be started again (the script
  // refuses), and an active one is already being worked on. The panel says so on the row.
  const bySlug = new Map(runs.map((entry) => [entry.id, entry]))
  const withRunState = backlog.items.map((item) => {
    const slug = item.id.toLowerCase()
    const held = bySlug.get(slug)
    if (!held) return item
    const active = held.status !== 'finished' && held.status !== 'cancelled'
    return { ...item, runState: active ? 'active' : 'done' }
  })
  if (!run) {
    return { project, found: false, activeId: null, run: null, problems, backlog: withRunState }
  }
  const route = MODE_ROUTES[run.mode] ?? []
  const openGate = run.gate && !run.gate.decision ? run.gate : null
  return {
    project,
    found: true,
    activeId: active?.id ?? null,
    problems,
    backlog: withRunState,
    run: {
      id: run.id,
      title: run.title ?? run.id,
      mode: run.mode,
      level: run.level,
      status: run.status,
      stage: run.stage,
      stageTitle: STAGE_TITLES[run.stage] ?? run.stage,
      route: route.map((stage) => ({ stage, title: STAGE_TITLES[stage] ?? stage })),
      position: route.indexOf(run.stage),
      updatedAt: run.updatedAt,
      // When the current stage was opened: a panel that cannot show the run moving looks
      // identical to a panel whose run is stuck.
      stageSince: (() => {
        const open = [...(run.attempts ?? [])].reverse().find(
          (a) => a.stage === run.stage && a.status === 'started',
        )
        return open ? open.at : null
      })(),
      openGate: openGate
        ? { kind: openGate.kind, question: openGate.question ?? null, openedAt: openGate.openedAt }
        : null,
      // What the gantt needs: an interval per attempt, and the decision times that say
      // when a run was waiting for a person rather than working.
      timeline: {
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
        spans: (run.attempts ?? []).map((a) => ({
          stage: a.stage,
          status: a.status,
          at: a.at,
          // Measured by the runner when the attempt closed; null while it is open.
          ms: typeof a.ms === 'number' ? a.ms : null,
          agent: a.agent ?? null,
          note: a.note ?? null,
        })),
        decisions: (run.gate?.decision
          ? [{ at: run.gate.decision.at, by: run.gate.decision.by, choice: run.gate.decision.choice }]
          : []),
        gateOpenedAt: run.gate?.openedAt ?? null,
      },
      checks: run.checks
        ? {
          passed: Boolean(run.checks.passed),
          command: run.checks.command ?? '',
          at: run.checks.at ?? null,
          // 'reported' means nobody watched the runner run it; the panel says so rather
          // than presenting a stated result as a measured one.
          source: run.checks.source ?? null,
        }
        : null,
      review: run.review
        ? {
          round: run.review.round ?? 1,
          verdict: run.review.verdict ?? null,
          blocking: run.review.blocking ?? 0,
          notes: run.review.notes ?? 0,
          by: run.review.by ?? null,
        }
        : null,
      // What the finished task left behind: its reflection and its archive, when they exist.
      artifacts: artifactsOf(project, run),
      lessons: Array.isArray(run.lessons) ? run.lessons.slice(-10) : [],
      attempts: Array.isArray(run.attempts)
        ? run.attempts.slice(-40).map((a) => ({
          stage: a.stage, status: a.status, at: a.at, note: a.note ?? null,
        }))
        : [],
      grants: run.grants ?? 0,
    },
  }
}

/** Every run of a project, newest first: what a reader needs to tell "finished" from "never started". */
async function describeAll(project) {
  const { runs, problems } = await readRuns(project)
  return {
    project,
    found: runs.length > 0,
    activeId: runs.find((run) => run.status !== 'finished' && run.status !== 'cancelled')?.id ?? null,
    problems,
    runs: runs.map((run) => ({
      id: run.id,
      title: run.title ?? run.id,
      mode: run.mode,
      level: run.level,
      status: run.status,
      stage: run.stage,
      stageTitle: STAGE_TITLES[run.stage] ?? run.stage,
      updatedAt: run.updatedAt,
      createdAt: run.createdAt,
    })),
  }
}

/** Only `tools` is required: without it the plugin has nothing to offer. */
export const inject = ['tools']

/** Tool-output renderer shared by both tools: bounded text, no structure the model must parse. */
function renderJson(_args, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return [{ type: 'text', text: text.length > 12000 ? `${text.slice(0, 12000)}\n… truncated` : text }]
}

/**
 * The JSON-shaped result both tools return. `additionalProperties: true` keeps the
 * schema honest: the run object mirrors schemas/run.schema.json, and duplicating that
 * shape here would be a second source of truth that drifts.
 */
const OUTPUT = {
  schema: { type: 'object', additionalProperties: true },
  render: renderJson,
}

export function apply(ctx, config = {}) {
  const defaultProject = config.project || undefined
  const projectFrom = (args, agent) => resolveProject(args?.project || defaultProject, agent)

  // The browser panel cannot call a Host method directly; it reads the same describe()
  // over an HTTP route the web server owns. Read-only, and it answers only what a run
  // file already says — no path outside the project, no writes.
  // `webServer` is optional — a non-web Host has none — so it is awaited rather than
  // declared in `inject`, which would keep the whole plugin pending without it.
  ctx.inject(['webServer'], (scoped) => {
    // A scoped context refuses property access to services it was not given by
    // `inject`, so optional services are resolved with `get()` — the pattern the
    // shipped git-branch-pill plugin uses for its connection.
    const server = scoped.get ? scoped.get('webServer') : scoped.webServer
    if (!server || typeof server.register !== 'function') return
    ctx.effect(() => server.register({
      // A WebRoute declares its matching kind and no method: a resource answers
      // GET and HEAD by construction, and any other method is refused with 405.
      kind: 'exact',
      path: '/mb-run/status',
      resource: async (request) => {
        const url = new URL(request.url, 'http://localhost')
        const project = url.searchParams.get('project') || process.cwd()
        const activeOnly = url.searchParams.get('active') === '1'
        const versionOnly = url.searchParams.get('version') === '1'
        try {
          const resolved = resolveProject(project)
          if (versionOnly) {
            // A fingerprint a panel can poll cheaply: it changes exactly when a run file does.
            const { runs } = await readRuns(resolved)
            const shown = runs.find((entry) => entry.status !== 'finished' && entry.status !== 'cancelled') ?? runs[0]
            const version = shown ? `${shown.id}:${shown.updatedAt}:${shown.status}:${shown.stage}` : 'none'
            return new Response(JSON.stringify({ version }), {
              status: 200,
              headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
            })
          }
          const body = JSON.stringify(await describe(resolved, { activeOnly }))
          return new Response(body, {
            status: 200,
            headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return new Response(JSON.stringify({ error: message }), {
            status: 500,
            headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
          })
        }
      },
    }), 'mb-run: status route')

    // One button, one honest job: take a screenshot of this machine through the desktop
    // portal and keep it in the project, so a person can look at the panel and so can the
    // agent. It never clicks anything — driving the desktop stays a separate permission.
    ctx.effect(() => server.register({
      kind: 'exact',
      path: '/mb-run/screen',
      resource: async (request) => {
        const url = new URL(request.url, 'http://localhost')
        const project = resolveProject(url.searchParams.get('project'))
        const where = path.join(project, '.audit', 'screen')
        try {
          const out = await new Promise((resolve, reject) => {
            const child = spawn('python3', [path.join(process.env.HOME ?? '', '.dsh', 'bin', 'mb-screen.py'), where],
              { stdio: ['ignore', 'pipe', 'pipe'] })
            let stdout = ''
            child.stdout.setEncoding('utf8')
            child.stdout.on('data', (c) => { stdout += c })
            child.on('error', reject)
            child.on('close', () => resolve(stdout.trim()))
          })
          const parsed = JSON.parse(out || '{}')
          return new Response(JSON.stringify(parsed), {
            status: parsed.ok ? 200 : 500,
            headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return new Response(JSON.stringify({ ok: false, error: message }),
            { status: 500, headers: { 'content-type': 'application/json; charset=utf-8' } })
        }
      },
    }), 'mb-run: screen route')

    // The panel asks the agent to explain an item before anyone starts work on it:
    // a backlog line is often written for the person who filed it, not for whoever
    // picks it up next.
    ctx.effect(() => server.register({
      kind: 'exact',
      path: '/mb-run/explain',
      resource: async (request) => {
        const url = new URL(request.url, 'http://localhost')
        const project = resolveProject(url.searchParams.get('project'))
        const id = (url.searchParams.get('id') || '').trim()
        const json = (payload, status = 200) => new Response(JSON.stringify(payload), {
          status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
        if (!id) return json({ error: 'id is required' }, 400)
        const backlog = await readBacklog(project, 500)
        const item = backlog.items.find((entry) => entry.id === id)
        if (!item) return json({ error: `no backlog item ${id}` }, 404)

        const prompt = [
          'You help a person decide whether to take a task on. Below is a record from the project backlog.md;',
          'read the real code it refers to and explain briefly and to the point.',
          '',
          `Project: ${project}`,
          `ID: ${item.id}`,
          `Section: ${item.section}`,
          `Record: ${item.detail}`,
          '',
          'Answer in JSON: {"goal": "what to do, one phrase", "why": "why it matters",',
          '"steps": ["step", "..."], "files": ["path", "..."], "risk": "what may go wrong"',
          'or "none"", "size": "small|medium|large", "blocked": "what blocks a start, if anything"}',
          'Write in English. Do not invent files: only those you actually found.',
        ].join('\n')
        return json({ id: item.id, prompt, item })
      },
    }), 'mb-run: explain route')
  })

  ctx.tools.register({
    name: 'mb_status',
    description:
      'Where the Memory Bank run of a project stands: mode, stage, open gate, last checks, last review verdict. '
      + 'Read-only. Use it instead of deriving the route from memory-bank files; the run file is the single answer.',
    parameters: {
      project: {
        type: 'string',
        description: 'Project directory holding memory-bank/. Defaults to the session working directory.',
      },
    },
    output: OUTPUT,
    async execute(args, exec) {
      return await describe(projectFrom(args, exec?.agent))
    },
  })

  ctx.tools.register({
    name: 'mb_run',
    description:
      'Advance a Memory Bank run: list every run of the project, start, enter a stage, complete a stage, '
      + 'open a gate, answer a gate, record a review verdict or a lesson, finish. '
      + 'Every call goes through scripts/mb-run.py, so the same rules apply as on the command line and a refusal returns its reason. '
      + 'Do not edit memory-bank/.run/*.json directly.',
    parameters: {
      action: {
        type: 'string',
        required: true,
        description: 'start | enter | done | gate | answer | finish | list | version',
      },
      project: {
        type: 'string',
        description: 'Project directory holding memory-bank/. Defaults to the session working directory.',
      },
      stage: { type: 'string', description: 'For enter/done: van plan creative gate1 build checks review gate2 reflect archive.' },
      mode: { type: 'string', description: 'For start: quick | bug | task | epic | refactor | review.' },
      level: { type: 'integer', description: 'For start: complexity 1-4.' },
      title: { type: 'string', description: 'For start: short task title.' },
      reopen: {
        type: 'boolean',
        description: 'For start: run the item again even though its run file exists; the previous '
          + 'record is kept beside the new one as <id>.<n>.json.',
      },
      kind: { type: 'string', description: 'For gate: gate1 | gate2 | question | limit.' },
      question: { type: 'string', description: 'For gate: the decision the user must make.' },
      choice: { type: 'string', description: 'For answer: approve | reject | continue | stop, or the answer text.' },
      note: { type: 'string', description: 'For answer/done: a short reason.' },
      by: { type: 'string', description: 'For answer: user | agent | autopilot. Use agent only when the user asked for no prompts.' },
      failed: { type: 'boolean', description: 'For done: the stage did not succeed.' },
      verdict: { type: 'string', description: 'For review: path of a JSON file matching schemas/review.schema.json.' },
      text: { type: 'string', description: 'For lesson: the lesson text.' },
    },
    output: OUTPUT,
    async execute(args, exec) {
      const project = projectFrom(args, exec?.agent)
      const action = String(args.action || '')
      const argv = []
      switch (action) {
        case 'list':
          return await describeAll(project)
        case 'version': {
          // The panel cannot watch files; it asks for a cheap fingerprint instead and only
          // reloads when it moves. Without this the card could show a finished run for a long
          // time after the run ended, and the list offered work that was already done.
          const { runs } = await readRuns(project)
          const shown = runs.find((entry) => entry.status !== 'finished' && entry.status !== 'cancelled') ?? runs[0]
          return { version: shown ? `${shown.id}:${shown.updatedAt}:${shown.status}:${shown.stage}` : 'none' }
        }
        case 'start':
          argv.push('start', project)
          if (args.title) argv.push('--title', String(args.title))
          if (args.mode) argv.push('--mode', String(args.mode))
          if (args.level) argv.push('--level', String(args.level))
          if (args.reopen) argv.push('--reopen')
          break
        case 'enter':
          if (!args.stage) throw new Error('enter needs --stage')
          argv.push('enter', project, '--stage', String(args.stage))
          break
        case 'done':
          argv.push('done', project)
          if (args.stage) argv.push('--stage', String(args.stage))
          if (args.note) argv.push('--note', String(args.note))
          if (args.failed) argv.push('--failed')
          break
        case 'gate':
          if (!args.kind) throw new Error('gate needs --kind')
          argv.push('gate', project, '--kind', String(args.kind))
          if (args.question) argv.push('--question', String(args.question))
          break
        case 'answer':
          if (!args.choice) throw new Error('answer needs --choice')
          argv.push('answer', project, '--choice', String(args.choice))
          if (args.by) argv.push('--by', String(args.by))
          if (args.note) argv.push('--note', String(args.note))
          break
        case 'review':
          if (!args.verdict) throw new Error('review needs the path of the verdict file')
          argv.push('review', project, '--file', String(args.verdict))
          if (args.by) argv.push('--by', String(args.by))
          break
        case 'lesson':
          if (!args.text) throw new Error('lesson needs --text')
          argv.push('lesson', project, '--text', String(args.text))
          break
        case 'finish':
          argv.push('finish', project)
          if (String(args.choice ?? '') === 'cancelled') argv.push('--cancelled')
          break
        default:
          throw new Error(
            `unknown action ${JSON.stringify(action)}; expected list, start, enter, done, gate, answer, review, lesson or finish`,
          )
      }
      const result = await runScript(argv)
      return { ok: result.code === 0, ...result, run: (await describe(project)).run }
    },
  })

  // The GUI's gate buttons go through a user-only command: a command is the runtime's
  // human-action channel, so the approval stays a human decision and is recorded as one.
  ctx.inject(['commands'], (scoped) => {
    const registry = scoped.get ? scoped.get('commands') : scoped.commands
    // `sessionTitle` stays out of `inject`: everything listed there is *required*, and a
    // Host without the title service must still start work. `get()` is the documented
    // way to read a service without requiring it.
    const titles = scoped.get ? scoped.get('sessionTitle') : scoped.sessionTitle
    if (!registry || typeof registry.register !== 'function') return
    ctx.effect(() => registry.register({
      name: 'mb-gate',
      description: 'Approve or reject the open Memory Bank gate of this project',
      input: { hint: 'approve | reject | continue | stop [note]' },
      handler: async ({ agent, rawInput }) => {
        // A command runs in the Session's context. Resolving from `process.cwd()` found
        // the Host's home directory instead of the conversation's project, so every
        // gate decision in a project failed with "no active run in /home/anton".
        const fromAgent = (extra) => projectFrom(extra, agent)
        const raw = String(rawInput ?? '').trim()
        // `start <title>` opens a run from the panel, so an empty tab still has an
        // action. The mode and level are the honest defaults for an unspecified
        // task: a contained feature that gets a plan and an acceptance gate.
        if (raw.split(/\s+/)[0] === 'start') {
          const rest = raw.slice('start'.length).trim()
          const project = fromAgent({})
          // One run per project. Say which one holds it, in words that name the action,
          // instead of echoing the script's refusal to a person reading the panel.
          const busy = (await readRuns(project)).runs.find(
            (entry) => entry.status !== 'finished' && entry.status !== 'cancelled',
          )
          if (busy) {
            return {
              kind: 'error',
              busyWith: busy.id,
              text: `A run is already in progress: “${busy.title ?? busy.id}” (stage ${busy.stage}). `
                + 'Close it in the panel or finish it with mb-run.py finish — then start a new one.',
            }
          }
          // `start <ID> --mode bug --level 2`: the mode and the level belong to the
          // decision VAN made, and the panel used to overwrite that decision with a
          // fixed task/2. The words are stripped before the title is computed, so a
          // long title is not silently truncated by its own flags.
          let mode = 'task'
          let level = 2
          // A finished run keeps its file as the record of what happened, so the script refuses
          // to start over it. `--reopen` is how the panel says "run this item again": the old
          // record is kept beside the new one, so nothing is lost and nothing has to be renamed.
          const reopen = /(?:^|\s)--reopen(?=\s|$)/.test(rest)
          const modeFlag = /(?:^|\s)--mode[=\s]+(\w+)(?=\s|$)/.exec(rest)
          if (modeFlag) mode = modeFlag[1]
          // Every occurrence, not the first: `--level 4 --level -1` used to take 4 and leave
          // the second flag in the title, which then became the run's id.
          const levelFlags = [...rest.matchAll(/(?:^|\s)--level[=\s]+(-?\d+)(?=\s|$)/g)].map((m) => m[1])
          for (const raw of levelFlags) {
            level = Number(raw)
            if (![1, 2, 3, 4].includes(level)) {
              return { kind: 'error', text: `the level is 1, 2, 3 or 4, not ${raw}` }
            }
          }
          if (new Set(levelFlags).size > 1) {
            return { kind: 'error', text: `the level is given twice with different values: ${levelFlags.join(', ')}` }
          }
          const bare = rest
            .replace(/(?:^|\s)--mode[=\s]+\w+(?=\s|$)/, ' ')
            .replace(/(?:^|\s)--level[=\s]+-?\d+(?=\s|$)/g, ' ')
            .replace(/(?:^|\s)--reopen(?=\s|$)/, ' ')
            .replace(/\s+/g, ' ')
            .trim()
          // A bare id is enough: the record holds the name, so nobody has to retype it.
          // A paired id (`TD-3 / TD-4`) is one backlog entry too: the record is looked up by
          // its first id, so the hold check below runs for it as well. Before, the id was
          // rejected as "not an id", the record was never found, and the held item started.
          const idMatch = /^([A-Z]{1,6}-\d+)(?:\s*[+/]\s*[A-Z]{1,6}-\d+)*$/i.exec(bare)
          const idOnly = Boolean(idMatch)
          let title = bare
          // Starting by a backlog id names the run after that id alone: the title is for a
          // person, the id is what the run is. A free-text title is slugified instead.
          let argvId = null
          if (idOnly) {
            const wanted = bare.toLowerCase().replace(/\s+/g, '')
            const found = (await readBacklog(project, 500)).items.find(
              (entry) => entry.id.toLowerCase().replace(/\s+/g, '') === wanted,
            )
            title = found ? `${found.id} — ${found.title}` : bare
            if (found) argvId = found.id
            // The backlog is the project's own record that this work is held. Starting
            // it anyway would contradict the file the panel is showing.
            if (found && found.blocked) {
              return {
                kind: 'error',
                text: `${found.id} is marked as held in the backlog — ${found.title} `
                  + 'Remove the marker in backlog.md if the task is needed after all.',
              }
            }
          }
          // `--title` is required by the script: a run with no name cannot be told apart in
          // the panel's list, and its absence used to be accepted in silence. An empty
          // `/start` therefore asks for a name instead of starting an unnamed run.
          if (!title) return { kind: 'error', text: 'Name the task: /start <title or backlog ID>' }
          // This project runs autonomously (workflow.md § Modes): a run started from the panel must
          // not stop at a gate the person has already said the agent should decide itself.
          const argv = ['start', project, '--mode', mode, '--level', String(level), '--title', title]
          if (argvId) argv.push('--id', argvId.toLowerCase())
          if (projectRunsAutonomously(project)) argv.push('--autonomous')
          if (reopen) argv.push('--reopen')
          // The request as typed, next to the title that gets shortened for a list.
          argv.push('--request', rest.trim() || title)
          // The script takes the project before or after the subcommand, but this is the
          // form the README and the procedures write — and it was the form that parsed
          // nothing and exited 0, so a refused start now surfaces here instead of as an
          // empty panel after a "successful" click.
          const result = await runScript(argv)
          if (result.code !== 0) return { kind: 'error', text: result.stderr }
          // Name the chat only once the run exists: a refused start must not leave the
          // conversation wearing a task that was never begun.
          renameChat(titles, agent, title)
          const settings = readProjectSettings(project)
          const modelHint = (() => {
            const lines = []
            if (settings.models.analyzer) lines.push(`- task analysis (van): ${settings.models.analyzer}`)
            if (settings.models.planner) lines.push(`- plan (plan): ${settings.models.planner}`)
            if (settings.models.reviewer) lines.push(`- review (review, delegate to a subagent): ${settings.models.reviewer}`)
            return lines.length
              ? 'Project-preferred models (empty = the harness model):\n' + lines.join('\n') + '\n\n'
              : ''
          })()
          const localeHint = settings.locale && settings.locale !== 'system'
            ? `Reason and answer in the language “${settings.locale}”.\n\n`
            : ''
          const boot = wake(
            agent,
            `Task ${title} was taken into work from the Memory Bank panel (run file created, stage van).\n\n`
            + (rest.trim() && rest.trim() !== title ? `As asked verbatim: “${rest.trim()}”\n\n` : '')
            + modelHint
            + localeHint
            + 'Continue by the stage procedure: read memory-bank/workflow.md and lessons.md, look at the real code '
            + 'and run VAN (mb-van), then move to the next stage along the route. '
            + 'Track run state through scripts/mb-run.py, and stop at the first gate that needs a person.',
          )
          return { kind: 'success', hint: boot.hint === true, text: result.stdout + boot.text }
        }
        // `explain <ID>`: ask the agent to read the record and its code and say what the
        // task actually involves, before anyone starts it.
        if (raw.split(/\s+/)[0] === 'explain') {
          const id = raw.slice('explain'.length).trim()
          if (!id) return { kind: 'error', text: 'usage: /mb-gate explain <ID>' }
          const project = fromAgent({})
          const backlog = await readBacklog(project, 500)
          const item = backlog.items.find((entry) => entry.id === id)
          if (!item) return { kind: 'error', text: `no backlog item ${id}` }
          const text = [
            `Analyse backlog task ${item.id} (${item.section}) — “What is this task?” was pressed in the Memory Bank panel.`,
            '',
            `Record: ${item.detail}`,
            '',
            'Read the real code it refers to and answer briefly in the chat:',
            '1) what to do; 2) why; 3) which files are affected; 4) what may go wrong;',
            '5) roughly how big (small/medium/large). If nothing can be started, say what blocks it.',
            'When you take it on, start a run with mb-go on this ID.',
          ].join('\n')
          const boot = wake(agent, text)
          return boot.woken
            ? { kind: 'success', text: `Asked the agent about ${item.id} — the answer is in the chat.` }
            : { kind: 'error', text: 'the agent is unavailable — open the task with mb-go' }
        }
        // `resume`: the agent's turn can end or fail while the run file stays "running",
        // and the panel then says "running" about work nobody is doing. This re-queues the
        // turn for the stage the run is on, without touching the file.
        if (raw.split(/\s+/)[0] === 'resume') {
          const project = fromAgent({})
          const state = await runScript(['status', project, '--json'])
          let current = null
          try { current = JSON.parse(state.stdout).active } catch { current = null }
          if (!current) return { kind: 'error', text: 'There is no active run in this project.' }
          const gate = current.gate && !current.gate.decision ? current.gate : null
          const where = gate
            ? `gate “${gate.kind}” is open${gate.question ? `: ${gate.question}` : ''}`
            : `stage ${current.stage}`
          const boot = wake(
            agent,
            `Continuing run ${current.id ?? current.title} — ${where}.\n\n`
            + 'Run the current stage procedure (memory-bank/workflow.md sets the commands and policies; '
            + 'lessons.md holds the project’s learnt rules), track state through scripts/mb-run.py '
            + 'and stop when a person is needed.',
          )
          return boot.woken
            ? { kind: 'success', text: `Woke the agent: ${where}.` }
            : { kind: 'error', text: 'The agent is unavailable — continue in the chat with mb-go.' }
        }
        // `done [stage]`: the panel cannot close a stage on its own. An agent that runs
        // the procedure usually does it, but a person watching the tab needs the same
        // move when the agent has stopped between turns.
        if (raw.split(/\s+/)[0] === 'done') {
          const stage = raw.slice('done'.length).trim()
          const argv = ['done', fromAgent({})]
          if (stage) argv.push('--stage', stage)
          const result = await runScript(argv)
          return {
            kind: result.code === 0 ? 'success' : 'error',
            text: result.code === 0 ? result.stdout : result.stderr,
          }
        }
        if (raw.split(/\s+/)[0] === 'finish') {
          // A finished run keeps its file; hiding it only tells the panel to move on to
          // the backlog, so the status route falls back to a run whose status is closed.
          const result = await runScript(['finish', fromAgent({}), '--cancelled'])
          return { kind: result.code === 0 ? 'success' : 'error', text: result.code === 0 ? result.stdout : result.stderr }
        }
        const [choice, ...rest] = raw.split(/\s+/)
        if (!['approve', 'reject', 'continue', 'stop'].includes(choice)) {
          return {
            kind: 'error',
            text: 'usage: /mb-gate approve|reject|continue|stop [note] · start <ID> · explain <ID> · resume · done [stage] · finish',
          }
        }
        // A command runs in the Session's context, whose working directory is the project;
        // with no explicit config the script resolves its project from cwd. The command
        // never writes a path of its own, so the panel and this handler cannot disagree.
        const project = fromAgent({})
        const argv = ['answer', project, '--choice', choice, '--by', 'user']
        const note = rest.join(' ').trim()
        if (note) argv.push('--note', note)
        const result = await runScript(argv)
        if (result.code !== 0) return { kind: 'error', text: result.stderr }

        // The decision is the user's, but nothing continues without the agent: a gate
        // that closed silently looked like a broken panel. Queue the next turn with the
        // decision in it, so the run actually moves.
        const next = await runScript(['status', project, '--json'])
        let prompt = `Decided in the Memory Bank panel: “/mb-gate ${choice}”.`
        try {
          const state = JSON.parse(next.stdout)
          const run = state && state.active
          if (run) {
            prompt += ` Run “${run.title ?? run.id}” is now at stage ${run.stage} (${run.status}).`
          }
        } catch { /* the decision stands even if the status is unreadable */ }
        prompt += ' Continue with the current stage procedure; if it is a human one, ask the person.'
        const boot = wake(agent, prompt)
        return { kind: 'success', text: `${result.stdout}${boot.text}` }
      },
    }), 'mb-run: gate command')
  })
}
