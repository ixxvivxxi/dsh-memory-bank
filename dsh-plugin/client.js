window.__ModuleLoader__.load({
  id: 'dsh-memory-bank',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState } = React

    const STYLES = `
      /* Direction: a quiet document with two raised objects on it.
         The page is the background; the current task and the selected record are cards
         with a real surface and a hairline edge, because bg-layer-* is white-on-white in
         the light theme and a card built on it was invisible — the panel read as one
         sheet. Spacing 4/8/12/16/24, type 13/14/17, one accent for the primary action. */
      /* The pane gives this tab a fixed height and clips it, so the panel itself is the
         scroll container: content taller than the pane must never be reachable only by
         guessing. Without this the bottom of a finished run — the backlog and the start
         buttons — was simply cut off. */
      .mb-run { display: flex; flex-direction: column; gap: 16px; padding: 16px; min-width: 0;
        height: 100%; min-height: 0; overflow-y: auto; overscroll-behavior: contain;
        background: var(--dsw-alias-bg-base, transparent);
        color: var(--dsw-alias-label-primary, inherit);
        font-family: var(--dsw-font-family, system-ui, -apple-system, 'Segoe UI', sans-serif);
        font-size: 14px; line-height: 22px; }

      /* Type: four steps, nothing invented between them. */
      .mb-run__title { font-family: inherit; font-size: 17px; line-height: 1.3; font-weight: 600;
        overflow-wrap: anywhere; }
      .mb-run__subtitle { font-size: 14px; line-height: 22px; font-weight: 600; }
      .mb-run__muted { color: var(--dsw-alias-label-secondary, #5b636e); }
      .mb-run__faint { color: var(--dsw-alias-label-secondary, #5b636e); font-size: 13px; line-height: 20px; }
      .mb-run__err { color: var(--dsw-alias-state-error-primary, #c0392b); }
      .mb-run__ok { color: var(--dsw-alias-state-success-primary, #1a7f4b); }
      .mb-run__suggestion {
        display: flex; flex-direction: column; gap: 6px;
        padding: 8px 10px; margin: 6px 0;
        border: 1px solid var(--dsw-alias-border-l2, #e3e6ea); border-radius: 8px;
      }
      .mb-run__bad { color: var(--dsw-alias-state-error-primary, #c0392b); }

      /* The raised object both cards share: one surface, one edge, one radius. */
      .mb-run__card { background: var(--dsw-alias-card-fill, #fafafa);
        border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        border-radius: var(--dsw-radius-md, 8px); padding: 16px;
        display: flex; flex-direction: column; gap: 12px; }
      .mb-run__card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }

      /* The run being worked on. */
      .mb-run__run { display: flex; flex-direction: column; gap: 16px; flex: none; }
      /* A finished run is a record, not something happening: its card recedes so the
         next task below it is what the eye lands on. Only the state line keeps colour. */
      .mb-run__run--over { opacity: .72; }
      .mb-run__run--over:hover, .mb-run__run--over:focus-within { opacity: 1; }
      .mb-run__head { display: flex; flex-direction: column; gap: 8px; }
      /* The cross belongs to the title row, at the far edge, whatever the state. Without
         this rule the title and the cross stacked in a column and the cross sat alone
         under the title. */
      .mb-run__head-row { display: flex; align-items: flex-start; gap: 8px; }
      .mb-run__head-row .mb-run__title { flex: 1; min-width: 0; }
      .mb-run__head-row .mb-run__icon { margin-left: auto; flex: none; }
      .mb-run__meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }

      /* The state line: the one thing that answers "is this running, or is it on me?".
         Shape (glyph), verb (word) and colour agree, so the state survives a glance, a
         screenshot and a colour-blind reader. */
      .mb-run__state { display: flex; align-items: flex-start; gap: 8px; padding: 8px 12px;
        border-radius: var(--dsw-radius-sm, 6px); font-size: 14px; line-height: 22px;
        border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        background: var(--dsw-alias-card-fill, #fafafa); }
      .mb-run__state-text { min-width: 0; overflow-wrap: anywhere; }
      .mb-run__state-where { font-weight: 600; }
      .mb-run__state--running .mb-run__dot { background: var(--dsw-alias-brand-primary, #2563eb); }
      .mb-run__state--waiting, .mb-run__state--blocked {
        border-left: 3px solid var(--dsw-alias-brand-primary, #2563eb); }
      .mb-run__state--waiting .mb-run__dot { color: var(--dsw-alias-brand-primary, #2563eb); }
      .mb-run__state--finished .mb-run__dot { color: var(--dsw-alias-state-success-primary, #1a7f4b); }
      .mb-run__state--failed .mb-run__dot,
      .mb-run__state--blocked .mb-run__dot,
      .mb-run__state--cancelled .mb-run__dot { color: var(--dsw-alias-state-error-primary, #c0392b); }
      .mb-run__state--finished, .mb-run__state--cancelled { opacity: .72; }
      .mb-run__dot { flex: none; width: 16px; text-align: center; font-size: 13px; line-height: 22px; }
      .mb-run__pill { border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        border-radius: 999px; padding: 0 8px; font-size: 13px; line-height: 22px;
        white-space: nowrap; color: var(--dsw-alias-label-secondary, #5b636e); }
      .mb-run__pill--wait { color: var(--dsw-alias-brand-primary, #2563eb); border-color: currentColor; }

      .mb-run__icon { display: inline-flex; align-items: center; justify-content: center;
        width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: var(--dsw-alias-label-secondary, #5b636e); cursor: pointer; }
      .mb-run__icon:hover:not(:disabled) { background: var(--dsw-alias-card-fill-hover, rgba(0,0,0,.06)); }
      .mb-run__icon:disabled { opacity: .45; cursor: default; }

      /* The route: stages as a sequence. It is a caption under the state line, not a
         second status bar — eight identical pills competed with the one line that
         matters, and the finish line the run is heading for is worth naming. */
      .mb-run__route { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
        font-size: 13px; line-height: 20px;
        color: var(--dsw-alias-label-secondary, #5b636e); }
      .mb-run__step { display: inline-flex; align-items: center; gap: 4px; }
      .mb-run__chip { white-space: nowrap; }
      .mb-run__chip--done { color: var(--dsw-alias-label-secondary, #5b636e); }
      /* A passed gate is a decision, not a stage of work: same tick, so the route reads as
         one row, but a different ink — a decision was somebody's act, and the neutral grey
         every finished stage uses is exactly what this has to be told apart from. */
      .mb-run__chip--mark-decision { color: var(--dsw-alias-brand-primary, #2563eb); }
      .mb-run__chip--mark-decision::before { color: var(--dsw-alias-brand-primary, #2563eb); }
      /* The stage being worked on right now: no tick, so "now" is the absence of a mark
         the eye already learned, plus weight and the primary colour. */
      .mb-run__chip--current { color: var(--dsw-alias-brand-primary, #2563eb); font-weight: 600; }
      .mb-run__chip--ahead { color: var(--dsw-alias-label-primary, inherit); }
      .mb-run__chip--future { color: var(--dsw-alias-label-secondary, #5b636e); opacity: .6; }
      .mb-run__chip--failed { color: var(--dsw-alias-state-error-primary, #c0392b); }
      .mb-run__chip--skipped { opacity: .5; text-decoration: line-through; }
      .mb-run__chip--ahead .mb-run__chip--granted, .mb-run__chip--granted { opacity: .8; }

      /* The gate: the one thing asking for a decision, so it gets the accent edge. */
      .mb-run__gate { background: var(--dsw-alias-card-fill, #fafafa);
        border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        border-left: 3px solid var(--dsw-alias-brand-primary, #2563eb);
        border-radius: var(--dsw-radius-md, 8px); padding: 16px;
        display: flex; flex-direction: column; gap: 12px; }
      .mb-run__gate-title { font-size: 14px; line-height: 22px; font-weight: 600; }
      /* The subject of the decision: a caption over the question, one step below body text
         because it is context, not the ask. Secondary ink, the same one every muted
         statement on this panel uses: as primary text it read as a second heading and
         pushed the question down. */
      .mb-run__subject { font-size: 13px; line-height: 20px; overflow-wrap: anywhere;
        color: var(--dsw-alias-label-secondary, #5b636e); }

      .mb-run__actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      .mb-run__btn { font-family: inherit; font-size: 14px; padding: 0 16px; line-height: 32px;
        min-height: 32px; border-radius: var(--dsw-radius-sm, 6px); cursor: pointer;
        border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, inherit); }
      .mb-run__btn:hover:not(:disabled) { background: var(--dsw-alias-card-fill-hover, rgba(0,0,0,.06)); }
      .mb-run__btn:disabled { opacity: .5; cursor: default; }
      .mb-run__btn--primary { background: var(--dsw-alias-button-primary-fill, #2563eb);
        border-color: transparent; color: #fff; font-weight: 600; }
      .mb-run__btn--primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, #1d4ed8); }
      .mb-run__input { font-family: inherit; font-size: 14px; box-sizing: border-box; width: 100%;
        min-height: 32px; padding: 4px 8px; border-radius: var(--dsw-radius-sm, 6px);
        border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        background: var(--dsw-alias-bg-base, transparent); color: inherit; }
      .mb-run__input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2563eb); outline-offset: 1px; }

      /* Facts: label and value on one line, aligned, never a run-on sentence. */
      /* Whatever an command answered is shown as written: its line breaks are part of it. */
      .mb-run__answer { white-space: pre-wrap; overflow-wrap: anywhere; }
      .mb-run__facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; align-items: baseline; }
      .mb-run__fact-label { color: var(--dsw-alias-label-secondary, #5b636e); white-space: nowrap; }
      .mb-run__fact-value { overflow-wrap: anywhere; }
      .mb-run__code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 13px;
        color: var(--dsw-alias-label-secondary, #5b636e); overflow-wrap: anywhere; }

      .mb-run__section { display: flex; flex-direction: column; gap: 8px; }
      /* A section label is a caption, not a heading that competes with the task title. */
      .mb-run__section-title { font-size: 13px; line-height: 20px; text-transform: uppercase;
        letter-spacing: .04em; color: var(--dsw-alias-label-secondary, #5b636e); }
      /* The collapsed header is a control, so it looks and behaves like one. */
      .mb-run__lessons > summary { cursor: pointer; list-style: none; display: flex; gap: 6px;
        align-items: center; }
      .mb-run__lessons > summary::-webkit-details-marker { display: none; }
      .mb-run__lessons > summary::before { content: '▸'; font-size: 11px; }
      .mb-run__lessons[open] > summary::before { content: '▾'; }
      .mb-run__lessons[open] > summary { margin-bottom: 8px; }
      .mb-run__lessons > summary:hover { color: var(--dsw-alias-label-primary, inherit); }
      /* Lessons are prose, and the panel is narrow: a full paragraph of them dominated
         the screen while half of it was empty to the right. */
      .mb-run__lesson { display: flex; gap: 8px; align-items: baseline;
        font-size: 13px; line-height: 20px; }

      /* What comes after the run: separated by space and a rule, then the list. */
      /* Natural height: the panel scrolls as one column, so a region that grows to fill
         the pane only competes with the content above it. */
      .mb-run__next { display: flex; flex-direction: column; gap: 12px; flex: none;
        padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1)); }
      .mb-run__next-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }

      /* The container the narrow-width rules query at the end of this sheet: a flex column
         ignores container-type unless it is laid out as a block box, so this one is. */
      .mb-run__picker { display: block; flex: none; container-type: inline-size; container-name: mb-run-picker; }
      .mb-run__picker > * + * { margin-top: 12px; }
      /* One scroll for the whole panel, not one per region: a list with its own scrollbar
         inside a scrolling pane makes the wheel change target mid-drag and leaves a strip
         of dead space where the list ends. The list therefore keeps its natural height
         and the panel scrolls past it. */
      .mb-run__backlog { display: flex; flex-direction: column; gap: 16px; flex: none; }
      .mb-run__group { display: flex; flex-direction: column; gap: 2px; }
      .mb-run__group-list { display: flex; flex-direction: column; gap: 2px; }
      /* 40 px tall: a 32 px row was easy to miss, and a miss opened the neighbour. */
      .mb-run__item { display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left;
        padding: 9px 8px; min-height: 40px; border: 1px solid transparent;
        border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: inherit; font-family: inherit; font-size: 14px;
        line-height: 22px; cursor: pointer; }
      .mb-run__item:hover:not(:disabled) { background: var(--dsw-alias-card-fill, rgba(0,0,0,.04)); }
      .mb-run__item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #2563eb); outline-offset: -1px; }
      .mb-run__item:disabled { opacity: .55; cursor: default; }
      .mb-run__item--held { opacity: .65; }
      .mb-run__item--active { background: var(--dsw-alias-card-fill, rgba(0,0,0,.04));
        border-color: var(--dsw-alias-border-l2, rgba(0,0,0,.1)); }
      .mb-run__item-id { flex: none; font-family: ui-monospace, SFMono-Regular, monospace;
        font-size: 13px; color: var(--dsw-alias-label-secondary, #5b636e); min-width: 56px; }
      .mb-run__item-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Gantt: one label column, one track column. The bars share an origin, which is
         what makes "where did the time go" readable at a glance. */
      .mb-run__gantt { display: flex; flex-direction: column; gap: 8px; }
      /* What the chart holds, for the case where it holds almost nothing: a run of a few
         seconds is eight rows of empty track and one visible bar. */
      .mb-run__gsummary { font-size: 13px; line-height: 20px;
        color: var(--dsw-alias-label-secondary, #5b636e); }
      /* The grid columns are set per width at the end of this sheet: a fixed 56px time
         column plus a full-width track leaves the track ~100px in a 320px panel, where
         "where did the time go" cannot be read at all. */
      .mb-run__grow { display: grid; grid-template-columns: minmax(0, 1fr) 56px 1fr; gap: 8px;
        align-items: center; }
      .mb-run__glabel { display: flex; align-items: baseline; gap: 4px; min-width: 0; grid-column: 1 / 2;
        font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, #5b636e); }
      .mb-run__gname { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mb-run__gcount { flex: none; font-size: 12px; opacity: .7; }
      .mb-run__gtrack { grid-column: 3 / 4; position: relative; height: 10px; border-radius: 999px;
        background: var(--dsw-alias-card-fill, rgba(0,0,0,.04)); }
      /* The duration sits in its own column, not pushed by an auto margin: a fractional
         gap made the rhythm drift off the 4px grid. */
      .mb-run__gtime { grid-column: 2 / 3; text-align: right; opacity: .85; white-space: nowrap;
        padding-right: 8px; }
      .mb-run__gbar { position: absolute; top: 0; height: 10px; border-radius: 999px;
        background: var(--dsw-alias-label-secondary, #5b636e); opacity: .45; }
      .mb-run__gbar--open { background: var(--dsw-alias-brand-primary, #2563eb); opacity: 1; }
      .mb-run__gbar--failed { background: var(--dsw-alias-state-error-primary, #c0392b); opacity: .9; }
      .mb-run__gbar--wait { background: repeating-linear-gradient(45deg,
        var(--dsw-alias-label-secondary, #5b636e) 0 4px, transparent 4px 8px); opacity: .55; }
      /* The legend sits under the whole chart, not under the track alone: a fixed
         left margin pushed it 176px in and wrapped it onto three lines in the panel. */
      .mb-run__glegend { display: flex; flex-wrap: wrap; gap: 4px 12px;
        font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #5b636e); }
      .mb-run__gkey { display: inline-flex; align-items: center; gap: 4px; }
      .mb-run__gkey::before { content: ''; width: 10px; height: 8px; border-radius: 999px;
        background: var(--dsw-alias-label-secondary, #5b636e); opacity: .45; }
      .mb-run__gkey--open::before { background: var(--dsw-alias-brand-primary, #2563eb); opacity: 1; }
      .mb-run__gkey--failed::before { background: var(--dsw-alias-state-error-primary, #c0392b); opacity: .9; }
      .mb-run__gkey--wait::before { background: repeating-linear-gradient(45deg,
        var(--dsw-alias-label-secondary, #5b636e) 0 2px, transparent 2px 4px); opacity: .8; }
      .mb-run__gaxis { display: flex; justify-content: space-between;
        font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #5b636e); }

      /* The card of a chosen record: the page recedes, the record is the object. */
      /* The card's id is a label, not a headline: the record's text is what a person
         reads, and the id only has to be recognisable. */
      .mb-run__card-id { font-family: inherit; font-size: 14px; line-height: 22px; font-weight: 600;
        letter-spacing: .01em; }
      .mb-run__card-detail { color: var(--dsw-alias-label-secondary, #5b636e); font-size: 14px;
        line-height: 22px; max-height: 168px; overflow-y: auto; overflow-wrap: anywhere; }

      /* Everything below is a function of the column the panel actually gets. The right
         pane is resizable down to a narrow strip, and the media queries this file used
         to carry asked the WINDOW — "is the window wide" — which says nothing about the
         sidebar. In a 1400px window with the pane narrowed, the track was drawn at 12px
         and the run card and the backlog card ran to the pane's clipped edge, so the
         action buttons at their foot were simply off-screen. */
      @container mb-run-picker (max-width: 380px) {
        .mb-run__card { padding: 12px; }
      }
      @container mb-run-picker (max-width: 320px) {
        .mb-run__card { padding: 12px 8px; }
        .mb-run__grow { grid-template-columns: minmax(0, 1fr) 44px;
          grid-template-areas: "label time" "track track"; row-gap: 4px; }
        .mb-run__glabel { grid-area: label; }
        .mb-run__gtime { grid-area: time; padding-right: 0; }
        .mb-run__gtrack { grid-area: track; }
      }
    `

    /** Attach the stylesheet to the document; returns the disposer that removes it. */
    function attachStyles() {
      const el = document.createElement('style')
      el.textContent = STYLES
      document.head.appendChild(el)
      return () => el.remove()
    }

    function useStyles() {
      useEffect(() => attachStyles(), [])
    }

    /** One stage on the route: the connector belongs to the step, so a wrap keeps it attached. */
    function RouteStep({ stage, first }) {
      // Every stage carries its mark in the markup, not only half of them through CSS: a
      // chip with no glyph read as a blank stage, and a decided gate in the "done" colour
      // read as done work. A gate that was passed is still a decision someone made.
      const mark = stage.kind === 'gate' && stage.state === 'done' ? 'decision' : stage.state
      const MARK = { done: '✓', decision: '✓', current: '▸', failed: '✕', skipped: '—' }
      const stateClass = `mb-run__chip--${stage.state}`
      return h('span', {
        className: first ? 'mb-run__step mb-run__step--first' : 'mb-run__step',
        role: 'listitem', 'data-stage': stage.stage, 'data-state': stage.state,
      },
        h('span', {
          className: `mb-run__chip ${stateClass} mb-run__chip--mark-${mark}`,
          title: stage.attempt && stage.attempt.note ? stage.attempt.note : stageTitle(stage.stage),
        }, MARK[mark] || '○', ' ', stageTitle(stage.stage)))
    }

    /** Where the run stands, as data. Re-read on demand; nothing here is derived by guesswork. */
    function useRun(project, hideFinished) {
      const [state, setState] = useState({ phase: 'loading', data: null, error: null })
      const load = useMemo(() => async () => {
        // Background refreshes keep the current content on screen: flashing a loading
        // line every four seconds would make the panel unusable.
        setState((s) => (s.data ? s : { ...s, phase: 'loading' }))
        try {
          const res = await fetch(`/mb-run/status?project=${encodeURIComponent(project)}${hideFinished ? '&active=1' : ''}`)
          if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
          const data = await res.json()
          // The language the project chose is applied on every read, so the panel switches on the
          // next poll after a save instead of needing a reload — and goes back to the host's
          // dictionary when the choice is `system`.
          useProjectLanguage(data?.settings?.language?.value)
          setState({ phase: 'ready', data, error: null })
        } catch (error) {
          setState({ phase: 'failed', data: null, error: String(error && error.message || error) })
        }
      }, [project, hideFinished])
      useEffect(() => { void load() }, [load])
      // The file is the source of truth and other people and agents write it: the chat
      // agent finishes a stage, another window answers a gate. Poll slowly so the panel
      // is never showing a state that no longer exists.
      // A fingerprint first, a full reload only when it moved: the panel used to poll every 4 s
      // and still showed a finished run long after it ended, because a reload that changed
      // nothing looked exactly like one that was never made.
      useEffect(() => {
        let seen = null
        let wasBlind = false
        let cancelled = false
        const tick = async () => {
          try {
            const res = await fetch('/mb-run/status?project=' + encodeURIComponent(project) + '&version=1')
            if (!res.ok) { void load(); return }
            const { version } = await res.json()
            if (cancelled) return
            // After an outage `seen` is null and the panel may have missed a change while it
            // was blind: reload once to catch up, then remember the version it just fetched.
            const catchingUp = seen === null && wasBlind
            const action = tickAction(seen, version, false)
            if (action === 'reload' || catchingUp) void load()
            seen = version
            wasBlind = false
          } catch {
            // A failed fingerprint must not freeze the panel: forget what it saw, so the next
            // good tick reloads whether or not the version moved during the outage.
            wasBlind = true
            seen = null
            void load()
          }
        }
        void tick()
        const timer = setInterval(tick, 2000)
        return () => { cancelled = true; clearInterval(timer) }
      }, [load, project])
      return { ...state, reload: load }
    }

    function RunPanel({ view, project, onReload }) {
      useStyles()
      const [hideFinished, setHideFinished] = useState(false)
      const { data, phase, reload } = useRun(project, hideFinished)
      const [pending, setPending] = useState('')
      const [answer, setAnswer] = useState(null)
      // An answer belongs to the run it was given for. When the card moves to another run — or a
      // reload lands on one — a stale "Экран снят: …" line must not follow it.
      const shownRunId = data && data.run ? data.run.id : null
      useEffect(() => { setAnswer(null) }, [shownRunId])
      const [comment, setComment] = useState('')

      const run = data && data.found ? data.run : null
      const backlog = data && data.backlog ? data.backlog : []
      const stages = useMemo(() => {
        if (!run) return []
        const byStage = new Map()
        // A route without attempts is still a valid run: the payload may come from an
        // older Host, and a panel that throws blanks the whole tab.
        for (const attempt of run.attempts || []) {
          const prev = byStage.get(attempt.stage)
          if (!prev || attempt.status !== 'started') byStage.set(attempt.stage, attempt)
        }
        return run.route.map((s, i) => {
          const attempt = byStage.get(s.stage)
          // `ahead` marks the next stage; everything past it fades, so the eye finds the
          // present without counting chips.
          let state = i < run.position ? 'done' : i === run.position ? 'current' : i === run.position + 1 ? 'ahead' : 'future'
          // `skipped` on build is the runner's own note that the budget was raised by a person —
          // not "this stage was not needed". Crossing it out read as a missed stage.
          if (attempt && attempt.status === 'skipped' && attempt.stage !== 'build') state = 'skipped'
          if (attempt && attempt.status === 'failed') state = 'failed'
          if (s.stage === 'done') state = run.status === 'finished' ? 'done' : 'ahead'
          const kind = s.stage.startsWith('gate') || s.stage === 'question' ? 'gate' : 'stage'
          return { ...s, state, attempt, kind }
        })
      }, [run])

      const decide = async (choice, argument) => {
        setPending(choice)
        setAnswer(null)
        try {
          const extra = String(argument ?? comment).trim()
          const line = `/mb-gate ${choice}${extra ? ` ${extra}` : ''}`
          const outcome = await view.executeCommand(line)
          // An unknown command means the Host half is older than this panel.
          if (outcome && outcome.kind === 'error' && /usage: \/mb-gate/.test(outcome.text || '')) {
            setAnswer({
              kind: 'error',
              text: T('hostNewer'),
            })
          } else {
            setAnswer(outcome)
          }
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

      // Loading keeps the panel's own frame instead of collapsing to one line, so the
      // surface does not jump when data arrives.
      if (phase === 'loading' && !data) {
        return h('div', { className: 'mb-run' },
          h('div', { className: 'mb-run__faint', role: 'status' }, T('loading')))
      }
      if (phase === 'failed') {
        return h('div', { className: 'mb-run', role: 'alert' },
          h('div', { className: 'mb-run__err' }, T('failedRead', { reason: data || T('error') })),
          h('div', { className: 'mb-run__actions' },
            h('button', { className: 'mb-run__btn', type: 'button', onClick: () => reload() }, T('retry'))))
      }
      if (!data.found) {
        return h(EmptyRun, { view, reload, phase, busy: pending, setBusy: setPending, backlog: data.backlog || [],
          autonomous: Boolean(data.settings?.project?.autonomous), project })
      }

      const gate = run.openGate
      const gateTitle = gate
        ? (gate.kind === 'gate1' ? T('approvePlan')
          : gate.kind === 'gate2' ? T('acceptWork')
            : gate.kind === 'limit' ? T('attemptsUsed')
              : T('answerNeeded'))
        : null

      // How long the whole run took, as the file recorded it: the sum of what the runner
      // measured, not the axis of the chart (which also spans the waiting).
      const totalText = duration(Math.max(0, Date.parse(run.timeline?.updatedAt || run.updatedAt || '')
        - Date.parse(run.timeline?.createdAt || run.createdAt || '')) || 0)
      // One source of truth for "what is happening": the pill row said as much as this
      // line, in the same grey as the mode and the level, and a finished run therefore
      // looked like a running one. The glyph, the verb and the colour say it three ways.
      const verb = gate
        ? (gate.kind === 'limit' ? T('attemptsUsedShort') : T('needsDecision'))
        : run.status === 'finished'
          ? T('finishedAfter', { total: totalText })
          : run.status === 'cancelled'
            ? T('cancelled')
            : run.status === 'blocked'
              ? T('stopped')
              : T('running')
      // Where it stands: a stage that is done has no "now", so the line names the
      // finished thing instead of a stage nobody is on any more.
      const where = run.status === 'finished' || run.status === 'cancelled'
        ? null
        : stageTitle(run.stage)
      const stateKind = gate
        ? (gate.kind === 'limit' ? 'blocked' : 'waiting')
        : run.status === 'finished' ? 'finished'
          : run.status === 'cancelled' ? 'cancelled'
            : run.status === 'blocked' ? 'blocked'
              : run.status === 'waiting' ? 'waiting' : 'running'
      const over = run.status === 'finished' || run.status === 'cancelled'
      const STATE_GLYPH = {
        running: '●', waiting: '⏸', blocked: '✕', finished: '✓', cancelled: '✕',
        // silence: a cancelled run is over; its card says so without a state word
      }
      // How long the stage has been open. Without it a run nobody is advancing looks
      // exactly like a run in progress.
      // Minutes since the current stage opened, by the clock: null when the run is not
      // running or the timestamp is missing.
      const stageIdleMinutes = (() => {
        if (run.status !== 'running' || !run.stageSince) return null
        const minutes = Math.floor((Date.now() - Date.parse(run.stageSince)) / 60000)
        return Number.isFinite(minutes) ? Math.max(0, minutes) : null
      })()
      const stageAge = (() => {
        const minutes = stageIdleMinutes
        if (minutes === null || minutes < 1) return null
        const text = minutes < 60 ? T('min', { n: minutes }) : T('hourmin', { n: Math.floor(minutes / 60), m: minutes % 60 })
        return T('onStage', { text })
      })()

      const canReplay = ['running', 'blocked', 'cancelled'].includes(run.status)
      // What the panel offers at the foot of the run, by state. One list, because the
      // thing that must not happen is a run with no way to move it: while the agent was
      // on a stage the only control was a nudge after five idle minutes, so a stage that
      // had actually finished looked exactly like one still being worked on, with
      // nothing to press. The labels stay neutral on purpose — "Продолжить" under a
      // stage in progress read as "start it", which the panel must not suggest.
      const footer = h('div', { className: 'mb-run__actions mb-run__actions--foot' },
        canReplay && h('button', {
          className: 'mb-run__btn', type: 'button',
          disabled: Boolean(pending), onClick: () => decide('resume'),
          title: run.status === 'running'
            ? T('replayTitle')
            : T('resumeTitle'),
        }, pending === 'resume' ? '…' : T('resume')),
        h('button', {
          className: 'mb-run__btn', type: 'button',
          // A click is an action and says so: silence read as "nothing happened".
          onClick: async () => {
            await reload(); onReload && onReload()
            setAnswer({ kind: 'success', text: T('rereadDone', { time: new Date().toLocaleTimeString(localeTag()) }) })
          },
          disabled: phase === 'loading',
        }, T('reread')),
        // Looking at this very panel from the inside: one screenshot through the desktop
        // portal, kept in the project, so the person and the agent see the same screen.
        h('button', {
          className: 'mb-run__btn', type: 'button', disabled: Boolean(pending),
          title: T('screenshotTitle'),
          onClick: async () => {
            setPending('screen')
            try {
              const res = await fetch(`/mb-run/screen?project=${encodeURIComponent(project)}`)
              // A route this panel knows and the host does not means the two halves are from
              // different versions: say that, instead of a JSON parse failure on an empty 404.
              if (res.status === 404) {
                setAnswer({ kind: 'error', text: T('hostNewerBtn') })
                return
              }
              setAnswer(await readAnswer(res))
            } catch (error) {
              setAnswer({ kind: 'error', text: String((error && error.message) || error) })
            } finally {
              setPending('')
            }
          },
        }, pending === 'screen' ? '…' : T('screenshot')))

      // A gate outranks the run's own status in the cross's label: hiding a card whose
      // gate is open must not read as "nothing to decide any more".
      const closeLabel = gate ? T('hideCardGate') : T('hideCard')
      // While a task is being worked on the list is noise: it appears only once the
      // run is over. It also comes FIRST then — a finished run used to bury "what
      // next" under the timeline, the checks and three paragraphs of lessons, so the
      // screen asked for a decision after the longest stretch of text in the panel.
      const next = over && h('div', { className: 'mb-run__next' },
        h('div', { className: 'mb-run__next-head' },
          h('div', { className: 'mb-run__muted' },
            run.status === 'finished' ? T('finishedNext') : T('cancelledNext'))),
        h(backlog.length > 0 ? BacklogPicker : NewTaskField, {
          view, reload, busy: pending, setBusy: setPending, backlog, comment, setComment,
          // Whether the project runs without gates is what makes a suggestion's gates vanish;
          // the card says so before the press, so it needs the same flag the start line uses.
          autonomous: Boolean(data.settings?.project?.autonomous), project,
        }),
        h('div', { className: 'mb-run__actions' },
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary', type: 'button',
            disabled: Boolean(pending) || (backlog.length === 0 && !comment.trim()),
            onClick: async () => {
              // The name may be the one a finished run already took: running it again is a new
              // record beside the old one, exactly as the item's own "run again" does. Without
              // `--reopen` this path was refused for every task that had ever been run.
              const name = comment.trim()
              await decide('start', name ? `${name} --reopen` : name)
            },
          }, pending === 'start' ? '…' : T('startNewTask'))))
      return h('div', { className: 'mb-run' },
        next,
        h('div', { className: over ? 'mb-run__run mb-run__run--over mb-run__card' : 'mb-run__run' },
        h('div', { className: 'mb-run__head' },
          h('div', { className: 'mb-run__head-row' },
            h('div', { className: 'mb-run__title' }, run.title),
            h('button', {
              className: 'mb-run__icon',
              type: 'button',
              'aria-label': closeLabel,
              title: closeLabel,
              onClick: () => setHideFinished(true),
            }, '✕')),
          h('div', {
            className: `mb-run__state mb-run__state--${stateKind}`,
            role: 'status',
            'data-state': stateKind,
          },
          h('span', { className: 'mb-run__dot', 'aria-hidden': 'true' }, STATE_GLYPH[stateKind] || '●'),
          h('span', { className: 'mb-run__state-text' },
            verb,
            where && h('span', { className: 'mb-run__state-where' }, ' · ', where),
            // How long the stage has been open. Without it a run nobody is advancing
            // looks exactly like a run in progress.
            stageAge && h('span', { className: 'mb-run__muted' }, ' · ', stageAge),
            gate && gate.question && h('div', { className: 'mb-run__muted' }, gate.question))),
          h('div', { className: 'mb-run__meta' },
            h('span', { className: 'mb-run__pill' }, run.mode),
            h('span', { className: 'mb-run__pill' }, T('level', { n: run.level })),
            h('button', {
              className: 'mb-run__icon', type: 'button', title: T('rereloadState'),
              'aria-label': T('rereloadState'),
              onClick: async () => {
                await reload()
                setAnswer({ kind: 'success', text: T('rereadDone', { time: new Date().toLocaleTimeString(localeTag()) }) })
              },
              disabled: phase === 'loading',
            }, '⟳'))),

        // The timeline needs intervals; a run created moments ago has none worth drawing.
        (run.timeline?.spans?.length ?? 0) > 0 && h(RunTimeline, { run }),
        h('div', { className: 'mb-run__route', role: 'list', 'aria-label': T('routeLabel') },
          stages.filter((s) => s.stage !== 'done').map((s, i) => h(RouteStep, { key: s.stage, stage: s, first: i === 0 }))),

        // The next stage, which the person would otherwise have to go and find in the chat.
        // It starts nothing by itself: it wakes the agent with that stage named, and when the
        // next step is a gate the agent is told to ask, not to decide.
        !gate && run.next && h('div', { className: 'mb-run__actions' },
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary', type: 'button',
            disabled: Boolean(pending), onClick: () => decide('continue'),
          }, pending === 'continue' ? '…' : T('continueTo', { stage: run.nextTitle || run.next }))),

        // A running stage needs no button to start it: the agent is already on it. But
        // the run file cannot say whether the agent is still alive — it is only written
        // when a stage changes — so a stage open longer than a turn would take offers a
        // quiet second chance, not a second start.
        !gate && run.status === 'running' && stageIdleMinutes !== null &&
          stageIdleMinutes >= 5 && h('div', { className: 'mb-run__actions' },
            h('button', {
              className: 'mb-run__btn', type: 'button',
              disabled: Boolean(pending), onClick: () => decide('resume'),
            }, pending === 'resume' ? '…' : T('remindAgent')),
            // A run whose agent stopped mid-stage keeps blocking every new start: the runner
            // refuses while a run is open, and nothing in the panel could close one. The file
            // stays as the record of what happened — it is closed, not deleted.
            h('button', {
              className: 'mb-run__btn', type: 'button',
              disabled: Boolean(pending), title: T('closeRunTitle'),
              onClick: () => decide('finish'),
            }, pending === 'finish' ? '…' : T('closeRun')),
            h('span', { className: 'mb-run__faint' },
              T('stageIdle', { n: stageIdleMinutes }))),

        gate && h('div', { className: 'mb-run__gate', role: 'group', 'aria-label': gateTitle, 'data-mb-run-gate': 'true' },
          h('div', { className: 'mb-run__gate-head' }, h('div', { className: 'mb-run__gate-title' }, gateTitle)),
          // What is being decided, above the question. The question names the act
          // ("the plan" — approve it); a person still has to remember what is in that
          // plan or what the work proved. At an acceptance gate the evidence was the last
          // thing below the card, so the screen asked for a decision it did not let
          // anyone make informed. One line, and none for a question — there the question
          // is the subject.
          gate.kind !== 'question' && h('div', { className: 'mb-run__subject' },
            gateSubject(run)),
          gate.question && h('div', { className: 'mb-run__muted' }, gate.question),
          gate.kind === 'question'
            ? h('div', { className: 'mb-run__faint' },
              T('questionFreeText'))
            : h(React.Fragment, null,
              h('input', {
                className: 'mb-run__input', type: 'text', value: comment,
                placeholder: T('decisionComment'),
                onChange: (e) => setComment(e.target.value),
              }),
              h('div', { className: 'mb-run__actions' },
                // The attempt limit is not an acceptance: "Утвердить" there asks a person
                // to agree to something the label does not name.
                h('button', {
                  className: 'mb-run__btn mb-run__btn--primary', type: 'button',
                  disabled: Boolean(pending), onClick: () => decide('approve'),
                }, pending === 'approve' ? '…' : approveLabel(gate.kind)),
                h('button', {
                  className: 'mb-run__btn', type: 'button',
                  disabled: Boolean(pending), onClick: () => decide('reject'),
                }, pending === 'reject' ? '…' : (gate.kind === 'limit' ? T('noStop') : T('toRework'))),
              gate.kind === 'limit' && h('div', { className: 'mb-run__faint' },
                T('limitExplain'))))),
        // The command's answer is raw runner output: one paragraph said gate2 → approve … and
        // then, in the same run-on sentence, "Агент получил задачу и начинает стадию". It is
        // two facts and it reads as two lines; pre-wrapped text keeps them apart.
        answer && h('div', {
          className: answer.kind === 'error' ? 'mb-run__err mb-run__answer' : 'mb-run__muted mb-run__answer',
        }, answer.text),

        (run.checks || run.review) && h('div', { className: 'mb-run__facts' },
          run.checks && h(React.Fragment, null,
            h('span', { className: 'mb-run__fact-label' }, T('checks')),
            h('span', { className: 'mb-run__fact-value' },
              h('span', { className: run.checks.passed ? 'mb-run__ok' : 'mb-run__bad' },
                run.checks.passed ? T('passed') : T('failed')),
              // A stated result is not a measured one: name it, so nobody reads a reported
              // check as a run the runner watched. A manual report is named as such — it
              // is a declaration that the check could not be wrapped, not a hidden pass.
              run.checks.source === 'reported' && h('span', { className: 'mb-run__faint' },
                run.checks.manual ? T('reportedByHand') : T('reportedNotRun')),
              // The command is a path, not a sentence: on its own line it stops breaking
              // mid-token against the verdict in a narrow column.
              h('div', { className: 'mb-run__code' }, run.checks.command))),
          run.review && h(React.Fragment, null,
            h('span', { className: 'mb-run__fact-label' }, T('review')),
            h('span', { className: 'mb-run__fact-value' },
              run.review.verdict === 'approved'
                ? h('span', { className: 'mb-run__ok' }, T('accepted'))
                : h('span', { className: 'mb-run__bad' }, T('notAccepted', { n: run.review.blocking })),
              run.review.notes > 0 && h('span', { className: 'mb-run__faint' }, ' · ' + T('notesCount', { n: run.review.notes })),
              // The round matters: a verdict from round 1 is history once round 2
              // approved the work, and saying "не принято" without it misleads.
              h('span', { className: 'mb-run__faint' },
                ' · ' + (run.review.round === 1 ? T('round1') : T('lastOfRounds', { n: run.review.round }))),
              run.review.by === 'self' && h('span', { className: 'mb-run__faint' }, ' · ' + T('selfReview'))))),

        // The decision a gate asked for: who took it, when, and what they chose. Without it the
        // card says "принято" and nothing about the person who decided (FI-003).
        run.timeline?.decisions?.[0] && h('div', { className: 'mb-run__facts' },
          h('span', { className: 'mb-run__fact-label' }, T('decision')),
          h('span', { className: 'mb-run__fact-value' },
            h('span', null, decisionLabel(run.timeline.decisions[0].choice)),
            h('span', { className: 'mb-run__faint' },
              ` · ${byLabel(run.timeline.decisions[0].by)}, ${when(run.timeline.decisions[0].at)}`))),

        // What the finished task left behind. Without it the only trace of the work is the
        // run file itself; the reflection and the archive are the result a person can open.
        run.artifacts && h('div', { className: 'mb-run__facts' },
          run.artifacts.reflection && h(React.Fragment, null,
            h('span', { className: 'mb-run__fact-label' }, T('reflection')),
            h('span', { className: 'mb-run__fact-value' },
              h('span', { className: 'mb-run__code' }, run.artifacts.reflection))),
          run.artifacts.archive && h(React.Fragment, null,
            h('span', { className: 'mb-run__fact-label' }, T('archive')),
            h('span', { className: 'mb-run__fact-value' },
              h('span', { className: 'mb-run__code' }, run.artifacts.archive)))),

        // Lessons are the longest text on a finished card, and the question a reader has at
        // that point is "what next" — so they open on demand and say how many are behind the
        // toggle.
        run.lessons.length > 0 && h('details', { className: 'mb-run__section mb-run__lessons' },
          h('summary', { className: 'mb-run__section-title' },
            T('lessons', { n: run.lessons.length })),
          run.lessons.map((lesson, i) => h('div', { key: i, className: 'mb-run__lesson' },
            h('span', null, lesson)))),
        footer,
        ),
        data.problems && data.problems.length > 0 && h('div', { className: 'mb-run__err' }, data.problems.join('; ')),
      )
    }

    /** The no-backlog case: a title is all a new task needs. */
    function NewTaskField({ comment, setComment }) {
      return h('input', {
        className: 'mb-run__input',
        type: 'text',
        value: comment,
        placeholder: T('newTaskTitle'),
        onChange: (e) => setComment(e.target.value),
      })
    }

    /**
     * Turn the recorded attempts into one interval per stage.
     *
     * The file records when each attempt opened and when it closed. An attempt that
     * never closed (the run is on it, or the agent stopped) ends at the last write, so
     * the bar shows what happened rather than a guess: a long grey block is a stage
     * nobody moved.
     */
    function stageIntervals(run) {
      const timeline = run.timeline || { spans: [], createdAt: run.createdAt, updatedAt: run.updatedAt }
      const order = (run.route || []).map((s) => s.stage)
      const byStage = new Map()
      for (const span of timeline.spans || []) {
        const at = Date.parse(span.at)
        if (!Number.isFinite(at)) continue
        if (!byStage.has(span.stage)) byStage.set(span.stage, [])
        byStage.get(span.stage).push({ ...span, at })
      }
      const endOfRun = Date.parse(timeline.updatedAt || timeline.createdAt) || Date.now()
      const out = []
      for (const [stage, spans] of byStage) {
        spans.sort((a, b) => a.at - b.at)
        // Segments are drawn for what is known: a closed attempt owns exactly the
        // duration the runner measured, and an attempt that opened without closing
        // runs to the last write. A closed attempt with no measurement is known to
        // exist but not its length — it is counted, and the row says so.
        const segments = []
        let unmeasured = 0
        for (let i = 0; i < spans.length; i++) {
          const span = spans[i]
          if (span.status === 'started') {
            const next = spans[i + 1]
            const end = next ? next.at : endOfRun
            if (end > span.at) segments.push({ start: span.at, end, status: 'open' })
            continue
          }
          if (typeof span.ms === 'number' && span.ms > 0) {
            segments.push({ start: span.at, end: span.at + span.ms, status: span.status })
          } else {
            // A closed attempt whose duration the runner did not write. A bar here was
            // the minimum-width sliver at 0.6 %: eight rows of "0 с" with a tick, which
            // read as an empty chart. The row keeps its time column saying "—" instead.
            unmeasured++
          }
        }
        // STAGE TIME IS NOT THE SUM OF ITS BARS. An open attempt's bar runs to the end
        // of the file, and adding that to the closed ones counted the time twice; the
        // measured durations are the only honest total.
        const measured = spans.reduce((n, s) => n + (typeof s.ms === 'number' && s.ms > 0 ? s.ms : 0), 0)
        const spanStart = segments.length ? Math.min(...segments.map((s) => s.start)) : spans[0].at
        const spanEnd = Math.max(
          segments.length ? Math.max(...segments.map((s) => s.end)) : spans[0].at,
          spanStart,
        )
        out.push({
          stage,
          index: order.indexOf(stage),
          start: spanStart,
          end: spanEnd,
          segments,
          totalMs: measured,
          unmeasured,
          attempts: Math.max(1, spans.filter((s) => s.status !== 'started').length),
          failed: spans.filter((s) => s.status === 'failed').length,
          open: segments.some((s) => s.status === 'open'),
        })
      }
      // A stage the route does not know still happened; it sorts after the known ones
      // rather than above them.
      out.sort((a, b) => (a.index < 0 ? order.length : a.index) - (b.index < 0 ? order.length : b.index))
      return out
    }

    /**
     * The primary action's own name. One function, because the buttons and the sentence
     * under them used to disagree: at the attempt limit the label said "Утвердить" while
     * the line beneath explained that this grants another implementation attempt.
     */
    function approveLabel(kind) {
      if (kind === 'gate1') return T('approvePlanBtn')
      if (kind === 'gate2') return T('acceptWorkBtn')
      if (kind === 'limit') return T('grantAttempt')
      return T('approve')
    }

    /**
     * What is being decided, in one line, from what the run file actually holds.
     *
     * The question above it names the act and no more, so a person had to remember the
     * plan or scroll past the decision down to the evidence. This is not a summary of the
     * work — the panel cannot judge the work — it is the facts a decision needs and the
     * run already recorded: that the plan was written, and what the work proved. A
     * missing fact says it is missing: at an acceptance gate that is itself the reason
     * not to accept.
     */
    function gateSubject(run) {
      const kind = run.openGate && run.openGate.kind
      if (kind === 'gate2') {
        const checks = run.checks
        const review = run.review
        // Checks first is the wrong order: a green check run followed by a review that
        // says no reads as "passed" — the question is "accept the work?", and the fact
        // that answers it must come first. So the disqualifying side leads.
        const checkSays = !checks ? T('notRecorded')
          : !checks.passed ? T('failed')
            : checks.source === 'reported' ? T('declared') : T('passed')
        const reviewSays = !review ? T('notRun')
          : review.verdict === 'approved' ? T('acceptedNotes', { n: review.notes || 0 })
            : T('notAccepted', { n: review.blocking })
        // An agent's own review is not an independent one, and the line never presents it
        // as such.
        const self = review && review.by === 'self' ? T('selfReviewSuffix') : ''
        const reviewBad = !review || review.verdict !== 'approved'
        const checkPhrase = T('checksPhrase', { says: checkSays })
        const reviewPhrase = T('reviewPhrase', { says: reviewSays, self })
        // Whichever side argues against approving leads; with both good, the checks do.
        if (reviewBad) return `${reviewPhrase} · ${checkPhrase}`
        return `${checkPhrase} · ${reviewPhrase}`
      }
      if (kind === 'gate1') {
        const done = (run.timeline && run.timeline.spans) || []
        return done.some((span) => span.stage === 'plan' && span.status === 'done')
          ? T('planWritten')
          : T('planMissing')
      }
      return null
    }

    /**
     * Turn a host answer into what the panel says. A 404 for a route this panel knows means
     * the two halves are from different versions — the host started before the route existed.
     * Saying that is the whole point: the raw alternative was a JSON parse error.
     */
    async function readAnswer(res) {
      if (res.status === 404) {
        return { kind: 'error', text: T('hostNewerBtn') }
      }
      const body = await res.json()
      return { kind: body.ok ? 'success' : 'error', text: body.ok ? T('screenshotDone', { path: body.after }) : body.error }
    }

    /** The choice a gate recorded, in the words the buttons use. */
    function decisionLabel(choice) {
      return { approve: T('approved'), reject: T('toReworkPast'), continue: T('continued'),
        stop: T('stoppedPast') }[choice] || String(choice)
    }

    /** Who took the decision: a person, an agent speaking for one, or an unattended run. */
    function byLabel(by) {
      return { user: T('byUser'), agent: T('byAgent'), autopilot: T('autopilot')
      }[by] || (by ? String(by) : T('byUnknown'))
    }

    /** A stored timestamp as a person reads it: today shows only the time. */
    function when(iso) {
      const at = Date.parse(iso)
      if (!Number.isFinite(at)) return String(iso || '')
      const d = new Date(at)
      const today = new Date()
      const sameDay = d.toDateString() === today.toDateString()
      return sameDay ? d.toLocaleTimeString(localeTag(), { hour: '2-digit', minute: '2-digit' })
        : d.toLocaleString(localeTag(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    }

    /**
     * What one fingerprint tick should do: `reload`, `wait`, or forget what was seen.
     *
     * Extracted from the effect so it can be tested — an effect never runs under server
     * rendering, and the panel's own refresh had no test at all until review asked for one.
     */
    function tickAction(previous, current, failed) {
      if (failed) return 'reload'          // a blind panel is worse than a busy one
      if (previous === null) return 'remember'
      return previous === current ? 'wait' : 'reload'
    }

    /** The two dictionaries the panel ships; `apply` picks one by locale, English first. */
    const EN = {
      settingsTitle: 'Memory Bank',
      settingsIntro: 'Where a Memory Bank task stands, and which language it speaks. The values below come from this project and the harness.',
      settingsLocale: 'Working language',
      settingsLocaleFromHarness: 'Following DSH. A choice here is saved in this project.',
      settingsLocaleFromProject: 'Set for this project, saved in memory-bank/workflow.md.',
      settingsLocaleFromPlugin: 'Set in the plugin configuration, which outranks this project. Change it there; the buttons below cannot override it.',
      settingsLocale_system: 'Follow DSH',
      settingsLocale_ru: 'Русский',
      settingsLocale_en: 'English',
      settingsSaved: 'Saved.',
      settingsSaveFailed: 'Could not save',
      settingsModels: 'Role models',
      settingsModelsFrom: 'Read from memory-bank/workflow.md of this project. An empty value means the harness model.',
      settingsAnalyzer: 'Task analysis',
      settingsPlanner: 'Plan',
      settingsReviewer: 'Review',
      settingsEmpty: 'harness model',
      settingsSuggest: 'Suggest the mode and level for a new task',
      settingsSuggestHint: 'Off by default: while it is off the model is never called. The suggestion is offered, never applied on its own.',
      settingsUnavailable: 'This page needs the plugin host to be running; the values are not available right now.',
      loading: 'Reading the run state…',
      failedRead: 'Could not read the run: {reason}',
      error: 'unknown error',
      retry: 'Retry',
      hostNewer: 'The panel is newer than the plugin host — restart DSH to make the command work.',
      hostNewerBtn: 'The panel is newer than the plugin host — restart DSH to make this button work.',
      approvePlan: 'Approve the plan',
      acceptWork: 'Accept the work',
      attemptsUsed: 'Attempts used up',
      answerNeeded: 'Answer needed',
      attemptsUsedShort: 'attempts used up',
      needsDecision: 'your decision is needed',
      finishedAfter: 'finished in {total}',
      cancelled: 'cancelled',
      stopped: 'halted',
      running: 'running',
      sec: '{n} sec',
      min: '{n} min',
      hourmin: '{n} h {m} min',
      onStage: 'on stage {text}',
      resume: 'Resume stage',
      replayTitle: 'Re-run the current stage — if the agent stopped answering in the chat',
      resumeTitle: 'Continue the run from where it stopped',
      reread: '⟳ Reread',
      rereadDone: 'Reread: {time}',
      screenshotTitle: 'Capture the screen to verify the panel',
      screenshot: 'Capture screen',
      screenshotDone: 'Captured: {path}',
      hideCard: 'Hide this run card',
      hideCardGate: 'Hide this run card — the gate stays open',
      finishedNext: 'Task finished — what next.',
      cancelledNext: 'Run cancelled — what next.',
      startNewTask: 'Start a new task',
      level: 'level {n}',
      rereloadState: 'Reread the state',
      routeLabel: 'Run route',
      continueTo: 'Continue → {stage}',
      remindAgent: 'Agent is not answering — remind',
      stageIdle: 'stage open {n} min; press only if the chat has no answer',
      closeRun: 'Close the run',
      closeRunTitle: 'Close a run whose agent stopped: the record is kept, and a new task can start again',
      questionFreeText: 'This is a free-text question — answer it in the chat.',
      decisionComment: 'Comment on the decision (optional)',
      approve: 'Approve',
      noStop: 'No, stop',
      toRework: 'Back to work',
      limitExplain: 'Continuing grants one more implementation attempt.',
      agentStarted: 'The agent received the task and is starting the stage.',
      checks: 'Checks',
      passed: 'passed',
      failed: 'failed',
      reportedNotRun: 'not run — the result was declared',
      reportedByHand: 'by hand — declared unwrappable',
      review: 'Review',
      accepted: 'accepted',
      notAccepted: 'not accepted: {n} blocking',
      notesCount: '{n} notes',
      round1: 'round 1',
      lastOfRounds: 'last of {n} rounds',
      selfReview: 'self-check, not independent',
      decision: 'Decision',
      reflection: 'Reflection',
      archive: 'Archive',
      lessons: 'Lessons from this task · {n}',
      newTaskTitle: 'New task title',
      approvePlanBtn: 'Approve the plan',
      acceptWorkBtn: 'Accept the work',
      grantAttempt: 'Grant another attempt',
      notRecorded: 'not recorded',
      declared: 'declared',
      notRun: 'not run',
      acceptedNotes: 'accepted, {n} notes',
      selfReviewSuffix: ', self-check',
      checksPhrase: 'checks {says}',
      reviewPhrase: 'review {says}{self}',
      planWritten: 'The plan is written to the task file: phases, files and acceptance checks.',
      planMissing: 'The plan is not written to the task file yet — its text is in the chat.',
      approved: 'approved',
      toReworkPast: 'back to work',
      continued: 'continued',
      stoppedPast: 'stopped',
      byUser: 'person decided',
      byAgent: 'agent decided',
      autopilot: 'autopilot',
      byUnknown: 'who decided — not recorded',
      failedAttempt: '(failed attempt)',
      runningAttempt: '(running)',
      waitForDecision: 'Waiting for a person: {dur}',
      total: 'Total {dur}',
      failure: 'failure',
      stageVan: 'Refinement',
      stagePlan: 'Plan',
      stageCreative: 'Design decisions',
      stageGate1: 'Plan approval',
      stageBuild: 'Implementation',
      stageChecks: 'Checks',
      stageReview: 'Review',
      stageGate2: 'Acceptance',
      stageReflect: 'Retrospective',
      stageArchive: 'Archive',
      stageDone: 'Done',
      stageLegend: 'stage',
      stage: 'stage',
      stages: 'stages',
      stageFew: 'stages',
      runningNow: 'running now',
      awaitingDecision: 'awaiting decision',
      oneStageTime: 'One stage with time',
      allStagesTime: 'All {n} {noun} with time',
      drawnOfStages: '{drawn} of {n} stages with time',
      noTime: '{n} without time',
      timelineLabel: 'Run timeline',
      heldRow: 'Held — starts only on your request',
      runDone: 'completed',
      runActive: 'running',
      runStateTitle: 'Run {state} — «Again» starts a new one',
      held: 'on hold',
      backlogCount: 'Backlog · {n} {noun}',
      itemOne: 'item',
      itemFew: 'items',
      itemMany: 'items',
      searchPlaceholder: 'Search by ID or text',
      taskLabel: 'Task {id}',
      closeCard: 'Close the card',
      close: 'Close',
      heldCard: 'On hold: work starts only on your decision.',
      whatsThis: 'What is this task?',
      suggest: 'Suggest the mode and level',
      suggestAgain: 'Ask again',
      suggested: 'Suggested',
      suggestStart: 'Start with these',
      suggestDismiss: 'Hide the suggestion',
      suggestGatesLost: 'The project runs without gates, so this mode would start without {gates} — that is the autonomy setting, not the suggestion.',
      toWork: 'Start work',
      againTitle: 'Start again, keeping the previous run record',
      again: 'Again',
      showRunning: 'Show the running run',
      orNewTask: '…or a new task, without an ID',
      shortTaskTitle: 'Short task title (optional)',
      startTask: 'Start task',
      noSession: 'Open a conversation — the panel shows the run state of that conversation’s project.',
      noRun: 'There is no active run in this project. Start a task with mb-go (or mb-van) and its route appears here.',
      tabGuide: 'The run route, its checks, review and gate decisions',
      commandFailed: 'command failed',
      noAnswer: 'no answer',
      openTimeline: 'Open the run timeline in the right panel',
      needsDecisionSuffix: ' — a decision is needed',
      pluralStage: '{noun}',
    }

    const RU = {
      settingsTitle: 'Memory Bank',
      settingsIntro: 'Где стоит задача Memory Bank и на каком языке она говорит. Значения ниже берутся из этого проекта и харнесса.',
      settingsLocale: 'Рабочий язык',
      settingsLocaleFromHarness: 'Как в DSH. Выбор здесь сохраняется в этом проекте.',
      settingsLocaleFromProject: 'Задан для этого проекта, сохранён в memory-bank/workflow.md.',
      settingsLocaleFromPlugin: 'Задан в настройках плагина, они важнее этого проекта. Меняется там; кнопки ниже его не перекроют.',
      settingsLocale_system: 'Как в DSH',
      settingsLocale_ru: 'Русский',
      settingsLocale_en: 'English',
      settingsSaved: 'Сохранено.',
      settingsSaveFailed: 'Не удалось сохранить',
      settingsModels: 'Модели ролей',
      settingsModelsFrom: 'Читаются из memory-bank/workflow.md этого проекта. Пустое значение означает модель харнесса.',
      settingsAnalyzer: 'Анализ задачи',
      settingsPlanner: 'План',
      settingsReviewer: 'Ревью',
      settingsEmpty: 'модель харнесса',
      settingsSuggest: 'Подсказывать режим и уровень для новой задачи',
      settingsSuggestHint: 'По умолчанию выключено: пока выключено, модель не вызывается. Подсказка предлагается, но никогда не применяется сама.',
      settingsUnavailable: 'Для этой страницы нужен работающий хост плагина; сейчас значений нет.',
      loading: 'Читаю состояние прогона…',
      failedRead: 'Не удалось прочитать прогон: {reason}',
      error: 'ошибка',
      retry: 'Повторить',
      hostNewer: 'Панель новее серверной части плагина — перезапустите DSH, чтобы команда заработала.',
      hostNewerBtn: 'Панель новее серверной части плагина — перезапустите DSH, чтобы кнопка заработала.',
      approvePlan: 'Нужно утвердить план',
      acceptWork: 'Нужно принять работу',
      attemptsUsed: 'Попытки исчерпаны',
      answerNeeded: 'Нужен ответ',
      attemptsUsedShort: 'попытки исчерпаны',
      needsDecision: 'нужно ваше решение',
      finishedAfter: 'завершена за {total}',
      cancelled: 'отменена',
      stopped: 'остановлена',
      running: 'идёт',
      sec: '{n} с',
      min: '{n} мин',
      hourmin: '{n} ч {m} мин',
      onStage: 'на стадии {text}',
      resume: 'Возобновить стадию',
      replayTitle: 'Повторить текущую стадию — если агент в чате уже не отвечает',
      resumeTitle: 'Продолжить прогон с того места, где он остановился',
      reread: '⟳ Перечитать',
      rereadDone: 'Перечитано: {time}',
      screenshotTitle: 'Снять экран для проверки панели',
      screenshot: 'Снять экран',
      screenshotDone: 'Экран снят: {path}',
      hideCard: 'Скрыть карточку прогона',
      hideCardGate: 'Скрыть карточку прогона — гейт останется открытым',
      finishedNext: 'Задача завершена — вот что дальше.',
      cancelledNext: 'Прогон отменён — вот что дальше.',
      startNewTask: 'Начать новую задачу',
      level: 'уровень {n}',
      rereloadState: 'Перечитать состояние',
      routeLabel: 'Маршрут прогона',
      continueTo: 'Продолжить → {stage}',
      remindAgent: 'Агент не отвечает — напомнить',
      stageIdle: 'стадия открыта {n} мин; нажмите, только если ответа в чате нет',
      closeRun: 'Закрыть прогон',
      closeRunTitle: 'Закрыть прогон, агент которого остановился: запись сохранится, и новую задачу снова можно начать',
      questionFreeText: 'Это вопрос свободным текстом — ответьте в чате.',
      decisionComment: 'Комментарий к решению (необязательно)',
      approve: 'Утвердить',
      noStop: 'Не надо, остановить',
      toRework: 'На доработку',
      limitExplain: 'Продолжить — значит дать ещё одну попытку реализации.',
      agentStarted: 'Агент получил задачу и начинает стадию',
      checks: 'Проверки',
      passed: 'пройдены',
      failed: 'упали',
      reportedNotRun: 'не запускались, результат заявлен',
      reportedByHand: 'руками — объявлено непроверяемым автоматически',
      review: 'Ревью',
      accepted: 'принято',
      notAccepted: 'не принято: {n} блокирующих',
      notesCount: 'замечаний {n}',
      round1: 'круг 1',
      lastOfRounds: 'последний из {n} кругов',
      selfReview: 'самопроверка, не независимая',
      decision: 'Решение',
      reflection: 'Рефлексия',
      archive: 'Архив',
      lessons: 'Уроки этой задачи · {n}',
      newTaskTitle: 'Название новой задачи',
      approvePlanBtn: 'Утвердить план',
      acceptWorkBtn: 'Принять работу',
      grantAttempt: 'Дать ещё попытку',
      notRecorded: 'не записаны',
      declared: 'заявлены',
      notRun: 'не проведено',
      acceptedNotes: 'принято, замечаний {n}',
      selfReviewSuffix: ', самопроверка',
      checksPhrase: 'проверки {says}',
      reviewPhrase: 'ревью {says}{self}',
      planWritten: 'План записан в файле задачи: фазы, файлы и критерии проверки.',
      planMissing: 'План ещё не записан в файле задачи — его текст есть в чате.',
      approved: 'утверждено',
      toReworkPast: 'на доработку',
      continued: 'продолжено',
      stoppedPast: 'остановлено',
      byUser: 'решение человека',
      byAgent: 'решение агента',
      autopilot: 'автопилот',
      byUnknown: 'кто решил — не записано',
      failedAttempt: '(неудачная попытка)',
      runningAttempt: '(идёт)',
      waitForDecision: 'Ожидание решения человека: {dur}',
      total: 'Всего {dur}',
      failure: 'неудача',
      stageVan: 'Уточнение',
      stagePlan: 'План',
      stageCreative: 'Дизайн-решения',
      stageGate1: 'Утверждение плана',
      stageBuild: 'Реализация',
      stageChecks: 'Проверки',
      stageReview: 'Ревью',
      stageGate2: 'Приёмка',
      stageReflect: 'Ретроспектива',
      stageArchive: 'Архив',
      stageDone: 'Готово',
      stageLegend: 'стадия',
      stage: 'стадия',
      stages: 'стадии',
      stageFew: 'стадий',
      runningNow: 'идёт сейчас',
      awaitingDecision: 'ожидание решения',
      oneStageTime: 'Одна стадия',
      allStagesTime: 'Все {n} {noun}',
      drawnOfStages: '{drawn} из {n} стадий',
      noTime: '{n} без времени',
      timelineLabel: 'Таймлайн прогона',
      heldRow: 'Пункт на паузе — начнётся только по вашему запросу',
      runDone: 'завершён',
      runActive: 'идёт',
      runStateTitle: 'Прогон {state} — «Ещё раз» начнёт новый',
      held: 'на паузе',
      backlogCount: 'Бэклог · {n} {noun}',
      itemOne: 'пункт',
      itemFew: 'пункта',
      itemMany: 'пунктов',
      searchPlaceholder: 'Найти по ID или по тексту',
      taskLabel: 'Задача {id}',
      closeCard: 'Закрыть карточку',
      close: 'Закрыть',
      heldCard: 'Пункт на паузе: работа начнётся только по вашему решению.',
      whatsThis: 'Что это за задача?',
      suggest: 'Подсказать режим и уровень',
      suggestAgain: 'Спросить ещё раз',
      suggested: 'Подсказано',
      suggestStart: 'Начать с этим',
      suggestDismiss: 'Скрыть подсказку',
      suggestGatesLost: 'Проект работает без гейтов, поэтому этот режим начнётся без {gates} — так настроена автономность, а не подсказка.',
      toWork: 'В работу',
      againTitle: 'Начать заново, сохранив прежнюю запись прогона',
      again: 'Ещё раз',
      showRunning: 'Показать идущий прогон',
      orNewTask: '…или новая задача, без ID',
      shortTaskTitle: 'Короткое название задачи (необязательно)',
      startTask: 'Начать задачу',
      noSession: 'Открой разговор — панель покажет состояние прогона проекта этого разговора.',
      noRun: 'В этом проекте нет активного прогона. Начни задачу командой mb-go (или mb-van) — и здесь появится её маршрут.',
      tabGuide: 'Маршрут прогона, проверки, ревью и решения на гейтах',
      commandFailed: 'команда не выполнена',
      noAnswer: 'нет ответа',
      openTimeline: 'Открыть таймлайн прогона в панели справа',
      needsDecisionSuffix: ' — нужно решение',
      pluralStage: '{noun}',
    }

    /** The dictionary the translator currently uses; English until `apply` binds a locale. */
    let activeDict = EN

    /**
     * The language this project chose for the panel, or null to follow the host.
     *
     * A per-project choice has to be applied here rather than through `ctx.locale.setLocale`: that
     * one switches the WHOLE harness, and changing every other panel's language to satisfy one
     * project's setting is not what the setting means. This keeps the host's dictionary as the
     * fallback and only overrides the two names it actually ships.
     */
    let projectDict = null

    /** Point the translator at a project language (`ru`, `en`) or back at the host (`null`). */
    function useProjectLanguage(language) {
      projectDict = language === 'ru' ? RU : language === 'en' ? EN : null
    }

    /** The panel translator. `apply` puts the host's `ctx.locale.bind(NS)` into `activeDict`. */
    let T = (key, params) => {
      // A project choice outranks the host binding; without one the host decides, as before.
      if (projectDict) return interpolate(projectDict[key] ?? key, params)
      if (typeof activeDict === 'function') return activeDict(key, params)
      return interpolate((activeDict || EN)[key] ?? key, params)
    }

    /** Replace {name} placeholders with the given values; leave unknown ones intact. */
    function interpolate(template, params) {
      if (!params) return template
      return String(template).replace(/\{(\w+)\}/g, (whole, name) =>
        (name in params) ? String(params[name]) : whole)
    }


    /** Russian plural: 1 стадия, 2 стадии, 5 стадий. The summary counts stages with these. */
    function plural(n, one, few, many) {
      const mod10 = n % 10
      const mod100 = n % 100
      if (mod10 === 1 && mod100 !== 11) return one
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
      return many
    }

    /** The stage's own name in the active locale, from its key (never the Host's label). */
    const STAGE_KEY = {
      van: 'stageVan', plan: 'stagePlan', creative: 'stageCreative', gate1: 'stageGate1',
      build: 'stageBuild', checks: 'stageChecks', review: 'stageReview', gate2: 'stageGate2',
      reflect: 'stageReflect', archive: 'stageArchive', done: 'stageDone',
    }
    function stageTitle(stage) {
      const key = STAGE_KEY[stage]
      return key ? T(key) : String(stage || '')
    }

    /** A compact duration: 40 с, 3 мин, 1 ч 12 мин. */
    function duration(ms) {
      const seconds = Math.max(0, Math.round(ms / 1000))
      if (seconds < 60) return T('sec', { n: seconds })
      const minutes = Math.round(seconds / 60)
      if (minutes < 60) return T('min', { n: minutes })
      return T('hourmin', { n: Math.floor(minutes / 60), m: minutes % 60 })
    }

    /** The BCP-47 tag for the active locale, so time formats follow the panel's language. */
    function localeTag() {
      // The same precedence the translator uses: a project choice first, then the host. Reading
      // `activeDict` directly compared a bind function with the RU table, which was never equal,
      // so a Russian panel formatted its dates in English.
      if (projectDict === RU) return 'ru-RU'
      if (projectDict === EN) return 'en-GB'
      return activeDict === RU ? 'ru-RU' : 'en-GB'
    }

    /**
     * The run as a gantt: one row per stage, a bar for the time it occupied, a hatch
     * where the run was waiting for a person.
     *
     * The route chips answer "where is it now"; this answers "where did the time go",
     * which is the question a stalled run raises and a stage list cannot.
     */
    function RunTimeline({ run }) {
      const intervals = stageIntervals(run)
      if (intervals.length === 0) return null
      // The axis covers every bar it draws, plus the wait row; nothing may be placed
      // beyond it, or the last rows would hang over the right edge.
      const gateOpened = run.timeline?.gateOpenedAt ? Date.parse(run.timeline.gateOpenedAt) : null
      const decidedAt = run.timeline?.decisions?.[0]?.at ? Date.parse(run.timeline.decisions[0].at) : null
      const waitRange = gateOpened === null ? null : { start: gateOpened, end: decidedAt ?? 0 }
      const endOfRun = Date.parse(run.timeline?.updatedAt || run.updatedAt || '') || 0
      const candidates = [
        ...intervals.flatMap((i) => [i.start, i.end]),
        ...(waitRange ? [waitRange.start, Math.max(waitRange.end, endOfRun)] : []),
      ]
      const start = Math.min(...candidates)
      const end = Math.max(...candidates, run.openGate ? Date.now() : 0)
      const span = Math.max(end - start, 1)
      const titles = new Map((run.route || []).map((s) => [s.stage, stageTitle(s.stage)]))
      const pct = (value) => `${((value - start) / span) * 100}%`
      // A minimum width is needed to see a short attempt; clamping keeps that minimum
      // from pushing the last bar past the track's right edge.
      const width = (from, to) => {
        const left = ((from - start) / span) * 100
        const room = Math.max(100 - left, 0)
        return `${Math.min(Math.max(((to - from) / span) * 100, 0.6), room)}%`
      }
      const title = (stage) => titles.get(stage) || stage

      // Each stage is a row: its label, how long it actually took, and a bar per
      // attempt at the attempt's own position. A failed attempt keeps its bar in the
      // error colour, so "three attempts, one red" is visible without reading.
      // A stage the runner never measured has nothing to say on a time axis. Listing it
      // as "—" was five of eight rows on a short run, which is what made the chart look
      // empty; the summary line below names them instead.
      const drawn = intervals.filter((row) => row.segments.length > 0)
      const unmeasuredStages = intervals.filter((row) => row.segments.length === 0)
      const rows = drawn.map((row) => h('div', {
        key: row.stage, className: 'mb-run__grow', role: 'listitem',
      },
      h('div', { className: 'mb-run__glabel', title: title(row.stage) },
        h('span', { className: 'mb-run__gname' }, title(row.stage)),
        row.attempts > 1 && h('span', { className: 'mb-run__gcount' }, `×${row.attempts}`)),
      h('span', { className: 'mb-run__gtime' }, row.unmeasured > 0 && row.totalMs === 0 ? '—' : duration(row.totalMs)),
      h('div', { className: 'mb-run__gtrack' },
        row.segments.map((seg, i) => h('div', {
          key: i,
          className: `mb-run__gbar mb-run__gbar--${seg.status}`,
          style: { left: pct(seg.start), width: width(seg.start, seg.end) },
          title: `${title(row.stage)}: ${duration(seg.end - seg.start)}`
            + (seg.status === 'failed' ? ' ' + T('failedAttempt') : '')
            + (seg.status === 'open' ? ' ' + T('runningAttempt') : ''),
        })))))

      // A gate that was answered is a period on the chart as well: the run was waiting,
      // not working. While it is open the wait runs to the end of the data.
      // An answered gate ends where its decision was made. An open one still runs, so it
      // ends at the clock — which is also where the axis ends, and that is correct: the
      // wait is the last thing on the chart. The bar is kept wide enough to be seen.
      const wait = waitRange
        ? {
          start: Math.min(Math.max(waitRange.start, start), end),
          end: run.openGate ? end : Math.min(Math.max(waitRange.end, waitRange.start), end),
        }
        : null
      const waitRow = wait && h('div', { className: 'mb-run__grow', role: 'listitem' },
        h('div', { className: 'mb-run__glabel' },
          h('span', { className: 'mb-run__gname' }, T('decision'))),
        h('span', { className: 'mb-run__gtime' }, duration(wait.end - wait.start)),
        h('div', { className: 'mb-run__gtrack' },
          h('div', {
            className: 'mb-run__gbar mb-run__gbar--wait',
            style: { left: pct(wait.start), width: width(wait.start, wait.end) },
            title: T('waitForDecision', { dur: duration(wait.end - wait.start) }),
          })))

      const axis = h('div', { className: 'mb-run__gaxis' },
        h('span', null, '0'),
        h('span', null, duration(span / 2)),
        h('span', null, T('total', { dur: duration(span) })))

      // A legend that names colours the chart does not use is decoration: on a clean run
      // it advertised a "failure" key in red under a chart with no red on it.
      const used = new Set(drawn.flatMap((row) => row.segments.map((seg) => seg.status)))
      const legend = h('div', { className: 'mb-run__glegend' },
        used.has('done') && h('span', { className: 'mb-run__gkey mb-run__gkey--done' }, T('stageLegend')),
        used.has('open') && h('span', { className: 'mb-run__gkey mb-run__gkey--open' }, T('runningNow')),
        used.has('failed') && h('span', { className: 'mb-run__gkey mb-run__gkey--failed' }, T('failure')),
        wait && h('span', { className: 'mb-run__gkey mb-run__gkey--wait' }, T('awaitingDecision')))

      // Said in a person's terms: "6 stages · 5 without time" is a chart that is mostly
      // empty, and the line has to admit that rather than count rows.
      const stageNoun = plural(intervals.length, T('stage'), T('stages'), T('stageFew'))
      const summary = h('div', { className: 'mb-run__gsummary' },
        unmeasuredStages.length === 0
          // A count takes the right form for one, two, five: "All 1 stages" would read as a bug.
          ? (intervals.length === 1 ? T('oneStageTime')
              : T('allStagesTime', { n: intervals.length, noun: stageNoun }))
            + ' · ' + T('total', { dur: duration(span) })
          : T('drawnOfStages', { drawn: drawn.length, n: intervals.length })
            + (drawn.length === 0 ? '' : ' · ' + T('total', { dur: duration(span) })),
        unmeasuredStages.length > 0 && ' · ' + T('noTime', { n: unmeasuredStages.length }))

      return h('div', { className: 'mb-run__gantt', role: 'list', 'aria-label': T('timelineLabel') },
        summary, rows, waitRow, drawn.length > 0 && axis, drawn.length > 0 && legend)
    }

    /**
     * The backlog list. Shared by an empty tab and a finished run: both end with "what
     * next?", and both should answer it from the records that already exist.
     */
    function BacklogPicker({ view, reload, busy, setBusy, backlog, autonomous = false, project = null }) {
      const [query, setQuery] = useState('')
      const [selectedId, setSelectedId] = useState(null)
      const [note, setNote] = useState(null)
      const items = backlog || []
      if (items.length === 0) return null
      const q = query.trim().toLowerCase()
      const shown = (q ? items.filter((i) => `${i.id} ${i.title} ${i.section}`.toLowerCase().includes(q)) : items).slice(0, 40)
      const sections = [...new Set(shown.map((i) => i.section))]
      const selected = items.find((i) => i.id === selectedId) || null

      const run = async (verb, item, args) => {
        setBusy(`${verb}:${item.id}`)
        setNote(null)
        try {
          const outcome = await view.executeCommand(`/mb-gate ${verb} ${item.id}${args ? ` ${args}` : ''}`)
          setNote(outcome)
          if (verb === 'start' && outcome && outcome.kind === 'success') await reload()
        } catch (error) {
          setNote({ kind: 'error', text: String((error && error.message) || error) })
        } finally { setBusy('') }
      }

      const row = (item) => h('button', {
        key: item.id,
        type: 'button',
        className: `mb-run__item${item.blocked ? ' mb-run__item--held' : ''}${item.id === selectedId ? ' mb-run__item--active' : ''}`,
        disabled: Boolean(busy),
        title: item.blocked ? T('heldRow') : item.title,
        'data-id': item.id,
        'aria-pressed': item.id === selectedId ? 'true' : 'false',
        // A click selects: what a task involves is not obvious from one line, so the
        // card shows the whole record and the next step before anything starts.
        onClick: () => { setSelectedId(item.id === selectedId ? null : item.id); setNote(null) },
      },
      h('span', { className: 'mb-run__item-id' }, item.id),
      h('span', { className: 'mb-run__item-title' }, item.title),
      // An item whose run already exists cannot start again — saying so on the row saves a
      // trip through the refusal, and stops a tab that has not reloaded from offering
      // finished work as if it were new.
      item.runState && h('span', {
        className: `mb-run__pill${item.runState === 'active' ? ' mb-run__pill--wait' : ''}`,
        title: T('runStateTitle', { state: item.runState === 'active' ? T('runActive') : T('runDone') }),
      }, item.runState === 'active' ? T('runActive') : T('runDone')),
      item.blocked && h('span', { className: 'mb-run__pill mb-run__pill--wait' }, T('held')))

      return h('div', { className: 'mb-run__picker' },
        h('div', { className: 'mb-run__section-title' },
          T('backlogCount', { n: items.length, noun: items.length === 1 ? T('itemOne') : T('itemMany') })),
        h('input', {
          className: 'mb-run__input', type: 'search', value: query,
          placeholder: T('searchPlaceholder'),
          onChange: (e) => setQuery(e.target.value),
        }),
        selected && h(TaskCard, {
          item: selected, busy, run, note, onClose: () => setSelectedId(null),
          autonomous: Boolean(autonomous), project,
        }),
        h('div', { className: 'mb-run__backlog' }, sections.map((section) => {
          const rows = shown.filter((i) => i.section === section)
          return h('div', { key: section, className: 'mb-run__group' },
            h('div', { className: 'mb-run__section-title' }, `${section} · ${rows.length}`),
            h('div', { className: 'mb-run__group-list' }, rows.map(row)))
        })))
    }

    /**
     * The mode/level suggestion for one backlog item — offered, never applied.
     *
     * The press asks the Host for an answer, and everything it can say stays on screen: the
     * mode and level with their confidence, or the reason there is none. A second, separate
     * press starts the run with them; `autonomous: yes` drops the gates, so the card says which
     * ones would be lost instead of starting silently without them.
     */
    function Suggestion({ item, busy, autonomous, project, run, answer = null }) {
      // `answer` is the loaded state, given by the render test: the real component fills it from
      // its own press, and a test that cannot press renders the same decision path with it.
      const [state, setState] = useState(answer)
      const [started, setStarted] = useState(false)
      // Its own busy flag: the card only knows whether the whole card is busy, and the
      // suggestion is the one control that talks to the model on its own.
      const [asking, setAsking] = useState(false)
      const ask = async () => {
        setAsking(true)
        setState(null)
        try {
          const query = new URLSearchParams({ project: project || '', id: item.id })
          const res = await fetch(`/mb-run/suggest?${query}`)
          if (res.status === 404) {
            setState({ kind: 'error', text: T('hostNewerBtn') })
            return
          }
          setState(await res.json())
        } catch (error) {
          setState({ kind: 'error', text: String((error && error.message) || error) })
        } finally {
          setAsking(false)
        }
      }
      if (!state) {
        return h('button', {
          className: 'mb-run__btn', type: 'button', disabled: Boolean(busy),
          'data-testid': 'suggest', onClick: ask,
        }, asking ? '…' : T('suggest'))
      }
      if (!state.ok) {
        return h('div', { className: 'mb-run__suggestion', 'data-testid': 'suggestion' },
          h('div', { className: 'mb-run__err' }, state.reason),
          state.code && h('div', { className: 'mb-run__faint' }, state.code),
          h('div', { className: 'mb-run__actions' },
            h('button', { className: 'mb-run__btn', type: 'button', onClick: ask }, T('suggestAgain'))))
      }
      const suggestion = state.suggestion
      // What the "start with these" press would do. The gates are the ones the Host reported
      // for this mode; with `autonomous: yes` the runner drops them from the route, so the
      // difference has to be visible before the press, not discovered afterwards.
      const lost = autonomous && suggestion.gates && suggestion.gates.length > 0
      return h('div', { className: 'mb-run__suggestion', 'data-testid': 'suggestion' },
        h('div', { className: 'mb-run__facts' },
          h('span', { className: 'mb-run__fact-label' }, T('suggested')),
          h('span', { className: 'mb-run__fact-value' },
            h('span', { className: 'mb-run__code' }, `${suggestion.choice} · ${T('level', { n: suggestion.score })}`),
            suggestion.confidence !== null && suggestion.confidence !== undefined &&
              h('span', { className: 'mb-run__faint' }, ` · ${Math.round(suggestion.confidence * 100)}%`))),
        suggestion.reason && h('div', { className: 'mb-run__faint' }, suggestion.reason),
        lost && h('div', { className: 'mb-run__muted', 'data-testid': 'suggestion-gates' },
          T('suggestGatesLost', { gates: suggestion.gates.join(', ') })),
        h('div', { className: 'mb-run__actions' },
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary', type: 'button',
            'data-testid': 'suggestion-start', disabled: Boolean(busy) || started,
            onClick: () => {
              setStarted(true)
              // The Host parses these flags on its own start line; the suggestion only fills
              // them in. `--reopen` keeps the old record when the name is already taken.
              // Only the mode and the level travel: the run file records them as its own, and
              // `suggestion` stays null, so a run started from the card does not claim the model
              // chose it. `status` therefore cannot say where the mode came from — FI-010.
              run('start', item, `--mode ${suggestion.choice} --level ${suggestion.score} --reopen`)
            },
          }, started ? '…' : T('suggestStart')),
          h('button', { className: 'mb-run__btn', type: 'button', onClick: () => setState(null) }, T('suggestDismiss'))))
    }

    /**
     * The selected backlog record, with the two things a person actually needs: an
     * explanation of what the task involves (the agent reads the record and the code),
     * and the decision to take it.
     */
    function TaskCard({ item, busy, run, note, onClose, autonomous = false, project = null }) {
      const working = Boolean(busy)
      return h('div', { className: 'mb-run__card', role: 'group', 'aria-label': T('taskLabel', { id: item.id }) },
        h('div', { className: 'mb-run__card-head' },
          h('div', null,
            h('div', { className: 'mb-run__card-id' }, item.id),
            h('div', { className: 'mb-run__faint' }, item.section)),
          h('button', {
            className: 'mb-run__icon', type: 'button',
            'aria-label': T('closeCard'), title: T('close'), onClick: onClose,
          }, '✕')),
        h('div', { className: 'mb-run__card-detail' }, item.detail || item.title),
        item.blocked && h('div', { className: 'mb-run__faint' }, T('heldCard')),
        h('div', { className: 'mb-run__actions' },
          h('button', {
            className: 'mb-run__btn', type: 'button', disabled: working,
            onClick: () => run('explain', item),
          }, busy === `explain:${item.id}` ? '…' : T('whatsThis')),
          h(Suggestion, { item, busy, autonomous, project, run }),
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary', type: 'button', disabled: working,
            onClick: () => run('start', item),
          }, busy === `start:${item.id}` ? '…' : T('toWork')),
          // The same item can be run again: its previous run stays as a record, so this starts
          // a new one beside it instead of replacing it.
          h('button', {
            className: 'mb-run__btn', type: 'button', disabled: working,
            title: T('againTitle'),
            onClick: () => run('start', item, '--reopen'),
          }, busy === `start:${item.id}` ? '…' : T('again'))),
        note && h('div', { className: note.kind === 'error' && !note.hint ? 'mb-run__err' : 'mb-run__muted' },
          note.text,
          note.busyWith && h('div', { className: 'mb-run__actions' },
            h('button', {
              className: 'mb-run__btn', type: 'button', onClick: () => reload(),
            }, T('showRunning')))))
    }

    /**
     * An empty tab is a dead end, so it offers the one action that fixes it: starting a
     * run. Either this button or `mb-go` in the chat opens the same run file, and the
     * run then lives in the panel like any other.
     */
    function EmptyRun({ view, reload, phase, busy, setBusy, backlog, autonomous = false, project = null }) {
      const [title, setTitle] = useState('')
      const [answer, setAnswer] = useState(null)
      // The backlog list itself lives in BacklogPicker; this state only adds the
      // "new task without an id" field below it.
      const items = backlog || []
      const hasBacklog = items.length > 0
      const start = async () => {
        setBusy('start')
        setAnswer(null)
        try {
          const line = `/mb-gate start${title.trim() ? ` ${title.trim()}` : ''}`
          const outcome = await view.executeCommand(line)
          // An unknown command means the Host half is older than this panel.
          if (outcome && outcome.kind === 'error' && /usage: \/mb-gate/.test(outcome.text || '')) {
            setAnswer({
              kind: 'error',
              text: T('hostNewer'),
            })
          } else {
            setAnswer(outcome)
          }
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
        h('div', { className: 'mb-run__muted' }, T('noRun')),
        h(BacklogPicker, { view, reload, busy, setBusy, backlog: items, autonomous, project }),
        h('input', {
          className: 'mb-run__input',
          type: 'text',
          value: title,
          placeholder: items.length > 0 ? T('orNewTask') : T('shortTaskTitle'),
          onChange: (e) => setTitle(e.target.value),
        }),
        h('div', { className: 'mb-run__actions' },
          h('button', {
            className: 'mb-run__btn mb-run__btn--primary',
            type: 'button',
            disabled: Boolean(busy),
            onClick: start,
          }, busy === 'start' ? '…' : T('startTask')),
          h('button', {
            className: 'mb-run__btn',
            type: 'button',
            onClick: () => reload(),
            disabled: phase === 'loading',
          }, '⟳')),
        // Always visible: with a backlog this line used to be hidden, so every action taken from
        // the empty-run panel answered into silence (FI-005).
        answer && h('div', {
          className: answer.kind === 'error' ? 'mb-run__err mb-run__answer' : 'mb-run__muted mb-run__answer',
        }, answer.text),
      )
    }

    /** The fallback view: where to find the plugin and why nothing renders yet. */
    function NoSession() {
      useStyles()
      return h('div', { className: 'mb-run' },
        h('div', { className: 'mb-run__title' }, 'Memory Bank run'),
        h('div', { className: 'mb-run__muted' },
          T('noSession')))
    }

    /**
     * The language choice, as markup.
     *
     * Split out of the settings component because a static render never runs effects, so the page
     * always sits in its loading state in a test: a switch reached through the page would assert
     * nothing. This is the unit a person presses.
     */
    function renderLanguageRow(languageState, { pick, saving, saved } = {}) {
      const language = (languageState && languageState.value) || 'system'
      const from = (languageState && languageState.from) || 'harness'
      // A value set in the plugin config outranks the project file, so a press here would write a
      // row that never takes effect. The buttons are disabled and the line says where the value
      // comes from, instead of reporting a save that changed nothing.
      const locked = from === 'plugin'
      const origin = locked ? 'settingsLocaleFromPlugin'
        : language === 'system' ? 'settingsLocaleFromHarness' : 'settingsLocaleFromProject'
      return h(React.Fragment, null,
        h('div', { className: 'mb-run__facts' },
          h('span', { className: 'mb-run__fact-label' }, T('settingsLocale')),
          h('span', { className: 'mb-run__fact-value' }, h('span', { className: 'mb-run__code' }, language))),
        h('div', { className: 'mb-run__actions' },
          ...['system', 'ru', 'en'].map((value) => h('button', {
            key: value,
            type: 'button',
            className: value === language ? 'mb-run__btn mb-run__btn--primary' : 'mb-run__btn',
            disabled: locked || Boolean(saving) || value === language,
            'aria-pressed': value === language,
            onClick: () => pick && pick(value),
          }, saving === value ? '…' : T(`settingsLocale_${value}`)))),
        h('div', { className: 'mb-run__faint' },
          T(origin),
          !locked && saved ? ` ${saved}` : ''))
    }

    /**
     * The plugin's settings section (DSH Settings → Memory Bank).
     *
     * It shows what already exists rather than offering a second copy: the language row below is
     * the one control that belongs to the plugin, while the role models are read from the
     * project's `workflow.md`. `resolveProject` arrives as a prop because this component lives
     * outside `apply`, where `ctx` is not in scope.
     */
    function MemoryBankSettings(props) {
      useStyles()
      const view = props && props.view
      const [state, setState] = useState({ phase: 'loading', payload: null, error: null })
      // Which value is being saved, and what the last save said: a switch that shows nothing
      // after a press leaves the person unsure whether it worked.
      const [saving, setSaving] = useState(null)
      const [saved, setSaved] = useState('')
      // The settings section is given only `close` by DSH (SettingsSectionOwnerProps in the settings
      // contract), so it cannot learn a project from a session, and a prop it was never given sent
      // the request through the Host's own cwd — another project. The project therefore comes from
      // the first answer and is used for every later read and write.
      const [panelProject, setPanelProject] = useState(() => (props && props.project) || undefined)

      useEffect(() => {
        if (view !== undefined && view !== 'page') return undefined
        let live = true
        ;(async () => {
          try {
            const url = panelProject ? `/mb-run/status?project=${encodeURIComponent(panelProject)}` : '/mb-run/status'
            const res = await fetch(url)
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const payload = await res.json()
            if (live) {
              const answered = payload && payload.settings && payload.settings.projectPath
              if (answered) setPanelProject((prev) => (prev === answered ? prev : answered))
              setState({ phase: 'ready', payload, error: null })
            }
          } catch (error) {
            if (live) setState({ phase: 'failed', payload: null, error: String((error && error.message) || error) })
          }
        })()
        return () => { live = false }
      }, [view, panelProject])

      if (view !== undefined && view !== 'page') return null
      const wrap = (children) => h('div', { className: 'mb-run mb-run__settings' },
        h('div', { className: 'mb-run__title' }, T('settingsTitle')),
        h('div', { className: 'mb-run__muted' }, T('settingsIntro')),
        children)

      if (state.phase === 'failed') {
        return wrap(h('div', { className: 'mb-run__err' }, T('settingsUnavailable')))
      }
      const settings = state.payload && state.payload.settings
      if (!settings) return wrap(h('div', { className: 'mb-run__faint' }, T('loading')))

      const project = settings.project || {}
      const models = project.models || {}
      const modelRow = (labelKey, value) => h('div', { className: 'mb-run__facts' },
        h('span', { className: 'mb-run__fact-label' }, T(labelKey)),
        h('span', { className: 'mb-run__fact-value' },
          h('span', { className: value ? 'mb-run__code' : 'mb-run__faint' },
            value || T('settingsEmpty'))))

      // A three-way choice, not a display: the panel used to say "taken from DSH, change it
      // there", while DSH offers no such switch. The write goes to the project's workflow.md,
      // which already owns the value, so there is no second store.
      const pick = async (value) => {
        setSaving(value)
        try {
          const response = await fetch('/mb-run/locale', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ project: panelProject, locale: value }),
          })
          const body = await response.json().catch(() => ({}))
          if (!response.ok || !body.ok) throw new Error(body.error || `HTTP ${response.status}`)
          // Re-read instead of trusting the write's own answer: the route and the status route
          // compute the origin separately once, and the page must show what a fresh read sees.
          const readUrl = panelProject ? `/mb-run/status?project=${encodeURIComponent(panelProject)}` : '/mb-run/status'
          const fresh = await fetch(readUrl).then((r) => r.json()).catch(() => null)
          if (fresh && fresh.settings) setState({ phase: 'ready', payload: fresh, error: null })
          useProjectLanguage((fresh && fresh.settings && fresh.settings.language && fresh.settings.language.value) || value)
          setSaved(T('settingsSaved'))
        } catch (error) {
          setSaved(`${T('settingsSaveFailed')}: ${(error && error.message) || error}`)
        } finally {
          setSaving(null)
        }
      }
      return wrap(h(React.Fragment, null,
        renderLanguageRow(settings.language, { pick, saving, saved }),
        h('div', { className: 'mb-run__section-title' }, T('settingsModels')),
        h('div', { className: 'mb-run__faint' }, T('settingsModelsFrom')),
        modelRow('settingsAnalyzer', models.analyzer),
        modelRow('settingsPlanner', models.planner),
        modelRow('settingsReviewer', models.reviewer),
        h('div', { className: 'mb-run__section-title' }, T('settingsSuggest')),
        h('div', { className: 'mb-run__faint' }, T('settingsSuggestHint')),
        h('div', { className: 'mb-run__facts' },
          h('span', { className: 'mb-run__fact-label' }, T('settingsSuggest')),
          h('span', { className: 'mb-run__fact-value' }, h('span', { className: settings.suggestModeLevel ? 'mb-run__ok' : 'mb-run__faint' },
            settings.suggestModeLevel ? 'on' : 'off'))),
      ))
    }

    return {
      name: 'mb-run',
      // Exposed for the render tests: the card is the unit a user decides from, and
      // reaching it through the picker's state would test the harness, not the card.
      components: { TaskCard, BacklogPicker, RunTimeline, RouteStep, RunPanel, MemoryBankSettings, __renderLanguageRow: renderLanguageRow, __Suggestion: Suggestion },
      helpers: { stageIntervals, duration, gateSubject, approveLabel, readAnswer, plural, decisionLabel, byLabel, when, tickAction, useRun, stageTitle, localeTag, useProjectLanguage },
      // The effect that injects the stylesheet. Server rendering never runs effects, so
      // a test that only read the `STYLES` literal would stay green even if the panel
      // stopped attaching it; exposing the body lets the test run it for real.
      styles: { STYLES, attach: attachStyles },
      // `remote.commands` is a namespaced service and must be injected in its own right:
      // declaring only `remote` leaves `ctx.remote.commands` unreadable in this context,
      // exactly as the shipped command UI declares both.
      inject: ['slots', 'sessions', 'locale', 'sidebarRight', 'sidebarRightTabs', 'remote', 'remote.commands'],
      apply(ctx) {

      const readCwd = (sessionId) => {
        try {
          const catalog = ctx.sessions && ctx.sessions.list
          const row = catalog && catalog.getSnapshot ? catalog.getSnapshot().byId[sessionId] : undefined
          return row && row.cwd ? row.cwd : undefined
        } catch { return undefined }
      }
      const useProject = (sessionId) => {
        // Seed from the catalog so the first paint already has the project; the
        // effect below only keeps it current.
        const [cwd, setCwd] = useState(() => readCwd(sessionId))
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
        // Every shipped sidebar type registers its own locale namespace before
        // declaring the type; the tab strip and the guide read copy from it, so a
        // type whose namespace is missing leaves the tab with no label to show.
        const NS = 'mb-run'
        ctx.effect(() => ctx.locale.register(NS, { ru: RU, en: EN }), 'mb-run: copy')
        // The host's binding is kept as the fallback rather than assigned over `T`: assigning it
        // directly bypassed `projectDict`, so a project's language was saved and then ignored —
        // the panel kept speaking the host's language. `T` now consults both.
        if (typeof ctx.locale.bind === 'function') activeDict = ctx.locale.bind(NS)
        // A session's working directory comes from the sessions catalog observable:
        // `ctx.sessions.list.getSnapshot().byId[id].cwd`. Reading `ctx.sessions` itself as
        // the snapshot returns nothing, which is why the panel first said it had no session.

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: 'dsh-memory-bank/run',
          kind: 'mb-run',
          title: () => 'Memory Bank',
          priority: 'extension',
          guide: [{
            id: 'open',
            order: 90,
            title: () => 'Memory Bank run',
            description: () => T('tabGuide'),
          }],
        }), 'mb-run: tab type')

        // DSH Settings → Memory Bank. A section is optional infrastructure: a host without
        // the settings slot simply has no page, and the panel keeps working.
        try {
          ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'mb-run-settings',
            order: 70,
            label: () => T('settingsTitle'),
            locale: NS,
            // DSH hands a settings section only `close` (SettingsSectionOwnerProps), and the
            // component lives outside `apply`, so it cannot reach `ctx`. Nothing is injected for
            // the project: it comes from the plugin config through the status answer.
            inject: (sessionId) => ({ mbSessionId: sessionId }),
          }, MemoryBankSettings))
        } catch { /* no settings page in this host */ }

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: 'dsh-memory-bank/run',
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
                return { kind: 'error', text: (res && res.error && res.error.message) || T('commandFailed') }
              }
              return (res.value && res.value.result) || { kind: 'error', text: T('noAnswer') }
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
                const res = await fetch(`/mb-run/status?project=${encodeURIComponent(project)}${hideFinished ? '&active=1' : ''}`)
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
            title: T('openTimeline'),
            style: { marginBottom: 6 },
          }, run.openGate ? '● ' : '○ ', `Memory Bank: ${stageTitle(run.stage)}`, run.openGate ? T('needsDecisionSuffix') : '')
        }), 'mb-run: composer strip')
      },
    }
  },
})