<script lang="ts">
  import { tick, untrack } from 'svelte'
  import Icon from '../Icon.svelte'
  import AnimatedVisual from '../AnimatedVisual.svelte'
  import Menu from '../shell/Menu.svelte'
  import * as backend from '../../lib/backend'
  import type { CanvasAction, FilterSpec, PageDto, RenderedPage, ReportDto, TooltipLine, TooltipPage, VisualDto } from '../../lib/backend'
  import type { CanvasInteractionOut } from '../../lib/ops'
  import { canReopenDropdown, contains, dataPointHitAt, dropdownIntentAfterClick, dropdownToggleHit, dropdownsToReopen, editorClickAction, parseHit, popupClickAt, sanitizeSvg, scrollableAt, shouldReopenDropdown, slicerCardHitAt, topmostVisualAt, wheelPixels, type Hit } from '../../lib/canvas'
  import { DRILL_COMMANDS, canDrill, drillMenu, drillthroughMenu } from '../../lib/drillthrough'
  import type { DrillActionParam } from '../../lib/ops'
  import type { IconName } from '../../lib/icons'
  import type { MenuItem } from '../../lib/shell'
  import { visualKind } from '../../lib/visuals'
  import { animatedOwnsTooltip, getStyle } from '../../lib/animated'
  import { acceptRender, applyMoveDelta, applyResizeDelta, CanvasLoadGate, canvasLayers, chromeScale, chromeVisible, firstPaintPlaceholders, headerShown, keyboardEdit, nextPointSelection, pageStamp, nudgeDeltaForKey, shownRender, snapRect, SNAP_STEP, syncPointSelection, type CanvasLoadKey, type ResizeHandle, type VisualRect } from '../../lib/canvasEdit'
  import { crossFilterFromSelections, crossLabelWantedAfterClick, crossWantedAfterClick, pointClickVerdict } from '../../lib/dashboard'
  import { DEFAULT_RELATIVE_DURATION, effectiveIsDate, handleX, normalizeRangeText, parseRangeInput, periodFor, rangeBound, rangeText, relativePeriods, snap, step, valueAt } from '../../lib/slicerRange'
  import type { RangeBound, RangeOut, RelativeAnchorArg, RelativeOut, RelativePeriodArg } from '../../lib/ops'

  /*
   * ReportCanvas — the report page surface of the Report view: the page rendered by the Rust
   * renderer (pbi-render → SVG, the registry's `canvas.render`), made interactive like Power BI's
   * reading view; every interaction is a `canvas.*` registry command (shared with the CLI and
   * agents).
   *
   * - The SVG is parsed with DOMParser and sanitized (no scripts / handlers / external links,
   *   ids prefixed) before insertion, then scaled to `zoom` by the page box (vector, so crisp).
   * - Hit-testing uses the SVG's `data-hit` groups: slicer items select (Ctrl+click toggles),
   *   slicer dropdown boxes open their popup (drawn in an overlay layer above the page, not
   *   clipped to it), data points cross-filter the other visuals, action buttons report
   *   their action (`onaction`). A data point click cross-filters on the first click, in
   *   the editor as in view mode (and selects the visual); re-clicking the point, Esc or
   *   clicking empty canvas clears it. Right-click on a data
   *   point opens its "Drill through" menu (`canvas.drillthroughTargets`, `canvas.drillthrough`).
   * - A visual with drill levels (an axis or matrix rows with several fields) shows drill buttons
   *   in its header while hovered or selected and drill items in its right-click menu
   *   (`canvas.drill`): drill up, drill mode (a click on a data point drills down), show next
   *   level, expand to next level.
   * - Every visual's header (hovered or selected) has Focus mode (`canvas.focus`; "Back to report"
   *   ends it) and "More options": Show as a table, Spotlight, Sort axis (`canvas.sortVisual`)
   *   and Export data (`export.visualData`). Right-click on a data point also copies its value
   *   or the selection (`canvas.contextMenu`).
   * - Wheel over a table, matrix, slicer list or open popup scrolls it; hovering data points
   *   shows a tooltip; Esc closes popups, then clears the cross-filter.
   * - Every render is reported with `onrendered` (selections and effective filters for the
   *   Filters pane and the Measures panel); `incoming` injects a render made elsewhere (Reset
   *   to default, Filters pane clear buttons).
   * - Update model: the newest render wins. Responses older than the shown one (document
   *   revision first, then the page's render generation) are dropped, so out-of-order
   *   completions never move the page back; the SVG is parsed and swapped synchronously in
   *   the same flush, only when its text (or the page's visual set) changed. Wheel deltas
   *   are coalesced per visual with one scroll request in flight. The backend re-renders only
   *   the visuals whose inputs changed (pbi-render's visual cache); the page SVG is still
   *   replaced whole (see app/README.md, "Canvas update model").
   *
   * Props: `report`, `page` (the page to draw); `zoom` (1 = 100%, page units → CSS px);
   * `filters` (report + page filters, informational); `dataVersion` (bumped when table data
   * changes: re-render); `selectedVisualId` / `onselectvisual(id | null)` (selection, null =
   * the page itself). Without a backend (browser preview) the page is drawn as a wireframe.
   */
  let {
    report,
    page,
    zoom,
    filters,
    dataVersion,
    documentRevision = 0,
    selectedVisualId,
    onselectvisual,
    incoming = null,
    onrendered,
    onaction,
    onerror,
    canEdit = false,
    readOnly = false,
    onmovevisual,
    onresizevisual,
    ondeletevisual,
    onungroupvisual,
    gridlines = false,
    snapToGrid = false,
    locked = false,
    defaultFidelity = false,
  }: {
    report: ReportDto
    page: PageDto
    zoom: number
    filters: FilterSpec | null
    dataVersion: number
    /** Document revision of the newest edit (load-gate identity only). */
    documentRevision?: number
    selectedVisualId: number | null
    onselectvisual: (id: number | null) => void
    /** A render produced outside the canvas (reset, Filters pane): shown if it is newer. */
    incoming?: RenderedPage | null
    onrendered?: (page: RenderedPage) => void
    onaction?: (action: CanvasAction) => void
    onerror?: (message: string) => void
    canEdit?: boolean
    /** Read-only sample: slicer/range/relative interactions are disabled. */
    readOnly?: boolean
    onmovevisual?: (visualId: number, x: number, y: number) => void
    onresizevisual?: (visualId: number, x: number, y: number, width: number, height: number) => void
    ondeletevisual?: (visualId: number) => void
    onungroupvisual?: (visualName: string) => void
    gridlines?: boolean
    snapToGrid?: boolean
    locked?: boolean
    defaultFidelity?: boolean
  } = $props()
  const uid = $props.id()
  const editHelpId = `${uid}-edit-help`

  const wireframe = !backend.hasBackend

  let rendered = $state.raw<RenderedPage | null>(null)
  /** Local cross-highlight indices per visual, synced from each render's selections. */
  let animatedSelected = $state<Record<string, number[]>>({})
  /** Labels behind those indices: sync validates them against the
   * backend's selected values, so a cross-filter that moved to a
   * different datum of the same visual clears the stale highlight
   * instead of leaving the old bar lit. */
  let animatedSelectedLabels = $state<Record<string, string[]>>({})
  let failure = $state<string | null>(null)
  let pending = $state(0)
  let slow = $state(false)
  let pageEl = $state<HTMLDivElement | null>(null)
  let svgHost = $state<HTMLDivElement | null>(null)
  let overlayHost = $state<HTMLDivElement | null>(null)
  let svgSeq = 0
  let loadSeq = 0
  let slowTimer: ReturnType<typeof setTimeout> | undefined

  /** The render that may paint: a previous page's render left in state
   * by a page switch never paints over the new page (stale frame). */
  const shownPage = $derived(shownRender(rendered, report.name, page.name))
  const width = $derived(shownPage?.width || page.width)
  const height = $derived(shownPage?.height || page.height)
  const px = (v: number) => `${Math.round(v * zoom * 100) / 100}px`
  const byName = $derived(new Map(page.visuals.map((v) => [v.name, v])))
  const selectedDto = $derived(page.visuals.find((v) => v.id === selectedVisualId) ?? null)
  const selectedName = $derived(selectedDto?.name ?? null)
  const visualInfo = $derived(new Map((shownPage?.visuals ?? []).map((v) => [v.name, v])))
  const focusVisual = $derived(shownPage?.focus?.visual ?? null)
  const chrome = $derived(chromeScale(zoom))
  /** CSS px -> page units, for chrome sized in CSS px. */
  const chromeUnits = (cssPx: number) => (cssPx * chrome) / (zoom > 0 ? zoom : 1)

  // Scroll replay in the editor: AnimatedVisual's own observer uses the
  // browser viewport as root, but the canvas scrolls inside its own
  // surround container (and the page box is zoom-scaled), so a chart
  // that rendered below the canvas fold finished its entrance unseen
  // and entering the visible canvas area did not reliably replay it.
  // Observe each animated layer against that scroll container here:
  // a visual that was outside the visible canvas area and scrolls in
  // is remounted (key bump), which replays its entrance in front of
  // the user. First entry on mount does not remount (that entrance is
  // already playing); leaving the area re-arms the next entry.
  let replaySeq = $state<Record<string, number>>({})
  const canvasSeen = new Map<string, 'in' | 'out'>()
  const lastReplayAt = new Map<string, number>()
  $effect(() => {
    const rootEl = pageEl
    void rendered
    if (!rootEl || typeof IntersectionObserver === 'undefined') return
    let scroller: HTMLElement | null = rootEl.parentElement
    while (scroller) {
      const style = getComputedStyle(scroller)
      if (/(auto|scroll)/.test(style.overflowY) || /(auto|scroll)/.test(style.overflowX)) break
      scroller = scroller.parentElement
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          const layer = en.target as HTMLElement
          const name = layer.dataset.visualName
          if (!name) continue
          if (en.isIntersecting && en.intersectionRatio >= 0.15) {
            const wasOut = canvasSeen.get(name) === 'out'
            canvasSeen.set(name, 'in')
            layer.classList.add('in-canvas-view')
            layer.dispatchEvent(new CustomEvent('powerbin:visual-enter', { bubbles: true, detail: { visual: name } }))
            const now = Date.now()
            if (wasOut && now - (lastReplayAt.get(name) ?? 0) > 600) {
              lastReplayAt.set(name, now)
              replaySeq = { ...replaySeq, [name]: (replaySeq[name] ?? 0) + 1 }
            }
          } else if (en.intersectionRatio < 0.15) {
            canvasSeen.set(name, 'out')
            layer.classList.remove('in-canvas-view')
          }
        }
      },
      { root: scroller, threshold: [0, 0.15] },
    )
    for (const layer of rootEl.querySelectorAll<HTMLElement>('.animated-layer[data-visual-name]')) io.observe(layer)
    return () => io.disconnect()
  })

  interface DragState {
    visualId: number
    mode: 'move' | ResizeHandle
    startX: number
    startY: number
    orig: VisualRect
    current: VisualRect
  }

  const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  const MOVE_EDGES = ['top', 'bottom', 'left', 'right'] as const
  let dragState = $state<DragState | null>(null)
  let suppressClickUntil = 0

  function scaleToPage(): number {
    if (!pageEl) return 1 / zoom
    const rect = pageEl.getBoundingClientRect()
    return rect.width > 0 ? width / rect.width : 1 / zoom
  }

  function dtoRect(v: VisualDto): VisualRect {
    return { x: v.position.x, y: v.position.y, width: v.position.width, height: v.position.height }
  }

  function beginDrag(e: PointerEvent, mode: 'move' | ResizeHandle) {
    if (!canEdit || locked || !selectedDto || !selectedRect || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragState = {
      visualId: selectedDto.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...selectedRect },
      current: { ...selectedRect },
    }
  }

  function moveDrag(e: PointerEvent) {
    if (!dragState) return
    const scale = scaleToPage()
    const dx = (e.clientX - dragState.startX) * scale
    const dy = (e.clientY - dragState.startY) * scale
    const bounds = { width, height }
    const raw =
      dragState.mode === 'move'
        ? applyMoveDelta(dragState.orig, dx, dy, bounds)
        : applyResizeDelta(dragState.orig, dragState.mode, dx, dy, bounds)
    const next = snapToGrid ? snapRect(raw, bounds) : raw
    dragState = { ...dragState, current: next }
  }

  function endDrag(e: PointerEvent) {
    if (!dragState) return
    const d = dragState
    dragState = null
    const el = e.currentTarget as HTMLElement
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    const moved = d.current.x !== d.orig.x || d.current.y !== d.orig.y
    const resized = d.current.width !== d.orig.width || d.current.height !== d.orig.height
    // Only a real move/resize suppresses the click that follows: a
    // plain click on the selected visual's border strip is a click
    // (on a dropdown slicer it toggles the popup), not a drag.
    if (moved || resized) suppressClickUntil = Date.now() + 350
    if (d.mode === 'move') {
      if (moved) onmovevisual?.(d.visualId, d.current.x, d.current.y)
    } else if (moved || resized) {
      onresizevisual?.(d.visualId, d.current.x, d.current.y, d.current.width, d.current.height)
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Requests
  // ---------------------------------------------------------------------------------------------

  /** `dto` is a render of the page this canvas shows (renders name pages by report and page name). */
  const isShown = (dto: RenderedPage) => dto.report === report.name && dto.page === page.name

  /** Shows `dto` unless it is for another page or older than what is shown.
   * Revision decides before generation: a pre-edit render finishing late
   * (bind/delete/clear/undo raced it) never repaints over the edit, and a
   * post-edit render wins even if its generation restarted. */
  function accept(dto: RenderedPage | null | undefined): boolean {
    if (!dto || !isShown(dto)) return false
    if (rendered && isShown(rendered) && !acceptRender(rendered, dto)) {
      // A rejected render paints nothing, but the shown render may
      // still owe the reader an open dropdown (its own reconcile was
      // dropped while a reopen toggle was in flight).
      reconcileDropdowns(rendered)
      return false
    }
    rendered = dto
    animatedSelected = syncPointSelection(animatedSelected, dto.selections, animatedSelectedLabels)
    if (!Object.keys(animatedSelected).length) animatedSelectedLabels = {}
    failure = null
    tipCache.clear()
    onrendered?.(dto)
    reconcileDropdowns(dto)
    return true
  }

  // Slicer dropdowns the reader opened and has not closed (see
  // dropdownIntentAfterClick). A re-render (Updating…, selection change,
  // autosave/data refresh) must never close one on its own: a render that
  // shows an intended dropdown closed is reconciled back open with one
  // serialized toggle. Only Esc, the toggle button and a click outside the
  // slicer clear the intent.
  let dropdownIntent = new Set<string>()
  /** Reopen toggles queued or in flight, per visual: never planned twice. */
  const reopening = new Set<string>()
  /** Consecutive reopen toggles that landed still closed, per visual. */
  const reopenFailures = new Map<string, number>()
  /** Canvas mutations run one at a time, in the order the user made
   * them: a sort/clear/slicer/range/drill action that bypassed this
   * queue could execute before an earlier queued click and then be
   * overwritten by it, leaving the canvas one step behind the last
   * action until the next one. Every mutation below goes through it. */
  let clickChain: Promise<unknown> = Promise.resolve()
  function enqueueCanvas<T>(task: () => Promise<T>): Promise<T> {
    const next = clickChain.then(task, task)
    clickChain = next.catch(() => undefined)
    return next
  }
  function reconcileDropdowns(dto: RenderedPage) {
    // No readOnly exemption: the read-only sample editor lets the reader
    // open the dropdown (the button toggle is allowed there), so an
    // Updating… rerender landing closed must reopen it there too. The
    // guard here was why the sample editor's dropdown auto-closed.
    if (dropdownIntent.size === 0) return
    // A render showing the intended dropdown open ends the failure run.
    for (const visual of dropdownIntent)
      if (dto.interactions.some((i) => i.visual === visual && i.dropdownOpen)) reopenFailures.delete(visual)
    const reopen = dropdownsToReopen(dropdownIntent, dto.interactions, reopening)
    for (const visual of reopen) {
      if (!canReopenDropdown(reopenFailures.get(visual) ?? 0)) continue
      reopening.add(visual)
      void enqueueCanvas(async () => {
        try {
          // Re-check at execution time: an earlier toggle (or the reader)
          // may already have opened it, and toggling again would close it.
          if (!rendered || !shouldReopenDropdown(dropdownIntent, rendered.interactions, visual)) return
          const result = await run(() => backend.canvasClick(report.id, page.id, `${visual}|button`, { ctrl: false, shift: false }))
          const accepted = result ? accept(result.page) : false
          // Only an accepted render still showing it closed is a failed
          // reopen. A rejected one means a newer render is on screen;
          // counting it burned the retry budget on renders that never
          // painted and stranded the dropdown closed.
          if ((!result || accepted) && rendered && shouldReopenDropdown(dropdownIntent, rendered.interactions, visual))
            reopenFailures.set(visual, (reopenFailures.get(visual) ?? 0) + 1)
        } finally {
          reopening.delete(visual)
          // A render that landed closed while this toggle was in flight
          // could not plan its own reopen (in-flight filter); plan it
          // now instead of waiting for a next render that may not come.
          if (rendered && isShown(rendered)) reconcileDropdowns(rendered)
        }
      })
    }
  }
  /** Explicit close (Esc, click outside): intent first, so no reconcile reopens it. */
  function closeDropdowns() {
    dropdownIntent = new Set()
    reopenFailures.clear()
    return enqueueCanvas(async () => {
        accept(await run(() => backend.closePopups(report.id, page.id)))
    })
  }

  /** Runs a canvas command with the busy indicator; errors other than `cancelled` are reported. */
  async function run<T>(op: () => Promise<backend.Outcome<T>>, fatal = false): Promise<T | null> {
    pending += 1
    if (pending === 1) {
      clearTimeout(slowTimer)
      slowTimer = setTimeout(() => (slow = pending > 0), 250)
    }
    try {
      const result = await op()
      if (result.ok) return result.value
      if (result.kind !== 'cancelled') {
        if (fatal) failure = result.error
        else onerror?.(result.error)
      }
      return null
    } finally {
      pending -= 1
      if (pending === 0) {
        clearTimeout(slowTimer)
        slow = false
      }
    }
  }

  const loadGate = new CanvasLoadGate()
  let lastLoadStamp: string | null = null

  async function load(key: CanvasLoadKey, attempt = 0) {
    const mine = ++loadSeq
    try {
      const dto = await run(() => backend.renderPage(key.reportId, key.pageId), true)
      if (mine !== loadSeq) return
      // A newer load queued behind this one: painting this render
      // would show a superseded frame (and refetch every animated
      // visual) only for the trailing load to repaint over it.
      if (dto && loadGate.hasTrailing(key)) return
      if (!dto && attempt === 0 && !loadGate.hasTrailing(key)) {
        // Superseded by a render that itself returned no page (an unchanged
        // click): nothing newer will repaint, so render once more instead
        // of leaving the pre-edit canvas stale until the next interaction.
        await load(key, 1)
        return
      }
      accept(dto)
    } finally {
      if (attempt === 0) {
        const trailing = loadGate.finish(key)
        if (trailing) void load(trailing)
      }
    }
  }

  /** The failure banner's Try again: a fresh load of the shown page. */
  function retryLoad() {
    const key: CanvasLoadKey = {
      pageKey: `${report.name}\0${page.name}`,
      reportId: report.id,
      pageId: page.id,
      stamp: pageStamp(page.visuals),
      dataVersion,
      stampChanged: false,
      documentRevision,
    }
    if (loadGate.request(key) === 'run') void load(key)
  }

  // Render on page change and whenever table data changes. Triggers are
  // coalesced through the gate: one edit (views reload, then the data
  // version bump) paints once instead of rendering in parallel twice.
  $effect(() => {
    const r = report.id
    const p = page.id
    const dv = dataVersion
    const stamp = pageStamp(page.visuals)
    const pageKey = `${report.name}\0${page.name}`
    if (wireframe) return
    untrack(() => {
      if (rendered && !isShown(rendered)) {
        dropdownIntent = new Set()
        reopenFailures.clear()
        // The old page's cross-highlight indices dimmed unrelated
        // bars on the new page until its first render landed.
        animatedSelected = {}
        animatedSelectedLabels = {}
        // Drill mode is per page: a same-named visual on the new page
        // inherited it and drilled on click instead of cross-filtering.
        drillMode = []
        hoverVisual = null
        hoverId = null
        rendered = null
        tip = null
        searchEdit = null
        scrollQueue.clear()
        lastLoadStamp = null
      }
      failure = null
      const key: CanvasLoadKey = {
        pageKey,
        reportId: r,
        pageId: p,
        stamp,
        dataVersion: dv,
        stampChanged: lastLoadStamp !== null && lastLoadStamp !== stamp,
        // Identity only, never a trigger: a persist-only revision bump
        // must not repaint the page on its own.
        documentRevision: untrack(() => documentRevision),
      }
      lastLoadStamp = stamp
      if (loadGate.request(key) === 'run') void load(key)
    })
  })

  $effect(() => {
    const dto = incoming
    if (dto)
      untrack(() => {
        // A render made elsewhere (Filters pane, reset) for this page must
        // not close a dropdown the reader has open: intent survives and
        // accept() reconciles it. Another page's render clears it.
        if (!isShown(dto)) {
          dropdownIntent = new Set()
          reopenFailures.clear()
        }
        accept(dto)
      })
  })

  // ---------------------------------------------------------------------------------------------
  // SVG insertion
  // ---------------------------------------------------------------------------------------------

  function insert(host: HTMLDivElement | null, text: string | null | undefined, label: string) {
    if (!host) return
    const el = text ? sanitizeSvg(text, `pbi${++svgSeq}-`) : null
    if (el) {
      // A visual deleted since this render began must not repaint from
      // the stale SVG while the post-delete render is still in flight.
      for (const hitEl of el.querySelectorAll('[data-hit]')) {
        const hit = parseHit(hitEl.getAttribute('data-hit') ?? '')
        if (hit && !byName.has(hit.visual) && !hit.visual.endsWith('~table')) hitEl.remove()
      }
      el.setAttribute('width', '100%')
      el.setAttribute('height', '100%')
      el.setAttribute('aria-label', label)
      el.setAttribute('role', 'img')
      host.replaceChildren(el)
    } else {
      host.replaceChildren()
      if (text) failure = 'The renderer returned an unreadable SVG.'
    }
  }

  /** What each layer shows (host element and SVG text), to skip re-parsing identical SVG. */
  const shown = new Map<string, { host: HTMLDivElement | null; text: string | null; stamp: string }>()

  function update(layer: string, host: HTMLDivElement | null, text: string | null, label: string) {
    // The stamp is the page's visual names: a delete changes it even
    // when the stale SVG text is identical, so the prune in insert()
    // still runs and the deleted visual leaves the canvas at once.
    const stamp = page.visuals.map((v) => v.name).join('\0')
    const prev = shown.get(layer)
    if (prev && prev.host === host && prev.text === text && prev.stamp === stamp) return
    insert(host, text, label)
    shown.set(layer, { host, text, stamp })
  }

  // Synchronous repaint: the SVG/overlay swap in the same flush as the
  // render that produced them. Deferring to requestAnimationFrame left
  // the pre-edit canvas (and a closed slicer dropdown) on screen until
  // the next frame — indefinitely in a throttled/occluded webview, and
  // the first click after a load hit the stale SVG instead of the
  // slicer button, so the dropdown only opened on the second click.
  $effect(() => {
    const dto = shownPage
    void byName
    update('page', svgHost, dto?.svg ?? null, `${report.name} › ${page.displayName}`)
    update('overlay', overlayHost, dto?.overlaySvg ?? null, 'Slicer dropdown')
  })

  // ---------------------------------------------------------------------------------------------
  // Hit-testing
  // ---------------------------------------------------------------------------------------------

  /** Pointer position in page units. */
  function toPage(event: MouseEvent): { x: number; y: number } {
    const box = pageEl?.getBoundingClientRect()
    if (!box || box.width <= 0 || box.height <= 0) return { x: -1, y: -1 }
    return { x: ((event.clientX - box.left) * width) / box.width, y: ((event.clientY - box.top) * height) / box.height }
  }

  function hitOf(event: Event): Hit | null {
    const target = event.target as Element | null
    const el = target?.closest?.('[data-hit]')
    if (!el || !pageEl?.contains(el)) return null
    const hit = parseHit(el.getAttribute('data-hit') ?? '')
    // A datum's data/axis label is painted in the visual's hit group,
    // above the bar/slice: clicking the label resolved to `visual`
    // and only selected the visual instead of cross-filtering. The
    // datum box under the pointer is the hit the user meant.
    if (hit?.kind === 'visual' && event instanceof MouseEvent && pageEl) {
      const candidates = [...pageEl.querySelectorAll('[data-hit*="|dataPoint|"]')].map((n) => ({
        id: n.getAttribute('data-hit') ?? '',
        rect: n.getBoundingClientRect(),
      }))
      return dataPointHitAt(candidates, hit.visual, event.clientX, event.clientY) ?? hit
    }
    return hit
  }

  const inOverlay = (event: Event) => !!(event.target as Element | null)?.closest?.('.overlay-layer')
  const modifiers = (event: MouseEvent | KeyboardEvent) => ({ ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey })

  function selectVisual(name: string | null) {
    const v = name ? byName.get(name) : undefined
    onselectvisual(v ? v.id : null)
  }

  function click(hitId: string | null, mods: { ctrl: boolean; shift: boolean }): Promise<void> {
    return enqueueCanvas(async () => {
        if (!rendered) return
        if (readOnly && hitId && parseHit(hitId)?.kind === 'slicerItem') return
        const { id: reportId } = report
        const { id: pageId } = page
        const result = await run(() => backend.canvasClick(reportId, pageId, hitId, mods))
        if (!result) return
        if (!accept(result.page) && rendered) reconcileDropdowns(rendered)
        if (result.action) onaction?.(result.action)
    })
  }

  /** Animated-geometry datum click in the editor: select the visual
   * and cross-filter by that data point (the fidelity hit overlay
   * sits under the animated layer, so its geometry never matched
   * e.g. a Rose petal or a sorted bar). */
  function animatedPointClick(visualName: string, index: number, mods: { ctrl: boolean; shift: boolean }, label?: string) {
    // Editor gate (data points interact on the first click).
    if (editorClickAction(canEdit, selectedName, { id: '', visual: visualName, kind: 'dataPoint' }) === 'select-only') {
      selectVisual(visualName)
      return Promise.resolve()
    }
    return enqueueCanvas(async () => {
      // Cross-filter is interaction, not an edit: it works on the
      // read-only sample too (the fidelity click path already allowed
      // it; the animated layer consumed the click and dropped it).
      if (!rendered) return
      dropdownIntent = new Set()
      selectVisual(visualName)
      if (drillMode.includes(visualName) && visualInfo.get(visualName)?.drill?.canDrillDown) {
        void drillAct(report.id, page.id, visualName, 'down', `${visualName}|dataPoint|0|${index}`)
        return
      }
      const before = animatedSelected
      const beforeLabels = animatedSelectedLabels
      const engineCrossBefore = crossFilterFromSelections(rendered.selections)
      // Power BI isolate: plain click = only this item, Ctrl/Cmd/Shift adds.
      const additive = mods.ctrl || mods.shift
      const next = nextPointSelection(before[visualName] ?? [], index, additive)
      const nextLabels = !next.length || !label
        ? []
        : additive
          ? next.map((i) => i === index ? label : beforeLabels[visualName]?.[(before[visualName] ?? []).indexOf(i)] ?? '')
          : [label]
      animatedSelected = next.length ? { [visualName]: next } : {}
      animatedSelectedLabels = nextLabels.length && nextLabels.every(Boolean) ? { [visualName]: nextLabels } : {}
      // One canonical hit id; the transposed id selects category 0.
      const result = await run(() => backend.canvasClick(report.id, page.id, `${visualName}|dataPoint|0|${index}`, mods))
      if (!result) { animatedSelected = before; animatedSelectedLabels = beforeLabels; return }
      accept(result.page)
      if (result.action) onaction?.(result.action)
      const sel = crossFilterFromSelections(result.page?.selections ?? [])
      // Judge against the engine's pre-click cross-filter: one set in
      // view mode (or before a page switch) has no local index here,
      // and re-clicking that datum toggles it off — not a failure.
      // Joined multi-field values ("Camping, Online") match by
      // component, so a correct cross-filter is not cleared as wrong.
      const verdict = pointClickVerdict({
        pageReturned: result.page != null,
        wantCross: crossWantedAfterClick(engineCrossBefore, visualName, label, additive),
        sel, visual: visualName, label,
        expectLabel: crossLabelWantedAfterClick(engineCrossBefore, visualName, label, additive),
      })
      if (verdict === 'mismatch') {
        // The backend selection is the truth: keep the local
        // highlight only where it still matches its values.
        // Restoring `before` unconditionally re-lit the previous
        // datum after the cross-filter had moved or cleared.
        animatedSelected = syncPointSelection(before, result.page?.selections ?? [], beforeLabels)
        if (!Object.keys(animatedSelected).length) animatedSelectedLabels = {}
        else animatedSelectedLabels = beforeLabels
        onerror?.('The cross-filter could not be applied to that data point.')
      } else if (next.length) {
        animatedSelected = { [visualName]: next }
        animatedSelectedLabels = nextLabels.length && nextLabels.every(Boolean) ? { [visualName]: nextLabels } : {}
      }
    })
  }

  /** Legend-field value click: cross-filter that value alone via the
   * backend legend hit; re-click clears, Ctrl/Shift adds. */
  function animatedLegendClick(visualName: string, series: number, mods: { ctrl: boolean; shift: boolean }, label?: string) {
    if (editorClickAction(canEdit, selectedName, { id: '', visual: visualName, kind: 'legend' }) === 'select-only') {
      selectVisual(visualName)
      return Promise.resolve()
    }
    return enqueueCanvas(async () => {
      if (!rendered) return
      selectVisual(visualName)
      const before = animatedSelected
      const engineCrossBefore = crossFilterFromSelections(rendered.selections)
      const result = await run(() => backend.canvasClick(report.id, page.id, `${visualName}|legend|${series}`, mods))
      if (!result) return
      accept(result.page)
      if (result.action) onaction?.(result.action)
      const sel = crossFilterFromSelections(result.page?.selections ?? [])
      const verdict = pointClickVerdict({
        pageReturned: result.page != null,
        wantCross: crossWantedAfterClick(engineCrossBefore, visualName, label, mods.ctrl || mods.shift),
        sel, visual: visualName, label,
        expectLabel: crossLabelWantedAfterClick(engineCrossBefore, visualName, label, mods.ctrl || mods.shift),
      })
      if (verdict === 'mismatch' && !(mods.ctrl || mods.shift)) {
        animatedSelected = syncPointSelection(before, result.page?.selections ?? [], animatedSelectedLabels)
        if (!Object.keys(animatedSelected).length) animatedSelectedLabels = {}
        onerror?.('The cross-filter could not be applied to that legend value.')
      } else if (sel) {
        // Source highlight is the legend value, not a category index:
        // clear the category isolate so no wrong datum stays lit.
        animatedSelected = {}
        animatedSelectedLabels = {}
      }
    })
  }

  function onclick(event: MouseEvent) {
    if (Date.now() < suppressClickUntil) return
    if (!rendered || wireframe) return
    const point = toPage(event)
    const rawHit = hitOf(event)
    // An open popup owns every click inside its rectangle, by
    // geometry: its padding/search/scrollbar paint let clicks fall
    // through to the animated chart below (a December bar
    // cross-filtered, the popup closed as an "outside" click).
    const popup = popupClickAt(rendered.interactions, rendered.overlayHitRegions, point.x, point.y)
    // A slicer card painted topmost at the point owns the click, by
    // paint-order geometry (hit regions), whatever the DOM target
    // was: an animated chart layer below the card took the first
    // editor click as a select or a datum cross-filter. The selected
    // outline's move strip / handles are the selected visual's
    // border, not the card below them.
    const onOutline = !!(event.target as Element).closest?.('.move-edge, .handle')
    const cardHit = popup || onOutline
      ? null
      : slicerCardHitAt(rendered.visuals, rendered.interactions, rendered.hitRegions, point.x, point.y)
    // The slicer dropdown button/item wins over the search box rect that
    // overlaps its header: the first click opens the dropdown instead
    // of only focusing search.
    const search = rawHit?.kind === 'button' || rawHit?.kind === 'slicerItem' || popup?.hit || cardHit?.kind === 'button' || cardHit?.kind === 'slicerItem'
      ? undefined
      : rendered.interactions.find((i) => contains(i.search, point.x, point.y))
    if (search && !readOnly) {
      void openSearch(search)
      return
    }
    if (popup && !popup.hit) {
      // Popup background: swallow it and keep the popup open. It is
      // inside the slicer, never an outside click, and it must not
      // reach the visual painted below the popup.
      tip = null
      selectVisual(popup.visual)
      return
    }
    if (!rawHit && !popup && inOverlay(event)) {
      if (rendered.interactions.some((i) => i.dropdownOpen)) void closeDropdowns()
      return
    }
    // Donut centre/legend and other animated-only areas carry no
    // fidelity hit target: fall back to the topmost visual rectangle
    // under the pointer so the click still selects the visual. Paint
    // order (hit regions), not document order: rendered.visuals is
    // page order, so the last containing rectangle was a chart
    // painted below a raised slicer.
    const fallbackVisual = onOutline && selectedName
      ? selectedName
      : (topmostVisualAt(rendered.visuals, point.x, point.y, rendered.hitRegions)?.name ?? null)
    // A dropdown slicer's whole card is its trigger (cardHit above):
    // the first click selects AND opens, a second toggles closed,
    // in the editor exactly as in the read-only sample. A visual
    // painted above the slicer is topmost instead and keeps its
    // click.
    const rawEffective = rawHit ?? (fallbackVisual ? { id: '', visual: fallbackVisual, kind: 'visual' as const } : null)
    // A plain click on the selected outline's move strip / resize
    // handle is a click on that visual's border: when the selected
    // visual is a dropdown slicer it toggles, even where another
    // visual's rectangle paints above that border strip (the FMCG
    // KPI strip covers the Year slicer's bottom edge).
    const outlineToggle =
      !popup && selectedName && onOutline
        ? dropdownToggleHit(
            { id: '', visual: selectedName, kind: 'visual' },
            rendered.interactions.find((i) => i.visual === selectedName)?.slicerMode,
          )
        : null
    const toggleHit =
      outlineToggle ??
      cardHit ??
      dropdownToggleHit(rawEffective, rendered.interactions.find((i) => i.visual === rawEffective?.visual)?.slicerMode)
    const hit = popup?.hit ?? toggleHit ?? rawHit
    tip = null
    if (hit?.kind === 'dataPoint' && (event.target as Element).closest('.pbi-expander')) {
      void toggleRow(hit.id)
      return
    }
    const action = editorClickAction(canEdit, selectedName, hit ?? (fallbackVisual ? { id: '', visual: fallbackVisual, kind: 'visual' as const } : null))
    selectVisual(hit?.visual ?? fallbackVisual)
    // Clicking a visual selects it; also give its keyboard target the focus
    // so the advertised Arrow-key move / Alt+arrow resize / Delete work
    // right after the click (before, focus stayed on <body> and the keys
    // did nothing until the user Tabbed to the visual).
    const focusName = hit && hit !== rawHit
      ? hit.visual
      : rawHit && (rawHit.kind === 'visual' || rawHit.kind === 'dataPoint' || rawHit.kind === 'legend') ? rawHit.visual : fallbackVisual
    if (canEdit && focusName) {
      pageEl?.querySelector<HTMLElement>(`.focus-target[data-visual-name="${CSS.escape(focusName)}"]`)?.focus({ preventScroll: true })
    }
    if (action === 'select-only') {
      // Clicking empty canvas (no visual under the pointer) clears an
      // active cross-filter, as in view mode; a visual background
      // click only selects. An open slicer dropdown still closes when
      // the click lands outside that slicer.
      if (!hit && !fallbackVisual && rendered.selections.some((x) => x.kind === 'crossFilter')) {
        animatedSelected = {}
        animatedSelectedLabels = {}
        const { id: reportId } = report
        const { id: pageId } = page
        void enqueueCanvas(async () => accept(await run(() => backend.clearSelections(reportId, pageId, null))))
      }
      const openDropdown = rendered.interactions.find((i) => i.dropdownOpen)?.visual
      if ((dropdownIntent.size > 0 || openDropdown) && hit?.visual !== openDropdown && fallbackVisual !== openDropdown) {
        dropdownIntent = new Set()
        reopenFailures.clear()
        void closeDropdowns()
      } else if (hit?.kind === 'visual' && dropdownIntent.has(hit.visual)) {
        dropdownIntent = new Set()
        reopenFailures.clear()
        void closeDropdowns()
      }
      return
    }
    if (hit?.kind === 'dataPoint' && drillMode.includes(hit.visual) && visualInfo.get(hit.visual)?.drill?.canDrillDown) {
      dropdownIntent = new Set()
      void drillAct(report.id, page.id, hit.visual, 'down', hit.id)
      return
    }
    // Reader intent for the dropdown popup: the slicer button toggles it, an
    // item keeps it open across the selection update, anything else closes.
    const hitInteraction = hit ? rendered.interactions.find((i) => i.visual === hit.visual) : undefined
    const slicerHit =
      hit && hitInteraction?.slicerMode === 'dropdown' && (hit.kind === 'slicerItem' || hit.kind === 'button') ? hit : null
    // Clicking the open slicer's own background/header closes it: keeping
    // the intent there (and the backend keeping its own popup open on a
    // visual click) made the dropdown stick — it never closed except via
    // Esc or a click on another visual.
    if (hit?.kind === 'visual' && dropdownIntent.has(hit.visual)) {
      reopenFailures.clear()
      void closeDropdowns()
      return
    }
    dropdownIntent = dropdownIntentAfterClick(
      dropdownIntent,
      slicerHit,
      new Set(rendered.interactions.filter((i) => i.dropdownOpen).map((i) => i.visual)),
    )
    reopenFailures.clear()
    void click(hit?.id ?? null, modifiers(event))
  }

  /**
   * Capture phase, before an animated chart layer can consume the
   * click as a datum cross-filter: a click whose geometry belongs to
   * an open slicer popup or to a slicer card painted topmost there
   * (any mode, paint order from the hit regions) is the slicer's,
   * even when the DOM target is the animated layer painted below it
   * or the selected outline's move strip. Chrome controls (header,
   * eraser, Apply, search, range) keep their own clicks; a real
   * drag still suppresses its click in `onclick`.
   */
  function onclickcapture(event: MouseEvent) {
    if (Date.now() < suppressClickUntil || !rendered || wireframe) return
    const target = event.target as Element | null
    if (!target?.closest?.('.animated-layer, .move-edge, .handle')) return
    if (target.closest('.chrome-control')) return
    const point = toPage(event)
    const popup = popupClickAt(rendered.interactions, rendered.overlayHitRegions, point.x, point.y)
    // The card claim is for animated-layer targets only: a move
    // strip / handle is the selected visual's border (outline below).
    const card = popup || !target.closest('.animated-layer')
      ? null
      : slicerCardHitAt(rendered.visuals, rendered.interactions, rendered.hitRegions, point.x, point.y)
    const outline =
      !popup && selectedName && target.closest('.move-edge, .handle')
        ? dropdownToggleHit(
            { id: '', visual: selectedName, kind: 'visual' },
            rendered.interactions.find((i) => i.visual === selectedName)?.slicerMode,
          )
        : null
    if (!popup && !card && !outline) return
    event.stopPropagation()
    onclick(event)
  }

  let menu = $state<{ items: MenuItem[]; x: number; y: number; label: string } | null>(null)

  const SEPARATOR: MenuItem = { label: '', separator: true }

  /** Joins menu sections with separators, dropping empty ones. */
  const sections = (...parts: MenuItem[][]): MenuItem[] => parts.filter((p) => p.length > 0).flatMap((p, i) => (i > 0 ? [SEPARATOR, ...p] : p))

  async function oncontextmenu(event: MouseEvent) {
    if (!rendered || wireframe) return
    const hit = hitOf(event)
    if (!hit) return
    const onPoint = hit.kind === 'dataPoint'
    const levels = visualInfo.get(hit.visual)?.drill
    const options = visualOptions(hit.visual)
    if (!onPoint && !levels && options.length === 0) return
    event.preventDefault()
    tip = null
    const { id: reportId } = report
    const { id: pageId } = page
    const at = { x: event.clientX, y: event.clientY }
    const drillItems: MenuItem[] = drillMenu(levels, onPoint, (a) => void drillAct(reportId, pageId, hit.visual, a, onPoint ? hit.id : null))
    if (!onPoint) {
      menu = { ...at, label: 'Visual', items: sections(drillItems, options) }
      return
    }
    const [targets, copy] = await Promise.all([
      run(() => backend.drillthroughTargets(reportId, pageId, hit.id)),
      run(() => backend.contextMenu(reportId, pageId, hit.id)),
    ])
    if (!targets || report.id !== reportId || page.id !== pageId) return
    // One Copy entry when value and selection are the same text (no duplicates).
    const copyItems: MenuItem[] = [
      { label: 'Copy value', icon: 'copy', enabled: copy?.copyValue != null, onclick: () => void copyText(copy?.copyValue) },
      ...(copy?.copySelection != null && copy.copySelection !== copy.copyValue
        ? [{ label: 'Copy selection', enabled: true, onclick: () => void copyText(copy.copySelection) }]
        : []),
    ]
    menu = {
      ...at,
      label: 'Data point',
      items: sections(
        copyItems,
        drillItems,
        drillthroughMenu(targets, (t) => void drill(reportId, pageId, hit.id, t.page, t.report ?? null)),
        options,
      ),
    }
  }

  async function copyText(text: string | null | undefined) {
    if (text == null) return
    try {
      await navigator.clipboard.writeText(text)
    } catch (e) {
      onerror?.(`Copy failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Visual header: focus mode, spotlight, sort, show as a table, export data (M9.8)
  // ---------------------------------------------------------------------------------------------

  /** The visual has a header: shown, not a group, not the data table of focus mode. */
  function hasHeader(name: string | null): boolean {
    const info = name ? visualInfo.get(name) : undefined
    return !!info?.rect && !info.hidden && byName.has(info.name) && !byName.get(info.name)?.isGroup && !info.name.endsWith('~table')
  }

  /** The "More options" items of `visual` (empty when it has no header). */
  function visualOptions(visual: string): MenuItem[] {
    if (!rendered) return []
    if (byName.get(visual)?.isGroup) {
      return canEdit && onungroupvisual
        ? [{ label: 'Ungroup', onclick: () => onungroupvisual(visual) }]
        : []
    }
    if (!hasHeader(visual)) return []
    const info = visualInfo.get(visual)
    const { id: reportId } = report
    const { id: pageId } = page
    const focus = rendered.focus
    const tableShown = focus?.visual === visual && focus.showAsTable
    const items: MenuItem[] = [
      {
        label: tableShown ? 'Show as a visual' : 'Show as a table',
        icon: 'table',
        onclick: () => void pageOp(() => backend.focusVisual(reportId, pageId, visual, !tableShown)),
      },
      {
        label: 'Spotlight',
        checked: rendered.spotlight === visual,
        onclick: () => void pageOp(() => backend.setSpotlight(reportId, pageId, rendered?.spotlight === visual ? null : visual)),
      },
    ]
    const sort = info?.sort
    if (sort && sort.fields.length > 0) {
      const current = sort.current[0]
      items.push(
        SEPARATOR,
        { label: 'Sort axis', header: true },
        {
          label: 'Sort descending',
          icon: 'sortDesc',
          checked: current?.direction === 'descending',
          enabled: !!current,
          onclick: () => void pageOp(() => backend.sortVisual(reportId, pageId, visual, null, 'descending')),
        },
        {
          label: 'Sort ascending',
          icon: 'sortAsc',
          checked: current?.direction === 'ascending',
          enabled: !!current,
          onclick: () => void pageOp(() => backend.sortVisual(reportId, pageId, visual, null, 'ascending')),
        },
        ...sort.fields.map(
          (f): MenuItem => ({
            label: f.label,
            checked: current?.queryRef === f.queryRef,
            onclick: () => void pageOp(() => backend.sortVisual(reportId, pageId, visual, f.queryRef, null)),
          }),
        ),
      )
      if (sort.changed) items.push({ label: 'Reset to saved sort', onclick: () => void pageOp(() => backend.sortVisual(reportId, pageId, visual, null, null)) })
    }
    items.push(
      SEPARATOR,
      { label: 'Export data (summarized)', icon: 'export', onclick: () => void exportData(visual, 'summarized') },
      { label: 'Export data (underlying)', onclick: () => void exportData(visual, 'underlying') },
    )
    return items
  }

  function pageOp(op: () => Promise<backend.Outcome<RenderedPage>>) {
    return enqueueCanvas(async () => {
      if (!rendered) return
      tip = null
      accept(await run(op))
    })
  }

  async function exportData(visual: string, mode: 'summarized' | 'underlying') {
    const { id: reportId } = report
    const { id: pageId } = page
    const name = visualInfo.get(visual)?.title || visual
    const path = await backend.pickSavePath('Export data', `${name.replace(/[\\/:*?"<>|]/g, '_')}.csv`, [{ name: 'CSV', extensions: ['csv'] }])
    if (!path) return
    const out = await run(() => backend.exportVisualData(reportId, pageId, visual, mode, path))
    if (out?.truncated) onerror?.(`Exported the first ${out.rows} rows of ${name}; the rest was cut at the row limit.`)
  }

  function openOptions(event: MouseEvent, visual: string) {
    event.stopPropagation()
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect()
    tip = null
    menu = { x: r.left, y: r.bottom, label: 'More options', items: visualOptions(visual) }
  }

  function toggleFocus(visual: string) {
    const { id: reportId } = report
    const { id: pageId } = page
    const on = rendered?.focus?.visual === visual
    void pageOp(() => backend.focusVisual(reportId, pageId, on ? null : visual))
  }

  /** Visuals in drill mode: a click on a data point drills down. */
  let drillMode = $state<string[]>([])

  function drillAct(reportId: number, pageId: number, visual: string, action: DrillActionParam, hitId: string | null = null) {
    return enqueueCanvas(async () => {
      if (!rendered) return
      accept(await run(() => backend.drillVisual(reportId, pageId, visual, action, hitId)))
    })
  }

  /**
   * The header of the hovered (else selected) visual, top right of its box: drill buttons for
   * visuals with drill levels, then Focus mode and More options.
   */
  const header = $derived.by(() => {
    for (const name of [hoverVisual, selectedName]) {
      const info = name ? visualInfo.get(name) : undefined
      if (!info?.rect || !hasHeader(info.name) || !headerShown(info.header, canEdit)) continue
      const buttons = (info.drill ? DRILL_BUTTONS.length : 0) + 2
      const w = chromeUnits(buttons * 22 - 2)
      return {
        visual: info.name,
        drill: info.drill ?? null,
        x: info.rect.x + info.rect.width - w - 4,
        // Focus mode reserves a chrome band above the visual; the
        // header sits in it instead of over the title/legend.
        y: focusVisual === info.name ? info.rect.y - chromeUnits(26) : info.rect.y + 2,
        background: info.header?.background ?? null,
        foreground: info.header?.foreground ?? null,
      }
    }
    return null
  })

  const DRILL_BUTTONS: { action: DrillActionParam | 'mode'; icon: IconName; label: string }[] = [
    { action: 'up', icon: 'chevronUp', label: 'Drill up' },
    { action: 'mode', icon: 'chevronDown', label: 'Drill mode: a click on a data point drills down' },
    { action: 'next', icon: 'chevronDoubleRight', label: DRILL_COMMANDS[2].label },
    { action: 'expand', icon: 'hierarchy', label: DRILL_COMMANDS[3].label },
  ]

  function toggleDrillMode(visual: string) {
    drillMode = drillMode.includes(visual) ? drillMode.filter((v) => v !== visual) : [...drillMode, visual]
  }

  async function drill(reportId: number, pageId: number, hitId: string, target: string, targetReport: string | null) {
    const action = await run(() => backend.drillthrough(reportId, pageId, hitId, target, targetReport))
    if (action) onaction?.(action)
  }

  function ondblclick(event: MouseEvent) {
    const hit = hitOf(event)
    const type = hit ? visualInfo.get(hit.visual)?.visualType : undefined
    if (hit?.kind === 'dataPoint' && (type === 'pivotTable' || type === 'matrix') && !(event.target as Element).closest('.pbi-expander')) void toggleRow(hit.id)
  }

  function toggleRow(hitId: string) {
    return enqueueCanvas(async () => {
      if (!rendered) return
      const { id: reportId } = report
      const { id: pageId } = page
      accept(await run(() => backend.toggleMatrixRow(reportId, pageId, hitId)))
    })
  }

  // ---------------------------------------------------------------------------------------------
  // Wheel scrolling (tables, matrices, slicer lists, open popups)
  // ---------------------------------------------------------------------------------------------

  const scrollQueue = new Map<string, { dx: number; dy: number }>()
  let scrolling = false

  async function flushScroll() {
    if (scrolling) return
    scrolling = true
    try {
      while (scrollQueue.size > 0 && rendered) {
        const [visual, delta] = scrollQueue.entries().next().value as [string, { dx: number; dy: number }]
        scrollQueue.delete(visual)
        const { id: reportId } = report
        const { id: pageId } = page
        const dto = await run(() => backend.canvasScroll(reportId, pageId, visual, delta.dx, delta.dy))
        accept(dto)
      }
    } finally {
      scrolling = false
    }
  }

  function canScroll(it: CanvasInteractionOut, dx: number, dy: number): { x: boolean; y: boolean } {
    const s = it.scroll
    if (!s) return { x: false, y: false }
    return {
      x: (dx > 0 && s.x < s.maxX - 0.5) || (dx < 0 && s.x > 0.5),
      y: (dy > 0 && s.y < s.maxY - 0.5) || (dy < 0 && s.y > 0.5),
    }
  }

  $effect(() => {
    const el = pageEl
    if (!el || wireframe) return
    const wheel = (event: WheelEvent) => {
      // Ctrl/⌘ + wheel zooms the canvas (ReportView).
      if (event.ctrlKey || event.metaKey || !rendered) return
      const point = toPage(event)
      const it = scrollableAt(rendered.interactions, point.x, point.y)
      if (!it) return
      const { dx, dy } = wheelPixels(event)
      const can = canScroll(it, dx, dy)
      const queued = scrollQueue.has(it.visual)
      if (!can.x && !can.y && !queued) return
      event.preventDefault()
      const scale = zoom > 0 ? zoom : 1
      const prev = scrollQueue.get(it.visual) ?? { dx: 0, dy: 0 }
      scrollQueue.set(it.visual, { dx: prev.dx + dx / scale, dy: prev.dy + dy / scale })
      void flushScroll()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  // ---------------------------------------------------------------------------------------------
  // Tooltips
  // ---------------------------------------------------------------------------------------------

  interface Tip {
    x: number
    y: number
    lines: TooltipLine[]
    text: string | null
    code: string | null
    warn: boolean
    /** A report-page tooltip shown instead of the lines. */
    page?: TooltipPage | null
  }

  let tip = $state<Tip | null>(null)
  let tipPageHost = $state<HTMLDivElement | null>(null)
  let hoverId: string | null = null
  let hoverVisual = $state<string | null>(null)
  let tipTimer: ReturnType<typeof setTimeout> | undefined
  const tipCache = new Map<string, TooltipLine[]>()
  /** Report-page tooltips by hit (`null`: the visual has none), for the current render. */
  const tipPageCache = new Map<string, TooltipPage | null>()
  let tipCacheGeneration = -1

  /** Visual-level tooltip text: the query error with its DAX, or a button's tooltip. */
  function visualTip(hit: Hit): Omit<Tip, 'x' | 'y'> | null {
    const info = visualInfo.get(hit.visual)
    if (!info) return null
    if (info.error) {
      const full = info.tooltip ?? info.error
      const cut = full.indexOf('\n\n')
      return { lines: [], text: cut >= 0 ? full.slice(0, cut) : full, code: cut >= 0 ? full.slice(cut + 2) : null, warn: true }
    }
    if (hit.kind === 'button' && info.tooltip) return { lines: [], text: info.tooltip, code: null, warn: false }
    if (info.truncated && hit.kind === 'visual') return { lines: [], text: 'Not all data is shown: the query was cut at the row limit.', code: null, warn: false }
    return null
  }

  async function showTip(hit: Hit, x: number, y: number) {
    const local = visualTip(hit)
    if (local) {
      tip = { ...local, x, y }
      return
    }
    if (hit.kind !== 'dataPoint' || !rendered) return
    // Animated layer owns hover on this visual (its spring/island
    // tooltip is already showing): the backend data-point tooltip
    // on top was the editor half of the double-tooltip bug.
    const dto = byName.get(hit.visual)
    if (dto && animatedOwnsTooltip(dto.visualType, dto.fields.length, getStyle(report.name, page.name, hit.visual, defaultFidelity).mode)) return
    const { generation } = rendered
    const { id: reportId } = report
    const { id: pageId } = page
    if (tipCacheGeneration !== generation) {
      tipCacheGeneration = generation
      tipPageCache.clear()
      // Lines too: a hit id survives a filter/data change, and the
      // cached lines showed the previous render's values.
      tipCache.clear()
    }
    let tipPage = tipPageCache.get(hit.id)
    if (tipPage === undefined) {
      const result = await backend.tooltipPage(reportId, pageId, hit.id)
      if (hoverId !== hit.id || rendered?.generation !== generation) return
      tipPage = result.ok ? result.value : null
      tipPageCache.set(hit.id, tipPage)
    }
    if (tipPage) {
      tip = { lines: [], text: null, code: null, warn: false, page: tipPage, x, y }
      return
    }
    let lines = tipCache.get(hit.id)
    if (!lines) {
      const result = await backend.visualTooltip(reportId, pageId, hit.id)
      if (!result.ok || hoverId !== hit.id || rendered?.generation !== generation) return
      lines = result.value.lines
      tipCache.set(hit.id, lines)
    }
    if (lines.length > 0 && hoverId === hit.id) tip = { lines, text: null, code: null, warn: false, x, y }
  }

  function onpointermove(event: PointerEvent) {
    if (!rendered || (event.target as Element | null)?.closest?.('.chrome-control')) return
    const hit = hitOf(event)
    hoverVisual = hit?.visual ?? null
    const key = hit?.id ?? null
    if (key !== hoverId) {
      hoverId = key
      clearTimeout(tipTimer)
      tip = null
      if (hit) {
        const { clientX, clientY } = event
        tipTimer = setTimeout(() => void showTip(hit, clientX, clientY), hit.kind === 'dataPoint' ? 250 : 500)
      }
    } else if (tip) {
      tip = { ...tip, x: event.clientX, y: event.clientY }
    }
  }

  function onpointerleave() {
    hoverId = null
    hoverVisual = null
    clearTimeout(tipTimer)
    tip = null
  }

  const tipWidth = $derived(tip?.page ? tip.page.width + 2 : 300)
  const tipHeight = $derived(tip?.page ? tip.page.height + 2 : 160)
  const tipLeft = $derived(tip ? Math.max(4, Math.min(tip.x + tipWidth > window.innerWidth ? tip.x - tipWidth : tip.x + 14, window.innerWidth - Math.min(tipWidth, window.innerWidth - 8) - 4)) : 0)
  const tipTop = $derived(tip ? Math.max(4, Math.min(tip.y + tipHeight > window.innerHeight ? tip.y - tipHeight : tip.y + 16, window.innerHeight - Math.min(tipHeight, window.innerHeight - 8) - 4)) : 0)

  $effect(() => {
    const p = tip?.page
    if (!tipPageHost || !p) return
    const el = sanitizeSvg(p.svg, `pbi${++svgSeq}-`)
    if (el) {
      el.setAttribute('width', '100%')
      el.setAttribute('height', '100%')
      el.setAttribute('aria-label', `Tooltip: ${p.displayName}`)
      el.setAttribute('role', 'img')
    }
    tipPageHost.replaceChildren(...(el ? [el] : []))
  })

  // ---------------------------------------------------------------------------------------------
  // Slicer search box and "Clear selections"
  // ---------------------------------------------------------------------------------------------

  let searchEdit = $state<{ visual: string; text: string } | null>(null)
  let searchInput = $state<HTMLInputElement | null>(null)
  let searchTimer: ReturnType<typeof setTimeout> | undefined
  const searchRect = $derived(searchEdit ? (shownPage?.interactions.find((i) => i.visual === searchEdit?.visual)?.search ?? null) : null)

  async function openSearch(it: CanvasInteractionOut) {
    searchEdit = { visual: it.visual, text: it.searchText }
    await tick()
    searchInput?.focus()
    searchInput?.select()
  }

  function applySearch(delay: number) {
    const edit = searchEdit
    if (!edit || !rendered) return
    clearTimeout(searchTimer)
    const { id: reportId } = report
    const { id: pageId } = page
    searchTimer = setTimeout(() => {
      void enqueueCanvas(async () => accept(await run(() => backend.setSlicerSearch(reportId, pageId, edit.visual, edit.text))))
    }, delay)
  }

  function searchKeydown(event: KeyboardEvent) {
    if (!searchEdit) return
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (searchEdit.text) {
        searchEdit.text = ''
        applySearch(0)
      } else searchEdit = null
    } else if (event.key === 'Enter') {
      applySearch(0)
    }
  }

  /** The hovered slicer's "Clear selections" eraser (right end of its header). */
  const eraser = $derived.by(() => {
    const it = shownPage?.interactions.find((i) => i.visual === hoverVisual && i.kind === 'slicer' && i.hasSelection)
    return it?.header ? { visual: it.visual, x: it.header.x + it.header.width - chromeUnits(22), y: it.header.y + 1 } : null
  })

  /** "Apply" buttons of slicers with a pending selection (query reduction: one per slicer). */
  const applyButtons = $derived(
    (shownPage?.interactions ?? [])
      .filter((i) => i.kind === 'slicer' && i.applyButton && i.pending)
      .flatMap((i) => {
        const r = visualInfo.get(i.visual)?.rect
        return r ? [{ visual: i.visual, x: r.x + r.width - chromeUnits(52), y: r.y + r.height - chromeUnits(26) }] : []
      }),
  )

  function applySlicer(visual: string) {
    return enqueueCanvas(async () => {
      if (!rendered || readOnly) return
      const { id: reportId } = report
      const { id: pageId } = page
      accept(await run(() => backend.applySlicers(reportId, pageId, visual)))
    })
  }

  function clearSlicer(visual: string) {
    return enqueueCanvas(async () => {
      if (!rendered || readOnly) return
      const { id: reportId } = report
      const { id: pageId } = page
      accept(await run(() => backend.clearSelections(reportId, pageId, visual)))
    })
  }

  // ---------------------------------------------------------------------------------------------
  // Range ("Between") and relative date slicers
  // ---------------------------------------------------------------------------------------------

  const rangeSlicers = $derived((shownPage?.interactions ?? []).flatMap((i) => (i.range ? [{ visual: i.visual, range: i.range }] : [])))
  const relativeSlicers = $derived((shownPage?.interactions ?? []).flatMap((i) => (i.relative ? [{ visual: i.visual, rel: i.relative }] : [])))
  /** Slider ends a range slicer shows, from its boxes (Before: high only,
   *  After/Single: low only). Handles render from this, not from inside
   *  the box loop, so a missing box can never take the slider with it. */
  const rangeEndsFor = (r: RangeOut): Array<'low' | 'high'> =>
    r.single || (r.lowBox && !r.highBox) ? ['low'] : r.highBox && !r.lowBox ? ['high'] : ['low', 'high']
  /** A handle being dragged (or stepped with the keyboard) and its value. */
  let drag = $state<{ visual: string; which: 'low' | 'high'; value: number } | null>(null)

  const bound = (r: RangeOut, which: 'low' | 'high') => (which === 'low' ? (r.low ?? r.min) : (r.high ?? r.max))
  const handleValue = (visual: string, r: RangeOut, which: 'low' | 'high') => (drag?.visual === visual && drag.which === which ? drag.value : bound(r, which))

  function setRange(visual: string, low: RangeBound | null, high: RangeBound | null) {
    return enqueueCanvas(async () => {
      if (!rendered || readOnly) return
      const { id: reportId } = report
      const { id: pageId } = page
      accept(await run(() => backend.setRange(reportId, pageId, visual, low, high)))
    })
  }

  function commitRange(visual: string, r0: RangeOut, which: 'low' | 'high', value: number) {
    const r = { ...r0, isDate: effectiveIsDate(r0, byName.get(visual)?.fields[0]?.formatString) }
    if (r.single) {
      void setRange(visual, rangeBound(r, value), null)
      return
    }
    const other = which === 'low' ? r.high : r.low
    const otherBound = other == null ? null : rangeBound(r, other)
    const v = rangeBound(r, value)
    void setRange(visual, which === 'low' ? v : otherBound, which === 'low' ? otherBound : v)
  }

  /** The value of a dragged handle, kept between the other handle and the data range (a single value slider's on its steps). */
  function clampHandle(r: RangeOut, which: 'low' | 'high', v: number): number {
    if (r.single) return Math.min(r.max ?? v, Math.max(r.min ?? v, snap(r, v)))
    const lo = which === 'low' ? (r.min ?? v) : (bound(r, 'low') ?? r.min ?? v)
    const hi = which === 'high' ? (r.max ?? v) : (bound(r, 'high') ?? r.max ?? v)
    return Math.min(hi, Math.max(lo, v))
  }

  function handleDown(event: PointerEvent, visual: string, which: 'low' | 'high', r: RangeOut) {
    if (readOnly) return
    event.stopPropagation()
    const value = bound(r, which)
    if (value == null) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    drag = { visual, which, value }
  }

  function handleMove(event: PointerEvent, r: RangeOut) {
    if (!drag) return
    event.stopPropagation()
    const v = valueAt(r, toPage(event).x)
    if (v != null) drag.value = clampHandle(r, drag.which, v)
  }

  function handleUp(event: PointerEvent, r: RangeOut) {
    const d = drag
    drag = null
    if (!d) return
    event.stopPropagation()
    if (d.value !== bound(r, d.which)) commitRange(d.visual, r, d.which, d.value)
  }

  function handleKey(event: KeyboardEvent, visual: string, which: 'low' | 'high', r: RangeOut) {
    const value = bound(r, which)
    if (value == null) return
    const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
    let next: number | undefined
    if (delta) next = value + delta * step(r)
    else if (event.key === 'Home') next = r.min ?? undefined
    else if (event.key === 'End') next = r.max ?? undefined
    if (next == null) return
    event.preventDefault()
    event.stopPropagation()
    next = clampHandle(r, which, next)
    if (next !== value) commitRange(visual, r, which, next)
  }

  function boxChange(event: Event, visual: string, which: 'low' | 'high', r: RangeOut) {
    const input = event.currentTarget as HTMLInputElement
    const text = input.value.trim()
    const isDate = effectiveIsDate(r, byName.get(visual)?.fields[0]?.formatString)
    const v = text === '' ? null : parseRangeInput({ isDate }, text)
    if (text !== '' && v == null) {
      input.value = normalizeRangeText(isDate, which === 'low' ? r.lowText : r.highText)
      return
    }
    if (r.single) {
      void setRange(visual, typeof v === 'number' ? snap(r, v) : v, null)
      return
    }
    const other = which === 'low' ? r.high : r.low
    const otherBound = other == null ? null : rangeBound(r, other)
    void setRange(visual, which === 'low' ? v : otherBound, which === 'low' ? otherBound : v)
  }

  function setRelative(visual: string, rel: RelativeOut, change: { anchor?: RelativeAnchorArg; duration?: number; period?: RelativePeriodArg }) {
    return enqueueCanvas(async () => {
      if (!rendered || readOnly) return
      const anchor = change.anchor ?? rel.anchor
      const duration = Math.max(1, Math.min(100_000, Math.round(change.duration ?? rel.duration ?? DEFAULT_RELATIVE_DURATION)))
      const period = periodFor(anchor, rel.time, change.period ?? rel.period)
      const { id: reportId } = report
      const { id: pageId } = page
      accept(await run(() => backend.setRelativeDate(reportId, pageId, visual, { anchor, duration, period, includeToday: rel.includeToday })))
    })
  }

  // ---------------------------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------------------------

  async function onkeydown(event: KeyboardEvent) {
    // An open context menu takes Esc for itself (its window listener is registered after this one).
    if (event.key !== 'Escape' || event.defaultPrevented || !rendered || menu) return
    const target = event.target as HTMLElement | null
    if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
    if (document.querySelector('[aria-modal="true"]')) return
    tip = null
    const { id: reportId } = report
    const { id: pageId } = page
    if (dropdownIntent.size > 0 || rendered.interactions.some((i) => i.dropdownOpen)) {
      await closeDropdowns()
    } else if (rendered.selections.some((s) => s.kind === 'crossFilter')) {
      await enqueueCanvas(async () => accept(await run(() => backend.clearSelections(reportId, pageId, null))))
    }
  }

  function focusKey(event: KeyboardEvent, v: VisualDto) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onselectvisual(v.id)
      // A dropdown slicer toggles like its button (the click path's
      // header/background rule); other visuals only select.
      const toggle = dropdownToggleHit(
        { id: '', visual: v.name, kind: 'visual' },
        rendered?.interactions.find((i) => i.visual === v.name)?.slicerMode,
      )
      if (toggle && rendered) {
        dropdownIntent = dropdownIntentAfterClick(
          dropdownIntent,
          toggle,
          new Set(rendered.interactions.filter((i) => i.dropdownOpen).map((i) => i.visual)),
        )
        reopenFailures.clear()
        void click(toggle.id, { ctrl: false, shift: false })
      }
      return
    }
    if (!canEdit || locked) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      ondeletevisual?.(v.id)
      return
    }
    if (event.ctrlKey || event.metaKey) return
    const base = visualInfo.get(v.name)?.rect ?? dtoRect(v)
    const edit = keyboardEdit(event.key, event, base, { width, height })
    if (edit) {
      event.preventDefault()
      const r = edit.rect
      if (edit.kind === 'move') onmovevisual?.(v.id, r.x, r.y)
      else onresizevisual?.(v.id, r.x, r.y, r.width, r.height)
    } else if (nudgeDeltaForKey(event.key, event.shiftKey)) {
      event.preventDefault()
    }
  }

  // Focusable visuals (keyboard navigation): visible, non-group, in tab
  // order. Built from the page's visuals, not the render's: a visual just
  // added (a new slicer) is selectable and keyboard-editable at once,
  // before the render that first contains it lands.
  const focusables = $derived(
    page.visuals
      .filter((v) => chromeVisible(v.name, focusVisual) && !v.hidden && !v.isGroup && !v.parentGroup && v.position.width > 0 && v.position.height > 0)
      .map((dto) => {
        const info = visualInfo.get(dto.name)
        return {
          info: {
            name: dto.name,
            rect: info?.rect ?? dtoRect(dto),
            // Document title first: the rendered title is the
            // previous name after a rename until the repaint lands
            // (the a11y label read the old name). Null dto title
            // keeps the rendered automatic title.
            title: dto.title ?? info?.title ?? null,
            visualType: dto.visualType,
            error: info?.error ?? null,
          },
          dto,
        }
      }),
  )
  const selectedRect = $derived(
    selectedName && !chromeVisible(selectedName, focusVisual)
      ? null
      : dragState && dragState.visualId === selectedVisualId
        ? dragState.current
        : selectedName
          ? (visualInfo.get(selectedName)?.rect ?? (selectedDto ? dtoRect(selectedDto) : null))
          : null,
  )

  // Wireframe (browser preview without the Rust backend).
  const label = (v: VisualDto) => v.title ?? v.fields[0]?.displayName ?? visualKind(v.visualType).label
</script>

<svelte:window {onkeydown} onclick={(e) => {
  // The gray surround outside the page is empty canvas too: the
  // page's own onclick never fires there, so a cross-filter could
  // only be cleared by Esc or an empty spot inside the page.
  if (Date.now() < suppressClickUntil) return
  const t = e.target as Element | null
  if (!rendered || !t?.closest?.('.surround') || t.closest('.page')) return
  if (!rendered.selections.some((x) => x.kind === 'crossFilter')) return
  animatedSelected = {}
  animatedSelectedLabels = {}
  const { id: reportId } = report
  const { id: pageId } = page
  void enqueueCanvas(async () => accept(await run(() => backend.clearSelections(reportId, pageId, null))))
}} onpointerdown={(e) => {
  if (dropdownIntent.size === 0 && !rendered?.interactions.some((i) => i.dropdownOpen)) return
  if (pageEl && e.target instanceof Node && pageEl.contains(e.target)) return
  void closeDropdowns()
}} />

<!-- Keyboard: the focusable visual targets below and Esc (window). -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<div
  class="page"
  class:busy={slow}
  bind:this={pageEl}
  style:width={px(width)}
  style:height={px(height)}
  style:--chrome-scale={chrome}
  role="region"
  aria-label={`${report.name} › ${page.displayName}`}
  aria-busy={pending > 0}
  data-page-id={page.id}
  data-data-version={dataVersion}
  data-filter-count={filters?.filters.length ?? 0}
  {onclick}
  {onclickcapture}
  {ondblclick}
  {oncontextmenu}
  {onpointermove}
  onpointerleave={onpointerleave}
>
  {#if gridlines}
    <div class="gridlines" style:background-size={`${SNAP_STEP * zoom}px ${SNAP_STEP * zoom}px`} aria-hidden="true"></div>
  {/if}
  {#if wireframe}
    {#each page.visuals.filter((v) => !v.isGroup && !v.hidden) as v (v.id)}
      <button
        class="wire"
        class:selected={selectedVisualId === v.id}
        style:left={px(v.position.x)}
        style:top={px(v.position.y)}
        style:width={px(v.position.width)}
        style:height={px(v.position.height)}
        onclick={(e) => {
          e.stopPropagation()
          onselectvisual(v.id)
        }}
        title={`${label(v)} (${visualKind(v.visualType).label})`}
      >
        <Icon name={visualKind(v.visualType).icon} size={14} />
        <span>{label(v)}</span>
      </button>
    {/each}
  {:else}
    <div class="svg-layer" bind:this={svgHost}></div>
    {#if shownPage}
      {#each canvasLayers(shownPage.visuals.map((v) => ({ name: v.name, rect: v.rect, hidden: v.hidden, visualType: v.visualType, title: v.title, sortChanged: v.sort?.changed ?? false })), page.visuals, !!shownPage.focus) as info (info.name)}
        {#if info.rect}
          <div
            class="animated-layer"
            data-visual-name={info.name}
            style:left={px(info.rect.x)}
            style:top={px(info.rect.y)}
            style:width={px(info.rect.width)}
            style:height={px(info.rect.height)}
          >
            <!-- Render at page units and scale by zoom, like the fidelity
                 SVG: at Fit the layer box is zoom-shrunk, and an island
                 measuring that box laid out with fixed-px title/axis
                 margins in a 60%-height card — a wide-short chart (Total
                 Revenue) crushed to a 30px plot with stacked axis labels. -->
            <div
              class="animated-scale"
              style:width="{info.rect.width}px"
              style:height="{info.rect.height}px"
              style:transform="scale({zoom})"
            >
            {#key replaySeq[info.name] ?? 0}
            <AnimatedVisual
              reportId={report.id}
              pageId={page.id}
              reportName={report.name}
              pageName={page.name}
              visualName={info.name}
              visualType={info.visualType}
              title={info.title}
              width={Math.max(80, Math.round(info.rect.width))}
              height={Math.max(60, Math.round(info.rect.height))}
              generation={shownPage.generation}
              fields={byName.get(info.name)?.fields ?? []}
              onpointclick={(index, mods, label) => void animatedPointClick(info.name, index, mods ?? { ctrl: false, shift: false }, label)}
              onlegendclick={(series, mods, label) => void animatedLegendClick(info.name, series, mods ?? { ctrl: false, shift: false }, label)}
              {defaultFidelity}
              selectedPoints={animatedSelected[info.name] ?? null}
              crossValues={crossFilterFromSelections(rendered?.selections ?? [])?.visual === info.name
                ? crossFilterFromSelections(rendered?.selections ?? [])?.values ?? null
                : null}
              onselectionrestore={(indices, labels) => {
                if (animatedSelected[info.name]?.length) return
                animatedSelected = { [info.name]: indices }
                animatedSelectedLabels = { [info.name]: labels }
              }}
              sortChanged={info.sortChanged ?? false}
            />
            {/key}
            </div>
          </div>
        {/if}
      {/each}
    {/if}
    <div class="overlay-layer" bind:this={overlayHost}></div>

    <div class="chrome-layer">
      <!-- Fieldless-visual hints wait for the first render. -->
      {#each shownPage ? page.visuals.filter((v) => chromeVisible(v.name, focusVisual) && !v.hidden && !v.isGroup && v.fields.length === 0 && !['textbox', 'image', 'shape', 'basicShape', 'actionButton', 'pageNavigator', 'bookmarkNavigator'].includes(v.visualType)) : [] as v (v.id)}
        <div class="empty-visual" style:left={px(v.position.x)} style:top={px(v.position.y)} style:width={px(v.position.width)} style:height={px(v.position.height)}>
          <span>{visualKind(v.visualType).label}: add fields in the Visualizations pane</span>
        </div>
      {/each}
      {#if selectedRect}
        <div
          class="selected-outline"
          class:editable={canEdit}
          style:left={px(selectedRect.x)}
          style:top={px(selectedRect.y)}
          style:width={px(selectedRect.width)}
          style:height={px(selectedRect.height)}
        >
          {#if canEdit}
            {#each MOVE_EDGES as edge (edge)}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <span
                class={`move-edge ${edge}`}
                aria-hidden="true"
                onpointerdown={(e) => beginDrag(e, 'move')}
                onpointermove={moveDrag}
                onpointerup={endDrag}
                onpointercancel={endDrag}
              ></span>
            {/each}
            {#each RESIZE_HANDLES as h (h)}
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <span
                class={`handle ${h}`}
                aria-hidden="true"
                onpointerdown={(e) => beginDrag(e, h)}
                onpointermove={moveDrag}
                onpointerup={endDrag}
                onpointercancel={endDrag}
              ></span>
            {/each}
          {:else}
            <span class="handle tl"></span><span class="handle tr"></span><span class="handle bl"></span><span class="handle br"></span>
          {/if}
        </div>
      {/if}
      {#if canEdit}
        <span id={editHelpId} class="visually-hidden">Arrow keys move the visual, Alt+arrow keys resize it, add Shift for 10 pixel steps, Delete removes it.</span>
      {/if}
      {#each focusables as { info, dto } (info.name)}
        {#if info.rect}
          <div
            class="focus-target"
            data-visual-name={info.name}
            tabindex="0"
            role="button"
            aria-label={`${info.title ?? visualKind(info.visualType).label} (${visualKind(info.visualType).label})${info.error ? ' — error' : ''}`}
            aria-keyshortcuts={canEdit ? 'ArrowLeft ArrowRight ArrowUp ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown Delete' : undefined}
            aria-describedby={canEdit ? editHelpId : undefined}
            style:left={px(info.rect.x)}
            style:top={px(info.rect.y)}
            style:width={px(info.rect.width)}
            style:height={px(info.rect.height)}
            onkeydown={(e) => focusKey(e, dto)}
          ></div>
        {/if}
      {/each}
      {#if eraser}
        <button
          class="chrome-control eraser"
          style:left={px(eraser.x)}
          style:top={px(eraser.y)}
          title="Clear selections"
          aria-label="Clear selections"
          onclick={(e) => {
            e.stopPropagation()
            void clearSlicer(eraser.visual)
          }}
        >
          <Icon name="close" size={12} />
        </button>
      {/if}
      {#each applyButtons as b (b.visual)}
        <button
          class="chrome-control apply-slicer"
          style:left={px(b.x)}
          style:top={px(b.y)}
          title="Apply the pending selection"
          onclick={(e) => {
            e.stopPropagation()
            void applySlicer(b.visual)
          }}
        >
          Apply
        </button>
      {/each}
      {#if header}
        {@const h = header}
        {@const focused = shownPage?.focus?.visual === h.visual}
        <div
          class="chrome-control drill-header"
          role="toolbar"
          aria-label="Visual header"
          style:left={px(h.x)}
          style:top={px(h.y)}
          style:--header-bg={h.background}
          style:--header-fg={h.foreground}
        >
          {#if h.drill}
            {@const levels = h.drill}
            {#each DRILL_BUTTONS as b (b.action)}
              {@const on = b.action === 'mode' && drillMode.includes(h.visual)}
              <button
                class="drill-button"
                class:on
                title={b.action === 'mode'
                  ? (levels.canDrillDown || on ? b.label : 'Drill mode needs a next level to drill into')
                  : canDrill(levels, b.action, false)
                    ? b.label
                    : b.action === 'up'
                      ? 'Already at the top level'
                      : 'No next level to show'}
                aria-label={b.label}
                aria-pressed={b.action === 'mode' ? on : undefined}
                disabled={b.action === 'mode' ? !levels.canDrillDown && !on : !canDrill(levels, b.action, false)}
                onclick={(e) => {
                  e.stopPropagation()
                  if (b.action === 'mode') toggleDrillMode(h.visual)
                  else void drillAct(report.id, page.id, h.visual, b.action)
                }}
              >
                <Icon name={b.icon} size={12} />
              </button>
            {/each}
          {/if}
          <button
            class="drill-button"
            class:on={focused}
            title={focused ? 'Back to report' : 'Focus mode'}
            aria-label={focused ? 'Back to report' : 'Focus mode'}
            aria-pressed={focused}
            onclick={(e) => {
              e.stopPropagation()
              toggleFocus(h.visual)
            }}
          >
            <Icon name="fitPage" size={12} />
          </button>
          <button class="drill-button" title="More options" aria-label="More options" aria-haspopup="menu" onclick={(e) => openOptions(e, h.visual)}>
            <Icon name="more" size={12} />
          </button>
        </div>
      {/if}
      {#if shownPage?.focus}
        <button
          class="chrome-control back-to-report"
          style:left={px(16)}
          style:top={px(7)}
          onclick={(e) => {
            e.stopPropagation()
            void pageOp(() => backend.focusVisual(report.id, page.id, null))
          }}
        >
          <Icon name="back" size={12} /> Back to report
        </button>
      {/if}
      {#if searchEdit && searchRect}
        <input
          class="chrome-control slicer-search"
          bind:this={searchInput}
          type="search"
          placeholder="Search"
          aria-label="Search the slicer"
          style:left={px(searchRect.x)}
          style:top={px(searchRect.y)}
          style:width={px(searchRect.width)}
          style:height={px(searchRect.height)}
          style:font-size={px(12)}
          bind:value={searchEdit.text}
          oninput={() => applySearch(200)}
          onkeydown={searchKeydown}
          onblur={() => (searchEdit = null)}
          onclick={(e) => e.stopPropagation()}
        />
      {/if}
      {#each rangeSlicers as { visual, range: r } (visual)}
        {#each [['low', r.lowBox], ['high', r.highBox]] as const as [which, box] (which)}
          {#if box}
            {@const v = handleValue(visual, r, which)}
            {@const isDate = effectiveIsDate(r, byName.get(visual)?.fields[0]?.formatString)}
            <input
              class="chrome-control range-box" disabled={readOnly} style:font-size={px(12)}
              type={isDate ? 'date' : 'text'}
              aria-label={r.single ? 'Value' : which === 'low' ? 'Start of the range' : 'End of the range'}
              style:left={px(box.x)}
              style:top={px(box.y)}
              style:width={px(box.width)}
              style:height={px(box.height)}
              value={drag?.visual === visual && drag.which === which && v != null ? rangeText({ isDate }, v) : normalizeRangeText(isDate, which === 'low' ? r.lowText : r.highText)}
              onchange={(e) => boxChange(e, visual, which, r)}
              onkeydown={(e) => {
                if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur()
              }}
              onclick={(e) => e.stopPropagation()}
            />
          {/if}
        {/each}
        {#each rangeEndsFor(r) as which (which)}
          {@const v = handleValue(visual, r, which)}
          {@const t = r.track}
          {#if t && v != null && r.min != null && r.max != null}
            <div
              class="chrome-control range-handle" aria-disabled={readOnly}
              class:dragging={drag?.visual === visual && drag.which === which}
              role="slider"
              tabindex="0"
              aria-label={r.single ? 'Value' : which === 'low' ? 'Range start' : 'Range end'}
              aria-valuemin={r.min}
              aria-valuemax={r.max}
              aria-valuenow={v}
              aria-valuetext={rangeText(r, v)}
              style:left={px(handleX(r, v) - chromeUnits(7))}
              style:top={px(t.y + t.height / 2 - chromeUnits(7))}
              onpointerdown={(e) => handleDown(e, visual, which, r)}
              onpointermove={(e) => handleMove(e, r)}
              onpointerup={(e) => handleUp(e, r)}
              onpointercancel={() => (drag = null)}
              onkeydown={(e) => handleKey(e, visual, which, r)}
              onclick={(e) => e.stopPropagation()}
            ></div>
          {/if}
        {/each}
      {/each}
      {#each relativeSlicers as { visual, rel } (visual)}
        <select
          class="chrome-control relative-box" disabled={readOnly} style:font-size={px(12)}
          aria-label="Relative date anchor"
          style:left={px(rel.anchorBox.x)}
          style:top={px(rel.anchorBox.y)}
          style:width={px(rel.anchorBox.width)}
          style:height={px(rel.anchorBox.height)}
          value={rel.anchor}
          onchange={(e) => void setRelative(visual, rel, { anchor: (e.currentTarget as HTMLSelectElement).value as RelativeAnchorArg })}
          onclick={(e) => e.stopPropagation()}
        >
          <option value="last">Last</option>
          <option value="next">Next</option>
          <option value="this">This</option>
        </select>
        {#if rel.durationBox}
          <input
            class="chrome-control relative-box" disabled={readOnly} style:font-size={px(12)}
            type="number"
            min="1"
            max="100000"
            aria-label="Number of periods"
            style:left={px(rel.durationBox.x)}
            style:top={px(rel.durationBox.y)}
            style:width={px(rel.durationBox.width)}
            style:height={px(rel.durationBox.height)}
            value={rel.duration ?? DEFAULT_RELATIVE_DURATION}
            onchange={(e) => {
              const n = Number((e.currentTarget as HTMLInputElement).value)
              if (Number.isFinite(n) && n >= 1) void setRelative(visual, rel, { duration: n })
            }}
            onclick={(e) => e.stopPropagation()}
          />
        {/if}
        <select
          class="chrome-control relative-box" disabled={readOnly} style:font-size={px(12)}
          aria-label="Relative date period"
          style:left={px(rel.periodBox.x)}
          style:top={px(rel.periodBox.y)}
          style:width={px(rel.periodBox.width)}
          style:height={px(rel.periodBox.height)}
          value={periodFor(rel.anchor, rel.time, rel.period)}
          onchange={(e) => void setRelative(visual, rel, { period: (e.currentTarget as HTMLSelectElement).value as RelativePeriodArg })}
          onclick={(e) => e.stopPropagation()}
        >
          {#each relativePeriods(rel.anchor, rel.time) as o (o.value)}
            <option value={o.value}>{o.label}</option>
          {/each}
        </select>
      {/each}
    </div>

    {#if !shownPage && !failure}
      <!-- First paint (reload, page switch): the page's own visual
           rects as placeholders, known before the render lands,
           instead of a blank white page the render flashes over. -->
      <div class="first-paint" role="status" aria-label="Rendering page">
        {#each firstPaintPlaceholders(page.visuals) as ph (ph.name)}
          <div class="placeholder" aria-hidden="true" style:left={px(ph.rect.x)} style:top={px(ph.rect.y)} style:width={px(ph.rect.width)} style:height={px(ph.rect.height)}></div>
        {/each}
        <span class="updating">Rendering…</span>
      </div>
    {/if}
    {#if slow && shownPage}
      <div class="progress" aria-hidden="true"></div>
      <div class="updating" role="status">Updating…</div>
    {/if}
    {#if failure && !shownPage}
      <div class="failure" role="alert">
        <Icon name="warning" size={20} />
        <p>The page could not be rendered.</p>
        <p class="detail">{failure}</p>
        <button
          onclick={(e) => {
            e.stopPropagation()
            retryLoad()
          }}>Try again</button
        >
      </div>
    {/if}
  {/if}
</div>

{#if tip}
  <div class="tooltip" class:warn={tip.warn} class:page-tip={!!tip.page} role="tooltip" style:left={`${tipLeft}px`} style:top={`${tipTop}px`}>
    {#if tip.page}
      <div class="tip-page" bind:this={tipPageHost} style:width={`${tip.page.width}px`} style:height={`${tip.page.height}px`}></div>
    {/if}
    {#if tip.text}
      <p class="tip-text">{#if tip.warn}<Icon name="warning" size={14} />{/if}{tip.text}</p>
    {/if}
    {#if tip.code}<pre>{tip.code}</pre>{/if}
    {#each tip.lines as l, i (i)}
      <div class="tip-line"><span class="tip-label">{l.label}</span><span class="tip-value">{l.value}</span></div>
    {/each}
  </div>
{/if}

{#if menu}
  <Menu items={menu.items} x={menu.x} y={menu.y} label={menu.label} onclose={() => (menu = null)} />
{/if}

<style>
  .page {
    position: relative;
    flex: none;
    background: #fff;
    box-shadow:
      0 1.6px 3.6px rgb(0 0 0 / 0.13),
      0 0.3px 0.9px rgb(0 0 0 / 0.11);
    user-select: none;
  }

  .svg-layer,
  .overlay-layer,
  .chrome-layer {
    position: absolute;
    inset: 0;
  }

  .svg-layer :global(svg) {
    display: block;
  }

  .animated-layer {
    position: absolute;
    pointer-events: none;
  }

  /* Page-unit box scaled by zoom (see the markup): the island measures
     the unscaled visual, fonts and margins scale with the page. */
  .animated-scale {
    position: absolute;
    left: 0;
    top: 0;
    transform-origin: 0 0;
  }

  /* Popups overflow the page; only the popup itself takes pointer
     events. Above the selection chrome (z 3): the selected slicer's
     outline/handles clipped its popup's Select all row. */
  .overlay-layer {
    z-index: 4;
    pointer-events: none;
  }

  .overlay-layer :global(svg) {
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .overlay-layer :global(.pbi-slicer-popup) {
    pointer-events: auto;
  }

  .page :global([data-hit*='|dataPoint|']),
  .page :global([data-hit*='|slicerItem|']),
  .page :global([data-hit$='|button']),
  .page :global([data-hit*='|navItem|']),
  .page :global(.pbi-expander) {
    cursor: pointer;
  }

  .chrome-layer {
    z-index: 3;
    pointer-events: none;
  }

  .empty-visual {
    position: absolute;
    display: grid;
    place-items: center;
    padding: 8px;
    border: 1.5px dashed var(--color-brand);
    border-radius: 4px;
    background: #eef3f9;
    color: var(--color-text);
    font-size: 12px;
    text-align: center;
    pointer-events: none;
  }

  .selected-outline {
    position: absolute;
    border: 1px solid #8a8886;
    pointer-events: none;
  }

  .selected-outline.editable {
    border-color: var(--color-brand);
  }

  .move-edge {
    position: absolute;
    pointer-events: auto;
    cursor: move;
  }

  /* Inset capped at a share of the box: on a tiny or zoomed-out
     visual (<12px rendered) fixed 6px insets met in the middle
     and the move strip collapsed to nothing. */
  .move-edge.top {
    top: -4px;
    right: min(6px, 30%);
    left: min(6px, 30%);
    height: 8px;
  }

  .move-edge.bottom {
    right: min(6px, 30%);
    bottom: -4px;
    left: min(6px, 30%);
    height: 8px;
  }

  .move-edge.left {
    top: min(6px, 30%);
    bottom: min(6px, 30%);
    left: -4px;
    width: 8px;
  }

  .move-edge.right {
    top: min(6px, 30%);
    right: -4px;
    bottom: min(6px, 30%);
    width: 8px;
  }

  .handle {
    position: absolute;
    width: 6px;
    height: 6px;
    border: 1px solid #605e5c;
    background: #fff;
  }

  .selected-outline.editable .handle {
    width: 7px;
    height: 7px;
    border-color: var(--color-brand);
    pointer-events: auto;
  }

  .tl,
  .nw {
    top: -4px;
    left: -4px;
    cursor: nwse-resize;
  }

  .n {
    top: -4px;
    left: 50%;
    transform: translateX(-50%);
    cursor: ns-resize;
  }

  .tr,
  .ne {
    top: -4px;
    right: -4px;
    cursor: nesw-resize;
  }

  .e {
    top: 50%;
    right: -4px;
    transform: translateY(-50%);
    cursor: ew-resize;
  }

  .br,
  .se {
    right: -4px;
    bottom: -4px;
    cursor: nwse-resize;
  }

  .s {
    bottom: -4px;
    left: 50%;
    transform: translateX(-50%);
    cursor: ns-resize;
  }

  .bl,
  .sw {
    bottom: -4px;
    left: -4px;
    cursor: nesw-resize;
  }

  .w {
    top: 50%;
    left: -4px;
    transform: translateY(-50%);
    cursor: ew-resize;
  }

  /* Keyboard focus only (reading view shows no outline on click). */
  .focus-target {
    position: absolute;
    pointer-events: none;
  }

  .focus-target:focus {
    outline: none;
  }

  .focus-target:focus-visible {
    outline: 2px solid var(--color-brand);
    outline-offset: 1px;
  }

  .chrome-control {
    position: absolute;
    pointer-events: auto;
  }

  .drill-button :global(svg),
  .eraser :global(svg),
  .back-to-report :global(svg) {
    width: calc(12px * var(--chrome-scale, 1));
    height: calc(12px * var(--chrome-scale, 1));
  }

  .eraser {
    display: grid;
    place-items: center;
    width: calc(20px * var(--chrome-scale, 1));
    height: calc(20px * var(--chrome-scale, 1));
    padding: 0;
    border: none;
    border-radius: 2px;
    background: var(--header-bg, rgb(255 255 255 / 0.85));
    color: var(--header-fg, #605e5c);
    cursor: pointer;
  }

  .apply-slicer {
    width: calc(48px * var(--chrome-scale, 1));
    height: calc(22px * var(--chrome-scale, 1));
    padding: 0;
    border: none;
    border-radius: 2px;
    background: #117865;
    color: #fff;
    font: inherit;
    font-size: calc(12px * var(--chrome-scale, 1));
    cursor: pointer;
  }

  .apply-slicer:hover {
    background: #0e6253;
  }

  .eraser:hover {
    background: #f3f2f1;
    color: #252423;
  }

  .drill-header {
    display: flex;
    gap: calc(2px * var(--chrome-scale, 1));
  }

  .drill-button {
    display: grid;
    place-items: center;
    width: calc(20px * var(--chrome-scale, 1));
    height: calc(20px * var(--chrome-scale, 1));
    padding: 0;
    border: none;
    border-radius: 2px;
    background: var(--header-bg, rgb(255 255 255 / 0.85));
    color: var(--header-fg, #605e5c);
    cursor: pointer;
  }

  .drill-button:hover:not(:disabled) {
    background: #f3f2f1;
    color: #252423;
  }

  .drill-button.on {
    background: var(--color-brand);
    color: #fff;
  }

  .back-to-report {
    display: flex;
    align-items: center;
    gap: calc(4px * var(--chrome-scale, 1));
    height: calc(22px * var(--chrome-scale, 1));
    padding: 0 calc(8px * var(--chrome-scale, 1));
    border: none;
    border-radius: 2px;
    background: rgb(255 255 255 / 0.9);
    color: #252423;
    font: inherit;
    font-size: calc(12px * var(--chrome-scale, 1));
    cursor: pointer;
  }

  .back-to-report:hover {
    background: #f3f2f1;
  }

  .drill-button:disabled {
    color: #c8c6c4;
    cursor: default;
  }

  .slicer-search {
    box-sizing: border-box;
    padding: 0 6px 0 24px;
    border: 1px solid var(--color-brand);
    border-radius: 0;
    outline: none;
    background: #fff;
    color: #252423;
    font-family: Selawik, 'Segoe UI', sans-serif;
  }

  .range-box,
  .relative-box {
    box-sizing: border-box;
    padding: 0 4px;
    border: 1px solid #c8c6c4;
    border-radius: 0;
    background: #fff;
    color: #252423;
    font-family: Selawik, 'Segoe UI', sans-serif;
    font-size: 12px;
  }

  .range-box:focus,
  .relative-box:focus {
    border-color: var(--color-brand);
    outline: none;
  }

  .range-handle {
    box-sizing: border-box;
    width: calc(14px * var(--chrome-scale, 1));
    height: calc(14px * var(--chrome-scale, 1));
    border: 1px solid #605e5c;
    border-radius: 50%;
    background: #fff;
    cursor: grab;
    touch-action: none;
  }

  .range-handle.dragging {
    cursor: grabbing;
  }

  .range-handle:focus-visible {
    outline: 2px solid var(--color-brand);
    outline-offset: 1px;
  }

  .first-paint {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .placeholder {
    position: absolute;
    border-radius: 4px;
    background: linear-gradient(100deg, #eef2f7 30%, #f7fafc 50%, #eef2f7 70%);
    background-size: 300% 100%;
    animation: shimmer 1.2s linear infinite;
  }

  @keyframes shimmer {
    from {
      background-position: 100% 0;
    }
    to {
      background-position: 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .placeholder { animation: none; }
  }

  .page.busy .svg-layer {
    opacity: 0.45;
    filter: saturate(0.4);
    transition: opacity 0.15s ease;
  }

  .updating {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 5;
    padding: 4px 12px;
    border-radius: 999px;
    background: #16213a;
    color: #f4f7fc;
    font-size: 12px;
    pointer-events: none;
  }

  .progress {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 4;
    width: 100%;
    height: 2px;
    overflow: hidden;
    background: linear-gradient(90deg, transparent, var(--color-brand), transparent);
    background-size: 40% 100%;
    background-repeat: no-repeat;
    animation: progress 1s ease-in-out infinite;
  }

  @keyframes progress {
    from {
      background-position: -40% 0;
    }
    to {
      background-position: 140% 0;
    }
  }

  .failure {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 24px;
    color: var(--color-text-muted);
    text-align: center;
  }

  .failure p {
    margin: 0;
  }

  .failure .detail {
    max-width: 60ch;
    font-size: 12px;
    word-break: break-word;
  }

  /* Desktop-like visual tooltip: white card, gray labels, dark values. */
  .tooltip {
    position: fixed;
    z-index: 300;
    max-width: 320px;
    padding: 8px 10px;
    border: 1px solid #e1dfdd;
    border-radius: 2px;
    background: #fff;
    box-shadow: 0 3.2px 7.2px rgb(0 0 0 / 0.13), 0 0.6px 1.8px rgb(0 0 0 / 0.11);
    color: #252423;
    font-family: 'Segoe UI', Selawik, sans-serif;
    font-size: 12px;
    pointer-events: none;
  }

  .tooltip.warn {
    max-width: 420px;
  }

  /* A report-page tooltip: the page at its own size. */
  .tooltip.page-tip {
    max-width: calc(100vw - 8px);
    max-height: calc(100vh - 8px);
    overflow: hidden;
    padding: 0;
  }

  .tip-page :global(svg) {
    display: block;
  }

  .tip-line {
    display: flex;
    gap: 12px;
    justify-content: space-between;
    line-height: 18px;
  }

  .tip-label {
    color: #605e5c;
  }

  .tip-value {
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .tip-text {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 0;
    white-space: pre-wrap;
  }

  .warn .tip-text :global(svg) {
    flex: none;
    color: #c50f1f;
  }

  .tooltip pre {
    max-height: 200px;
    margin: 6px 0 0;
    padding: 6px;
    overflow: hidden;
    background: var(--color-code-bg);
    font-family: var(--font-mono);
    font-size: 11px;
    white-space: pre-wrap;
  }

  /* Wireframe (browser preview). */
  .wire {
    position: absolute;
    display: flex;
    align-items: flex-start;
    gap: 5px;
    padding: 6px 8px;
    overflow: hidden;
    border: 1px solid #e6e6e6;
    border-radius: 2px;
    background: #fff;
    color: var(--color-text-muted);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .wire.selected {
    border-color: var(--color-brand);
    box-shadow: inset 0 0 0 1px var(--color-brand);
  }

  .wire :global(svg) {
    flex: none;
  }

  .wire span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .gridlines {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background-image:
      linear-gradient(to right, rgba(29, 78, 121, 0.18) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(29, 78, 121, 0.18) 1px, transparent 1px);
    z-index: 5;
  }
</style>
