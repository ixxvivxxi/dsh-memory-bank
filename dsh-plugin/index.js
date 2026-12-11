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
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Schema from '@deepseek-ai/schemastery'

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

/** The languages the panel ships. `system` follows DSH; the other two name a dictionary. */
const LOCALES = ['system', 'ru', 'en']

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
const ROUTES = readRoutes()
const MODE_ROUTES = ROUTES.modes
const GATE_KINDS = new Set(ROUTES.gates)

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
 * project — but the file is allowed to stay silent: the default lives here, once, rather than in
 * every project's file. A project opts back into the gates with `autonomous: no`.
 */
const DEFAULT_AUTONOMOUS = true

function readProjectSettings(project) {
  const file = path.join(project, 'memory-bank', 'workflow.md')
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return { autonomous: DEFAULT_AUTONOMOUS, locale: 'system', models: {} }
  }
  const cell = (key) => {
    // Two documented spellings: the first column of a table row (`| `key` | value | … |`) and a
    // `key: value` line. Only the first-column form was read before, so a project that set the
    // value in the Parameters table — or in prose, the way the procedures write it — was
    // silently taken as "unset". An unset `autonomous` means the panel starts gated runs, so
    // the miss showed up as GATE1 appearing for a project that had asked for no gates.
    const name = key.replace('.', '\\.')
    const row = new RegExp(`^\\|\\s*` + '`' + name + '`' + `\\s*\\|\\s*([^|]*)\\|`, 'm').exec(text)
    const line = row ? null : new RegExp(`^\\s*` + name + `\\s*:\\s*(\\S[^\\n]*)`, 'mi').exec(text)
    return row ? row[1].trim() : line ? line[1].trim() : null
  }
  // A value written with backticks or as a bare word; an empty (or placeholder) cell means unset.
  const clean = (value) => (value ? value.replace(/^`|`$/g, '').trim() : null)
  const model = (role) => {
    const value = clean(cell(`models.${role}`) || '')
    // A placeholder — `*(empty)*`, `(empty)`, a bare dash — is not a model name: it means
    // "use the harness model", which is what null says to the panel and to the agent.
    if (!value) return null
    if (/\(.*\)|^\*|^—$|^-$/i.test(value)) return null
    return value
  }
  return {
    // Silence means the plugin default, not "no": a project has to say `no` to get the gates.
    autonomous: cell('autonomous') === null ? DEFAULT_AUTONOMOUS : /да|yes|true/i.test(cell('autonomous')),
    locale: clean(cell('locale') || '') || 'system',
    models: {
      analyzer: model('analyzer'),
      planner: model('planner'),
      reviewer: model('reviewer'),
    },
  }
}

/**
 * Which language the panel speaks, and who decided it.
 *
 * Plugin config outranks the project, and the project outranks the harness: the same order the
 * gates use. Reporting the origin is what lets the settings page say "from the project" instead
 * of implying the harness chose it.
 */
function describeLanguage(project, configured) {
  const text = String(configured ?? '').trim().toLowerCase()
  if (LOCALES.includes(text)) return { value: text, from: 'plugin' }
  const fromProject = readProjectSettings(project).locale
  if (fromProject && fromProject !== 'system') return { value: fromProject, from: 'project' }
  return { value: 'system', from: 'harness' }
}

/**
 * Sets the language in the project's own `workflow.md`.
 *
 * That file is already the plugin's source for the value, so writing it keeps one owner for the
 * fact instead of adding a second store that could drift. Only the `locale` row is replaced; a
 * file without one gets the row added to its Parameters table, and everything else is left
 * byte-for-byte as it was — an edit that rewrites the whole file would be a data loss waiting
 * to happen.
 */
