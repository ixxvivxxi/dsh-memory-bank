window.__ModuleLoader__.load({
  id: '@local/dsh-mb-run',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState } = React

    const STYLES = `
      .mb-run { display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; font-size: 13px; color: var(--dsw-alias-text-primary, inherit); min-width: 0; }
      .mb-run__muted { color: var(--dsw-alias-text-secondary, #888); }
      .mb-run__title { font-weight: 600; font-size: 13px; line-height: 1.35; overflow-wrap: anywhere; }
      .mb-run__meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .mb-run__pill { border: 1px solid var(--dsw-alias-border-subtle, rgba(128,128,128,.35)); border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 18px; white-space: nowrap; }
      .mb-run__stage { border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 18px; white-space: nowrap; border: 1px solid transparent; }
      .mb-run__stage--done { color: var(--dsw-alias-success, #2e7d4f); border-color: var(--dsw-alias-success, #2e7d4f); opacity: .85; }
      .mb-run__stage--current { background: var(--dsw-alias-accent, #4b6ee0); color: #fff; }
      .mb-run__stage--ahead { color: var(--dsw-alias-text-secondary, #888); border-color: var(--dsw-alias-border-subtle, rgba(128,128,128,.35)); }
      .mb-run__stage--skipped { color: var(--dsw-alias-text-secondary, #888); text-decoration: line-through; opacity: .6; }
      .mb-run__gate { border: 1px solid var(--dsw-alias-accent, #4b6ee0); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
      .mb-run__row { display: flex; gap: 6px; flex-wrap: wrap; }
      .mb-run__btn { font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 6px; cursor: pointer; border: 1px solid var(--dsw-alias-border-subtle, rgba(128,128,128,.45)); background: transparent; color: inherit; }
      .mb-run__btn:hover:not(:disabled) { background: var(--dsw-alias-bg-subtle, rgba(128,128,128,.12)); }
      .mb-run__btn:disabled { opacity: .5; cursor: default; }
      .mb-run__btn--primary { background: var(--dsw-alias-accent, #4b6ee0); border-color: transparent; color: #fff; }
      .mb-run__list { display: flex; flex-direction: column; gap: 4px; }
      .mb-run__item { display: flex; gap: 8px; align-items: baseline; overflow-wrap: anywhere; }
      .mb-run__mark { width: 1em; flex: none; text-align: center; }
      .mb-run__err { color: var(--dsw-alias-danger, #c0392b); overflow-wrap: anywhere; }
      .mb-run__code { font-family: ui-monospace, monospace; font-size: 11px; overflow-wrap: anywhere; }
    `

    function useStyles() {
      useEffect(() => {
        const el = document.createElement('style')
        el.textContent = STYLES
        document.head.appendChild(el)
        return () => el.remove()
      }, [])
    }

    function StageChip({ stage }) {
      return h('span', { className: `mb-run__stage mb-run__stage--${stage.state}` }, stage.title)
    }

    /** Where the run stands, as data. Re-read on demand; nothing here is derived by guesswork. */
    function useRun(project) {
      const [state, setState] = useState({ phase: 'loading', data: null, error: null })
      const load = useMemo(() => async () => {
        setState((s) => ({ ...s, phase: 'loading' }))
        try {
          const res = await fetch(`/mb-run/status?project=${encodeURIComponent(project)}`)
          if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
          const data = await res.json()
          setState({ phase: 'ready', data, error: null })
        } catch (error) {
          setState({ phase: 'failed', data: null, error: String(error && error.message || error) })
        }
      }, [project])
      useEffect(() => { void load() }, [load])
      return { ...state, reload: load }
    }

    function Empty({ text }) {
      return h('div', { className: 'mb-run mb-run__muted' }, text)
    }

    function RunPanel({ view, project, onReload }) {
      useStyles()
      const { data, phase, reload } = useRun(project)
      const [pending, setPending] = useState('')
      const [answer, setAnswer] = useState(null)
      const [comment, setComment] = useState('')

      const run = data && data.found ? data.run : null
      const stages = useMemo(() => {
        if (!run) return []
        const byStage = new Map()
        for (const attempt of run.attempts) {
          const prev = byStage.get(attempt.stage)
          if (!prev || attempt.status !== 'started') byStage.set(attempt.stage, attempt)
        }
        return run.route.map((s, i) => {
          const attempt = byStage.get(s.stage)
          let state = i < run.position ? 'done' : i === run.position ? 'current' : 'ahead'
          if (attempt && attempt.status === 'skipped') state = 'skipped'
          if (attempt && attempt.status === 'failed') state = 'failed'
          if (s.stage === 'done') state = run.status === 'finished' ? 'done' : 'ahead'
          return { ...s, state, attempt }
        })
      }, [run])

      const decide = async (choice) => {
        setPending(choice)
        setAnswer(null)
        try {
          const line = `/mb-gate ${choice}${comment.trim() ? ` ${comment.trim()}` : ''}`
          const outcome = await view.executeCommand(line)
          setAnswer(outcome)
          if (outcome && outcome.kind === 'success') {
            setComment('')
            await reload()
            onReload && onReload()
          }
        } catch (error) {
          setAnswer({ kind: 'error', text: String(error && error.message || error) })
        } finally {
          setPending('')
        }
      }

      if (phase === 'loading' && !data) return h(Empty, null, 'Читаю состояние прогона…')
      if (phase === 'failed') {
        return h('div', { className: 'mb-run' },
          h('div', { className: 'mb-run__err' }, `Не удалось прочитать прогон: ${data || 'ошибка'}`),
          h('div', { className: 'mb-run__row' },
            h('button', { className: 'mb-run__btn', type: 'button', onClick: () => reload() }, 'Повторить')))
      }
      if (!data.found) {
        return h(EmptyRun, { view, reload, phase, busy: pending, setBusy: setPending })
      }

      const gate = run.openGate
      const gateTitle = gate
        ? (gate.kind === 'gate1' ? 'Нужно утвердить план'
          : gate.kind === 'gate2' ? 'Нужно принять работу'
            : gate.kind === 'limit' ? 'Попытки исчерпаны'
              : 'Нужен ответ')
        : null

      return h('div', { className: 'mb-run' },
        h('div', { className: 'mb-run__title' }, run.title),
        h('div', { className: 'mb-run__meta' },
          h('span', { className: 'mb-run__pill' }, run.mode),
          h('span', { className: 'mb-run__pill' }, `Level ${run.level}`),
          h('span', { className: 'mb-run__pill' }, run.status),
          h('button', {
            className: 'mb-run__btn', type: 'button', title: 'Перечитать состояние',
            onClick: () => reload(), disabled: phase === 'loading',
          }, '⟳')),

        h('div', { className: 'mb-run__meta' }, stages.map((s) => h(StageChip, { key: s.stage, stage: s }))),

        gate && h('div', { className: 'mb-run__gate' },
          h('div', { className: 'mb-run__title' }, gateTitle),
          gate.question && h('div', { className: 'mb-run__muted' }, gate.question),
          gate.kind === 'question'
            ? h('div', { className: 'mb-run__muted' },
              'Ответ даётся в чате — это свободный текст, кнопкой его не выбрать.')
            : h(React.Fragment, null,
              h('input', {
                className: 'mb-run__btn', type: 'text', value: comment,
                placeholder: 'Комментарий к решению (необязательно)',
                onChange: (e) => setComment(e.target.value),
                style: { width: '100%', boxSizing: 'border-box' },
              }),
              h('div', { className: 'mb-run__row' },
                h('button', {
                  className: 'mb-run__btn mb-run__btn--primary', type: 'button',
                  disabled: Boolean(pending), onClick: () => decide('approve'),
                }, pending === 'approve' ? '…' : (gate.kind === 'gate2' ? 'Принять' : 'Утвердить')),
                h('button', {
                  className: 'mb-run__btn', type: 'button',
                  disabled: Boolean(pending), onClick: () => decide('reject'),
                }, pending === 'reject' ? '…' : 'На доработку')),
              gate.kind === 'limit' && h('div', { className: 'mb-run__muted' },
                'Продолжить — значит дать ещё одну попытку реализации.'))),
        answer && h('div', { className: answer.kind === 'error' ? 'mb-run__err' : 'mb-run__muted' }, answer.text),

        run.checks && h('div', { className: 'mb-run__list' },
          h('div', { className: 'mb-run__item' },
            h('span', { className: 'mb-run__mark' }, run.checks.passed ? '✓' : '✗'),
            h('span', null, 'Проверки', ' ', h('span', { className: 'mb-run__code' }, run.checks.command)))),

        run.review && h('div', { className: 'mb-run__item' },
          h('span', { className: 'mb-run__mark' }, run.review.verdict === 'approved' ? '✓' : '✗'),
          h('span', null,
            `Ревью, круг ${run.review.round}: `,
            run.review.by === 'self' ? 'самопроверка (не независимое)' : `блокирующих ${run.review.blocking}, замечаний ${run.review.notes}`)),

        run.lessons.length > 0 && h('div', { className: 'mb-run__list' },
          h('div', { className: 'mb-run__muted' }, 'Уроки этой задачи'),
          run.lessons.map((lesson, i) => h('div', { key: i, className: 'mb-run__item' },
            h('span', { className: 'mb-run__mark' }, '·'), h('span', null, lesson)))),

        data.problems && data.problems.length > 0 && h('div', { className: 'mb-run__err' }, data.problems.join('; ')),
      )
    }

    /**
     * An empty tab is a dead end, so it offers the one action that fixes it: starting a
     * run. Either this button or `mb-go` in the chat opens the same run file, and the
     * run then lives in the panel like any other.
     */
    function EmptyRun({ view, reload, phase, busy, setBusy }) {
      const [title, setTitle] = useState('')
      const [answer, setAnswer] = useState(null)
      const start = async () => {
        setBusy('start')
        setAnswer(null)
        try {
          const line = `/mb-gate start${title.trim() ? ` ${title.trim()}` : ''}`
          const outcome = await view.executeCommand(line)
          setAnswer(outcome)
          if (outcome && outcome.kind === 'success') {
            setTitle('')
            await reload()
          }
        } catch (error) {
          setAnswer({ kind: 'error', text: String((error && error.message) || error) })
        } finally {
          setBusy('')
        }
      }
      return h('div', { className: 'mb-run' },
        h('div', { className: 'mb-run__muted' }, COPY.noRun),
        h('input', {
          className: 'mb-run__btn',
          type: 'text',
          value: title,
          placeholder: 'Короткое название задачи (необязательно)',
          onChange: (e) => setTitle(e.target.value),
          style: { width: '100%', boxSizing: 'border-box' },
        }),
        h('div', { className: 'mb-run__row' },
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary',
            type: 'button',
            disabled: Boolean(busy),
            onClick: start,
          }, busy === 'start' ? '…' : 'Начать задачу'),
          h('button', {
            className: 'mb-run__btn',
            type: 'button',
            onClick: () => reload(),
            disabled: phase === 'loading',
          }, '⟳')),
        answer && h('div', { className: answer.kind === 'error' ? 'mb-run__err' : 'mb-run__muted' }, answer.text),
      )
    }

    /** The fallback view: where to find the plugin and why nothing renders yet. */
    function NoSession() {
      useStyles()
      return h('div', { className: 'mb-run' },
        h('div', { className: 'mb-run__title' }, 'Memory Bank run'),
        h('div', { className: 'mb-run__muted' },
          'Открой разговор — панель покажет состояние прогона проекта этого разговора.'))
    }

    const COPY = {
      loading: 'Читаю состояние прогона…',
      noRun: 'В этом проекте нет активного прогона. Начни задачу командой mb-go (или mb-van) — и здесь появится её маршрут.',
      noSession: 'Открой разговор — панель покажет состояние прогона проекта этого разговора.',
    }

    return {
      name: 'mb-run',
      // `remote.commands` is a namespaced service and must be injected in its own right:
      // declaring only `remote` leaves `ctx.remote.commands` unreadable in this context,
      // exactly as the shipped command UI declares both.
      inject: ['slots', 'sessions', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.commands'],
      apply(ctx) {
        // Every shipped sidebar type registers its own locale namespace before
        // declaring the type; the tab strip and the guide read copy from it, so a
        // type whose namespace is missing leaves the tab with no label to show.
        const NS = 'mb-run'
        ctx.effect(() => ctx.locale.register(NS, { ru: COPY, en: COPY }), 'mb-run: copy')
        // A session's working directory comes from the sessions catalog observable:
        // `ctx.sessions.list.getSnapshot().byId[id].cwd`. Reading `ctx.sessions` itself as
        // the snapshot returns nothing, which is why the panel first said it had no session.
        const useProject = (sessionId) => {
          const [cwd, setCwd] = useState(undefined)
          useEffect(() => {
            if (!sessionId) return undefined
            const catalog = ctx.sessions && ctx.sessions.list
            if (!catalog || typeof catalog.getSnapshot !== 'function') return undefined
            let live = true
            const read = () => {
              try {
                const row = catalog.getSnapshot().byId[sessionId]
                if (live) setCwd(row && row.cwd ? row.cwd : undefined)
              } catch { /* report "no session" rather than guess a directory */ }
            }
            read()
            const off = typeof catalog.subscribe === 'function' ? catalog.subscribe(read) : undefined
            return () => { live = false; if (typeof off === 'function') off() }
          }, [sessionId])
          return cwd
        }

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: '@local/dsh-mb-run/run',
          kind: 'mb-run',
          title: () => 'Memory Bank',
          priority: 'extension',
          guide: [{
            id: 'open',
            order: 90,
            title: () => 'Memory Bank run',
            description: () => 'Маршрут прогона, проверки, ревью и решения на гейтах',
          }],
        }), 'mb-run: tab type')

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: '@local/dsh-mb-run/run',
          locale: 'mb-run',
          // A session-scoped slot hands `sessionId` to the registration's inject
          // callback, not to the component as a prop — this is how every shipped
          // sidebar tab learns which Session it belongs to.
          inject: (sessionId) => ({ mbSessionId: sessionId }),
        }, function MbRunTab(props) {
          const sessionId = props && (props.mbSessionId || props.sessionId)
          const project = useProject(sessionId)
          const view = {
            executeCommand: async (line) => {
              const res = await ctx.remote.commands.execute(sessionId, line, [])
              if (!res || !res.ok) {
                return { kind: 'error', text: (res && res.error && res.error.message) || 'команда не выполнена' }
              }
              return (res.value && res.value.result) || { kind: 'error', text: 'нет ответа' }
            },
          }
          if (!project) return h(NoSession)
          return h(RunPanel, { view, project, onReload: () => {} })
        }), 'mb-run: tab body')

        // A small status strip in the composer, so the route is visible without opening the sidebar.
        ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
          name: 'conversation.input.dock',
          id: 'mb-run',
          order: 20,
          inject: (sessionId) => ({ mbSessionId: sessionId }),
        }, function MbRunStatus(props) {
          useStyles()
          const sessionId = props && (props.mbSessionId || props.sessionId)
          const project = useProject(sessionId)
          const [run, setRun] = useState(null)
          useEffect(() => {
            if (!project || !sessionId) return undefined
            let live = true
            // Reading the file is cheap and it changes rarely; poll slowly and stop with the view.
            const load = async () => {
              try {
                const res = await fetch(`/mb-run/status?project=${encodeURIComponent(project)}`)
                if (!res.ok) return
                const data = await res.json()
                if (live) setRun(data && data.found ? data.run : null)
              } catch { /* the strip is optional; the sidebar reports its own errors */ }
            }
            void load()
            const timer = setInterval(() => { if (live) void load() }, 5000)
            return () => { live = false; clearInterval(timer) }
          }, [project, sessionId])
          if (!run) return null
          const open = () => {
            try { ctx.sidebarRight.openTab('mb-run') } catch { /* no session on screen */ }
          }
          return h('button', {
            type: 'button', className: 'mb-run__btn', onClick: open,
            title: 'Открыть таймлайн прогона в панели справа',
            style: { marginBottom: 6 },
          }, run.openGate ? '● ' : '○ ', `Memory Bank: ${run.stageTitle}`, run.openGate ? ' — нужно решение' : '')
        }), 'mb-run: composer strip')
      },
    }
  },
})