function writeProjectLocale(project, locale) {
  const file = path.join(project, 'memory-bank', 'workflow.md')
  if (!existsSync(file)) throw new Error('This project has no memory-bank/workflow.md to write the language into.')
  const text = readFileSync(file, 'utf8')
  // Line by line, and only inside the Parameters table. A regex over the whole file matched a
  // `locale` row in any other section and edited the user's prose outside the table it owns; the
  // table is found the same way for the in-place edit and the append so the two can never disagree.
  // The line ending is detected, not assumed: splitting on `\n` alone leaves a trailing `\r` on
  // every line, and a plain splice inserted a bare-`\n` line into a CRLF file.
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(eol)
  const headerAt = lines.findIndex((line) => /^\|\s*Parameter\s*\|/.test(line))
  if (headerAt === -1) throw new Error('No Parameters table in workflow.md to add the language to.')
  let lastRow = headerAt
  while (lastRow + 1 < lines.length && lines[lastRow + 1].startsWith('|')) lastRow += 1

  const cell = `| \`locale\` | \`${locale}\` |`
  let edited = false
  for (let i = headerAt; i <= lastRow; i += 1) {
    if (!/^\|\s*`locale`\s*\|/.test(lines[i])) continue
    // Value replaced, the rest of the row kept byte for byte: the description a project wrote is
    // its own, and the row stays in the backtick form the table uses.
    lines[i] = lines[i].replace(/^(\|\s*`locale`\s*\|)\s*`?[^|`]*`?\s*(\|)/, `$1 \`${locale}\` $2`)
    edited = true
    break
  }
  if (!edited) {
    // The row carries as many cells as the table has: a `| a | b |` header is two columns, a
    // `| a | b | c |` header is three. `cell` already ends with the third `|`, so the two-column
    // row is the cell itself and the three-column one adds the description.
    // `| a | b |` has three bars and two columns; a row gets a description cell only when the
    // table has room for a third column.
    const columns = (lines[headerAt].match(/\|/g) || []).length - 1
    lines.splice(lastRow + 1, 0, columns >= 3 ? `${cell} The panel language: \`system\`, \`ru\` or \`en\`. |` : cell)
  }
  writeFileSync(file, lines.join(eol))
}

/**
 * The plugin's own switch, read before the project file.
 *
 * `undefined` — not set on this install — leaves the decision to the project and the default,
 * which is what a fresh clone gets. `false` is the only way to force the gates back on for a
 * project that asked for no gates; `true` forces them off for one that did.
 */
function projectRunsAutonomously(project, configured) {
  if (configured === true || configured === false) return configured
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

/** A run nobody closed: the file still says it is in progress. */
function isOpen(run) {
  return run.status !== 'finished' && run.status !== 'cancelled'
}

/**
 * The one run a reader is shown: the one that moved last.
 *
 * This is the single rule behind the card, the picker's row states and the fingerprint the
 * panel polls. Three places used to pick on their own — `readRuns[0]`, a hand-written "first
 * open run", and the same again for the fingerprint — and they could name different runs,
 * which the panel cannot tell apart from a frozen screen.
 *
 * Recency is compared as a date, not as a string: `readRuns` sorts the ISO text, so a file
 * with one malformed `updatedAt` parked itself at the top for ever — and a run whose agent
 * died keeps its old date precisely because nothing writes it again.
 */
function shownRun(runs) {
  const at = (run) => {
    const stamp = Date.parse(run.updatedAt ?? run.createdAt ?? '')
    return Number.isFinite(stamp) ? stamp : Number.NEGATIVE_INFINITY
  }
  return [...runs].sort((a, b) => at(b) - at(a))[0] ?? null
}

async function describe(project, { activeOnly = false } = {}) {
  const { runs, problems } = await readRuns(project)
  const active = runs.find(isOpen) ?? null
  const run = activeOnly && !active ? null : shownRun(runs)
  const backlog = await readBacklog(project)
  // Which items already have a run file: a finished run cannot be started again (the script
  // refuses), and an active one is already being worked on. The panel says so on the row.
  const bySlug = new Map(runs.map((entry) => [entry.id, entry]))
  const withRunState = backlog.items.map((item) => {
    const slug = item.id.toLowerCase()
    const held = bySlug.get(slug)
    if (!held) return item
    return { ...item, runState: isOpen(held) ? 'active' : 'done' }
  })
  if (!run) {
    return { project, found: false, activeId: active?.id ?? null, run: null, problems, backlog: withRunState }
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
      // The stage after this one, named, so the panel can offer "continue" instead of
      // leaving the person to work out from the route which stage comes next.
      next: run.next ?? null,
      nextTitle: run.next ? (STAGE_TITLES[run.next] ?? run.next) : null,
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
          // than presenting a stated result as a measured one. 'manual' is the caller's
          // declaration that this check cannot be wrapped — still a claim, but a named one.
          source: run.checks.source ?? null,
          manual: Boolean(run.checks.manual),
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
    activeId: runs.find(isOpen)?.id ?? null,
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

/**
 * Plugin configuration, as DSH shows it on the plugin's settings page.
 *
 * A document only exists when `Config` declares at least one field. Every field here is a
 * real choice the person makes, not a copy of the project's `workflow.md` — the locale and
 * the role models are read from that file and only displayed, never stored twice.
 */
export const Config = Schema.object({
  project: Schema.string()
    .description(
      'The project this plugin shows. The settings section gets no session and no working '
      + 'directory — DSH passes it only `close` — so the project has to be named here. Empty: '
      + 'the plugin falls back to the session of whoever asks, which works for the panel but '
      + 'not for the settings page.',
    )
    .default(''),
  autonomous: Schema.boolean()
    .description(
      'Runs started from the panel do not stop at the plan and acceptance gates. '
      + 'Unset, the project file and the plugin default decide (no gates); '
      + 'false brings the gates back, true removes them. '
      + 'Questions are not suppressed: they are gathered before implementation starts.',
    )
    .default(undefined),
  locale: Schema.string()
    .description(
      'The panel language: "ru", "en", or empty to follow the project\'s memory-bank/workflow.md '
      + 'and then DSH. Set here it wins over the project file; the settings page writes the project '
      + 'file instead, so a choice made there survives a restart.',
    )
    .default(''),
  suggestModeLevel: Schema.boolean()
    .description(
      'Suggest the mode and complexity level for a new task using the model. '
      + 'Off by default: while it is off the model is never called. '
      + 'The suggestion is only offered, never applied on its own.',
    )
    .default(false),
  provider: Schema.string()
    .description('Provider route for the suggestion. Empty: the route of the conversation\'s own model.')
    .default(''),
  model: Schema.string()
    .description('Model id for the suggestion. Empty: the model of the conversation.')
    .default(''),
  targetModel: Schema.string()
    .description(
      'A model id of that route, or empty. Non-empty only makes the suggestion show its answer '
      + 'to the person: the panel cannot start a run on a model of its own, so the host refuses '
      + 'every start that names one.',
    )
    .default(''),
  timeoutMs: Schema.number()
    .description('How long the suggestion may take. A timeout is reported, never retried silently.')
    .default(15000),
})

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

/** Read a config value that may arrive as a `.volatile()` box instead of a plain value. */
function configValue(value) {
  return value !== null && typeof value === 'object' && typeof value.get === 'function'
    ? value.get()
    : value
}

// --- the mode/level suggestion -------------------------------------------------

/** Output cap for the suggestion. It answers with one small JSON object and nothing else. */
const SUGGESTION_MAX_TOKENS = 200

/** Input cap: a backlog record is a paragraph, and a model that reads more is not deciding better. */
const SUGGESTION_MAX_INPUT_BYTES = 8000

const SUGGESTION_TIMEOUT_CODE = 'MB_SUGGESTION_TIMEOUT'

/**
 * The prompt's description of what each mode costs, from the routes in `schemas/routes.json`.
 *
 * The routes and the gates are read, never restated: a mode added or a gate removed in that file
 * changes what the model is told without this function being touched, which is the whole reason
 * `routes.json` exists. The words are the ones `mb-van` uses in § Step 4.5.
 */
const MODE_STAGES = {
  quick: 'a one-to-three-file correction, no design decision, no new public behaviour',
  bug: 'a defect with a reproducible symptom',
  task: 'a contained feature with a clear scope',
  epic: 'multi-phase, cross-cutting, or touching shared state',
  refactor: 'restructuring with behaviour unchanged',
  review: 'only a read-only review of an existing branch',
}

function suggestionSystemPrompt() {
  const modes = Object.keys(MODE_ROUTES).filter((mode) => MODE_STAGES[mode])
  const gates = new Set(ROUTES.gates.filter((gate) => gate !== 'question' && gate !== 'limit'))
  const lines = modes.map((mode) => {
    const count = MODE_ROUTES[mode].filter((stage) => gates.has(stage)).length
    const gatesText = count === 0 ? 'no human gates' : `${count} human gate(s)`
    return `- ${mode}: ${MODE_STAGES[mode]} — ${MODE_ROUTES[mode].join(' → ')}, ${gatesText}`
  })
  return [
    'You classify one software task for the Memory Bank workflow and answer with JSON only.',
    'Pick one mode and one complexity level:',
    ...lines,
    'Levels: 1 = a quick fix under an hour; 2 = a small feature with a clear scope; '
      + '3 = a feature across several components that needs decisions; 4 = architecture or a cross-cutting refactor.',
    'The mode follows what the task changes, not how much work it is.',
    'Answer with exactly this JSON object and no other text:',
    '{"choice": "<mode>", "score": <1-4>, "confidence": <0-1>, "reason": "<one short sentence>"}',
  ].join('\n')
}

/**
 * Take the model's answer, or say precisely why it is not one.
 *
 * Strict on purpose: a mode outside the routes would start a run on a route that does not exist,
 * and a level outside 1–4 is refused by the runner. Guessing here would move the failure to
 * `start`, where the person sees a refusal without knowing a model produced the input.
 */
function parseSuggestion(text) {
  const raw = String(text ?? '').trim()
  if (!raw) return { ok: false, code: 'EMPTY_RESPONSE', reason: 'the model answered with nothing' }
  // Models wrap JSON in a fence more often than they should; the fence is not part of the answer.
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw)
  const body = fenced ? fenced[1] : raw
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start === -1 || end <= start) {
    return { ok: false, code: 'MALFORMED_RESPONSE', reason: `no JSON object in the answer: ${shorten(raw)}` }
  }
  let parsed
  try {
    parsed = JSON.parse(body.slice(start, end + 1))
  } catch (error) {
    return { ok: false, code: 'MALFORMED_RESPONSE', reason: `unreadable JSON: ${error instanceof Error ? error.message : error}` }
  }
  const choice = String(parsed.choice ?? '').trim().toLowerCase()
  if (!Object.hasOwn(MODE_ROUTES, choice)) {
    return {
      ok: false,
      code: 'MALFORMED_RESPONSE',
      reason: `the mode ${JSON.stringify(parsed.choice)} is not one of: ${Object.keys(MODE_ROUTES).join(', ')}`,
    }
  }
  const score = Number(parsed.score)
  if (!Number.isInteger(score) || score < 1 || score > 4) {
    return { ok: false, code: 'MALFORMED_RESPONSE', reason: `the level ${JSON.stringify(parsed.score)} is not 1–4` }
  }
  const confidence = parsed.confidence === undefined || parsed.confidence === null ? null : Number(parsed.confidence)
  if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
    return { ok: false, code: 'MALFORMED_RESPONSE', reason: `the confidence ${JSON.stringify(parsed.confidence)} is not between 0 and 1` }
  }
  const reason = typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 400) : ''
  return { ok: true, suggestion: { choice, score, confidence, reason } }
}

function shorten(text, limit = 300) {
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

/** The gates a mode would lose if the run is started without them — what the card has to say out loud. */
function gatesOf(choice) {
  const gates = new Set(ROUTES.gates.filter((gate) => gate !== 'question' && gate !== 'limit'))
  return (MODE_ROUTES[choice] ?? []).filter((stage) => gates.has(stage))
}

/**
 * One streamed text answer from the model. `BlockAssembler` lives in `@deepseek-ai/dsh-llm`, which
 * a bundle cannot import (the manifest loader does not resolve `@deepseek-ai/*` by name), so the
 * text is collected from the chunks directly — the delta type is what both adapters emit.
 */
async function streamedText(call, options) {
  let text = ''
  for await (const chunk of call.stream(options)) {
    if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
    if (chunk?.type === 'block-end' && chunk.block?.type === 'text' && !text) text = chunk.block.text ?? ''
    if (chunk?.type === 'error') throw chunk.error ?? new Error('the model stream ended with an error')
  }
  return text
}

/**
 * Ask the model what mode and level this task is.
 *
 * Never throws: the answer is either a suggestion or the reason there is none, because the panel
 * shows both in the same place and a swallowed failure reads as "no suggestion" — the defect the
 * panel already had with a refused start.
 *
 * `$llm` and `$route` are resolved by the caller: the route comes from the conversation's own
 * model (config may override it), and a Host without an LLM says so instead of failing on import.
 */
async function suggestModeLevelFor({
  text, llm, route, timeoutMs = 15000, maxTokens = SUGGESTION_MAX_TOKENS, signal,
}) {
  const input = String(text ?? '').trim()
  if (!input) return { ok: false, code: 'NO_INPUT', reason: 'there is no task text to classify' }
  if (!llm || typeof llm.prepareCall !== 'function') {
    return { ok: false, code: 'NO_LLM', reason: 'this Host has no model service' }
  }
  if (!route || !route.provider || !route.model) {
    return {
      ok: false,
      code: 'NO_ROUTE',
      // Measured on a live Host: `agent.model.current()` answered nothing for a real conversation,
      // so the route a person sees on a working install is the configured one. The message says
      // that, instead of blaming a setting that may already be empty and correct.
      reason: 'no model route for the suggestion: set provider and model in the Memory Bank settings '
        + '(both together), or empty the route to use the conversation model',
    }
  }
  const bytes = Buffer.byteLength(input, 'utf8')
  if (bytes > SUGGESTION_MAX_INPUT_BYTES) {
    return {
      ok: false,
      code: 'INPUT_TOO_LARGE',
      reason: `the task text is ${bytes} bytes, more than ${SUGGESTION_MAX_INPUT_BYTES}`,
    }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error(`${SUGGESTION_TIMEOUT_CODE}: no answer in ${timeoutMs}ms`)), timeoutMs)
  const onAbort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const call = await llm.prepareCall(
      { provider: route.provider, model: route.model, maxTokens },
      controller.signal,
    )
    // The request's call-config must match what was prepared, or the dispatcher refuses it.
    const options = {
      ...call.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: input }], source: { kind: 'mb-run' } }],
      system: suggestionSystemPrompt(),
      purpose: 'memory-bank-suggestion',
      signal: controller.signal,
    }
    const answer = parseSuggestion(await streamedText(call, options))
    if (!answer.ok) return answer
    return {
      ok: true,
      suggestion: {
        ...answer.suggestion,
        route: { provider: route.provider, model: route.model },
        gates: gatesOf(answer.suggestion.choice),
      },
    }
  } catch (error) {
    const code = error && typeof error === 'object' && typeof error.code === 'string' ? error.code : null
    const timedOut = controller.signal.aborted && controller.signal.reason?.message?.includes(SUGGESTION_TIMEOUT_CODE)
    return {
      ok: false,
      code: timedOut ? SUGGESTION_TIMEOUT_CODE : code ?? 'CALL_FAILED',
      reason: error instanceof Error ? error.message : String(error),
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

export function apply(ctx, config = {}) {
  const defaultProject = config.project || undefined
  // Unset stays unset, so the project file and DEFAULT_AUTONOMOUS decide; only an explicit
  // true/false from the plugin settings overrides them.
  const autonomousOverride = () => {
    const value = configValue(config.autonomous)
    return value === true || value === false ? value : undefined
  }
  // The language chosen in the plugin config (cordis), which outranks the project file. The
  // settings page cannot write this, so it writes workflow.md and leaves this empty.
  const localeOverride = () => {
    const value = configValue(config.locale)
    const text = String(value ?? '').trim().toLowerCase()
    return LOCALES.includes(text) ? text : undefined
  }
  const projectFrom = (args, agent) => resolveProject(args?.project || defaultProject, agent)

  // The suggestion settings. Read on every call, not cached: a person turns the switch on and
  // expects the next press to work, and a cached `false` would need a restart to notice.
  const suggestModeLevel = () => configValue(config.suggestModeLevel) === true
  const configuredProvider = () => String(configValue(config.provider) ?? '').trim()
  const configuredModel = () => String(configValue(config.model) ?? '').trim()
  const suggestionTimeout = () => {
    const value = Number(configValue(config.timeoutMs))
    return Number.isFinite(value) && value > 0 ? value : 15000
  }
  // The target model is shown, never applied: a run started by the panel uses the conversation's
  // model, and nothing in the runner can switch it. Declared here so the card can say so.
  const targetModel = () => String(configValue(config.targetModel) ?? '').trim()

  // Which model the conversation is talking to, read from the agent that drives its session.
  // `agents` is optional and resolved with `get()` for the same reason as `sessionTitle`: a
  // Host without the registry must still serve the panel, and an unknown session is "no route"
  // rather than an exception on a route the person is looking at.
  const routeOfSession = (sessionId) => {
    if (!sessionId) return null
    try {
      const registry = ctx.get ? ctx.get('agents') : undefined
      const agent = registry?.get?.(sessionId)
      const choice = agent?.model?.current?.()
      if (!choice?.provider || !choice?.model) return null
      return { provider: choice.provider, model: choice.model }
    } catch {
      return null
    }
  }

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
        // The configured project first: the settings section has no session, and falling back
        // to the Host's own cwd reported whatever repository the server was started in.
        const project = url.searchParams.get('project') || defaultProject || process.cwd()
        const activeOnly = url.searchParams.get('active') === '1'
        const versionOnly = url.searchParams.get('version') === '1'
        try {
          const resolved = resolveProject(project)
          if (versionOnly) {
            // A fingerprint a panel can poll cheaply: it changes exactly when the run the
            // panel is showing changes, so it must be picked by the same rule.
            const { runs } = await readRuns(resolved)
            const shown = shownRun(runs)
            const version = shown ? `${shown.id}:${shown.updatedAt}:${shown.status}:${shown.stage}` : 'none'
            return new Response(JSON.stringify({ version }), {
              status: 200,
              headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
            })
          }
          const payload = await describe(resolved, { activeOnly })
          // What the settings screen shows: the plugin's own flag, and the project values it
          // only displays (locale and role models live in workflow.md, never copied here).
          payload.settings = {
            suggestModeLevel: suggestModeLevel(),
            // What the settings screen and the card need to say without guessing: whether a
            // suggestion can be asked for at all, which route it would take, and the model the
            // person names as the one they want runs on (shown, never applied by the panel).
            suggestion: {
              canAsk: suggestModeLevel() && Boolean(scoped.get ? scoped.get('llm') : scoped.llm),
              provider: configuredProvider(),
              model: configuredModel(),
              targetModel: targetModel(),
            },
            project: { ...readProjectSettings(resolved), autonomousOverride: autonomousOverride() ?? null },
            // One implementation of the precedence, shared with the write route: two copies already
            // drifted once and reported different origins for the same file.
            language: describeLanguage(resolved, localeOverride()),
            // The settings section owns no session, so it needs the project named to it. Sending it
            // here is what lets the page ask about the right one instead of inheriting the Host's cwd.
            projectPath: resolved,
          }
          const body = JSON.stringify(payload)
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

    // One model call, answering one question: what mode and level is this backlog item.
    // It writes nothing — the answer is offered to the person, and only a second press starts
    // a run with it. Every refusal is a 200 with `ok: false` and its own reason, because the
    // card shows the reason where it would have shown the suggestion, and a 500 would read
    // as "the panel is broken" instead of "the model could not be asked".
    ctx.effect(() => server.register({
      kind: 'exact',
      path: '/mb-run/suggest',
      resource: async (request) => {
        const url = new URL(request.url, 'http://localhost')
        // The configured project first: the settings section has no session, and falling back
        // to the Host's own cwd reported whatever repository the server was started in.
        const project = url.searchParams.get('project') || defaultProject || process.cwd()
        const reply = (payload) => new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        })
        try {
          // 1. The setting first: while it is off no model is called, which is the promise
          //    the settings screen makes and the reason the feature is opt-in.
          if (!suggestModeLevel()) {
            return reply({
              ok: false,
              code: 'DISABLED',
              reason: 'the mode/level suggestion is turned off in the Memory Bank settings',
            })
          }
          // 2. The model service is optional: `llm` is not in `inject`, so a Host without one
          //    still loads this plugin and is asked here instead of at import time.
          const llm = scoped.get ? scoped.get('llm') : scoped.llm
          if (!llm) return reply({ ok: false, code: 'NO_LLM', reason: 'this Host has no model service' })

          const resolved = resolveProject(project)
          // 3. The item has to exist: a suggestion about a task nobody named is a guess.
          const id = String(url.searchParams.get('id') ?? '').trim()
          if (!id) return reply({ ok: false, code: 'NO_ITEM', reason: 'the request names no backlog item' })
          const backlog = await readBacklog(resolved, 500)
          const item = backlog.items.find((entry) => entry.id.toLowerCase() === id.toLowerCase())
          if (!item) return reply({ ok: false, code: 'NO_ITEM', reason: `no backlog item ${id}` })

          // 4. The route: the configured one wins, otherwise the conversation's own model.
          //    `agent.model.current()` is the durable choice for the next step; a Host that
          //    does not expose it falls through to the config, and then says so.
          const configured = { provider: configuredProvider(), model: configuredModel() }
          const conversation = routeOfSession(url.searchParams.get('session'))
          const route = {
            provider: configured.provider || conversation?.provider || '',
            model: configured.model || conversation?.model || '',
          }
          const answer = await suggestModeLevelFor({
            text: item.detail || item.title,
            llm,
            route,
            timeoutMs: suggestionTimeout(),
          })
          return reply({ ...answer, item: { id: item.id, title: item.title, section: item.section } })
        } catch (error) {
          return reply({
            ok: false,
            code: 'ROUTE_FAILED',
            reason: error instanceof Error ? error.message : String(error),
          })
        }
      },
    }), 'mb-run: suggest route')

    // One button, one honest job: take a screenshot of this machine through the desktop
    // portal and keep it in the project, so a person can look at the panel and so can the
    // agent. It never clicks anything — driving the desktop stays a separate permission.
    // The one route that writes. It has to be a `handler`, not a `resource`: a resource answers
    // only GET/HEAD, which is what the panel's own 405 showed. The body is a small JSON
    // `{ project, locale }`; the answer is the new language state, so the page can re-render
    // from what was actually saved instead of assuming the write worked.
    ctx.effect(() => server.register({
      kind: 'exact',
      path: '/mb-run/locale',
      handler: async (req, res) => {
        const send = (status, payload) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify(payload))
        }
        try {
          if (req.method !== 'POST') return send(405, { ok: false, error: 'Use POST.' })
          let body = ''
          for await (const chunk of req) {
            body += chunk
            if (body.length > 8192) return send(413, { ok: false, error: 'Body too large.' })
          }
          const parsed = JSON.parse(body || '{}')
          const locale = String(parsed.locale ?? '').trim().toLowerCase()
          // Refused, not coerced: a typo must not silently set "system".
          if (!LOCALES.includes(locale)) {
            return send(400, { ok: false, error: `locale must be one of ${LOCALES.join(', ')}` })
          }
          // A caller that sends an object (the panel once sent its props) must get a sentence, not
          // `project.trim is not a function` — that error reached the page as the save failure.
          if (parsed.project !== undefined && parsed.project !== null && typeof parsed.project !== 'string') {
            return send(400, { ok: false, error: 'project must be a directory path' })
          }
          // A write needs a project that was actually named. Falling back to the Host's cwd here
          // would rewrite the adapter of whatever directory the server was started in — the one
          // write route in the plugin must never guess its target.
          const named = parsed.project || defaultProject
          if (!named) {
            return send(409, { ok: false, error: 'No project configured: set `project` in the plugin config or name one in the request.' })
          }
          const project = resolveProject(named)
          writeProjectLocale(project, locale)
          return send(200, { ok: true, language: describeLanguage(project, localeOverride()) })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return send(400, { ok: false, error: message })
        }
      },
    }), 'mb-run: locale write')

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
          const shown = shownRun(runs)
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
        // gate decision in a project failed with "no active run in <project>".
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
            .replace(/(?:^|\s)--from-suggestion[=\s]+"?[^"\s]+"?(?=\s|$)/, ' ')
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
          // `--mode`/`--level` only when the person named them. Always sending them made the
          // panel override the suggestion it had just shown — the runner gives an explicit flag
          // precedence, so the mode the card displayed was never the mode of the run.
          const argv = ['start', project, '--title', title]
          if (modeFlag) argv.push('--mode', mode)
          if (levelFlags.length > 0) argv.push('--level', String(level))
          if (argvId) argv.push('--id', argvId.toLowerCase())
          if (projectRunsAutonomously(project, autonomousOverride())) argv.push('--autonomous')
          if (reopen) argv.push('--reopen')
          // The suggestion the card showed travels with the start, so the file records what the
          // person was looking at when they pressed, and the runner takes the mode from it.
          const suggestFile = /(?:^|\s)--from-suggestion[=\s]+("?)([^"\s]+)\1(?=\s|$)/.exec(rest)
          if (suggestFile) argv.push('--suggest', '--from-suggestion', suggestFile[2])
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
          // The effective language, not just the project row: a plugin-config override used to be
          // shown on the page and ignored here, so the panel promised a language the agent never got.
          const effectiveLocale = describeLanguage(project, localeOverride()).value
          const localeHint = effectiveLocale !== 'system'
            ? `Reason and answer in the language “${effectiveLocale}”.\n\n`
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
        // `continue`: the panel's own way to start the next stage. It never decides anything —
        // it wakes the agent and names what to do, because the stage is the agent's work. When
        // the next stage is a gate the agent is told to *bring the question to the person*, not
        // to answer it: a gate answered by the agent is the failure this path could introduce.
        if (raw.split(/\s+/)[0] === 'continue') {
          const project = fromAgent({})
          const next = await runScript(['status', project, '--json'])
          let state
          try {
            state = JSON.parse(next.stdout)
          } catch {
            return { kind: 'error', text: 'The run state could not be read; reread the panel and try again.' }
          }
          const run = state && state.active
          // `status` reports no active run once it is closed, so a finished run and a project that
          // never had one look alike here — and both are simply nothing to continue.
          if (!run) {
            return { kind: 'error', text: 'There is no run to continue: the run is finished, or this project has none.' }
          }
          // An undecided gate outranks everything else: `next` is already set while the gate is
          // open, so without this check a typed command walks past a decision nobody made. The
          // gate object outlives its answer, so the test is on `decision`, not on `gate`.
          if (run.gate && !run.gate.decision) {
            return {
              kind: 'error',
              text: `The ${run.gate.kind} gate is open and undecided — answer it in the panel before `
                + 'continuing. A gate is the person\'s decision, not the agent\'s.',
            }
          }
          if (run.stage === 'done' || run.status === 'finished' || !run.next) {
            return { kind: 'error', text: 'This run is finished; there is no stage to continue.' }
          }
          const prompt = GATE_KINDS.has(run.next)
            ? `Continue in the Memory Bank panel: run “${run.title ?? run.id}” is at stage ${run.stage} `
              + `and the next step is ${run.next}. Open that gate and put the question to the person — do not `
              + "decide it yourself: a gate is the person's decision."
            : `Continue in the Memory Bank panel: run “${run.title ?? run.id}” is at stage ${run.stage}; `
              + `carry on with the ${run.next} stage, following its procedure.`
          const boot = wake(agent, prompt)
          return { kind: 'success', text: `${run.id}: continuing → ${run.next}${boot.text}` }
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
