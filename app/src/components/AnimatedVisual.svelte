<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import * as backend from '../lib/backend'
  import {
    ANIMATED_THEMES,
    alignTotals,
    animatedFor,
    animatedRenderKey,
    dataPointsKey,
    pointsAreStale,
    pointsLayerVisible,
    isVisualFetchCancelled,
    visualFetchFailureAction,
    baseDatumFilter,
    bklitFits,
    bklitHasTooltip,
    keepsFidelityVisual,
    stripNativeTooltips,
    catalogRows,
    crossTab,
    matrixDiagonalHeader,
    matrixPivot,
    tableBodyRowCount,
    tableHasTotalRow,
    chartData,
    countUpText,
    datumHoverFilter,
    defaultDesignFor,
    designsFor,
    getStyle,
    hoverIndexAt,
    hoverLayout,
    hoverPoints,
    islandSelectedPositions,
    onStyleChange,
    styleChangeAffects,
    plotSlotGeometry,
    fieldFormats,
    formatSeriesValue,
    formatWithString,
    splitTooltipSeries,
    renderAnimated,
    brushSummary,
    cleanUtilities,
    geoIslandFailed,
    isCountryLabel,
    utilityOverlaySvg,
    visualDataReady,
    visualDataRetryDelayAt,
    orderValueSeries,
    isNonAdditiveSeries,
    isShareOmittedSeries,
    tooltipPlacement,
    type ChartData,
    type HoverPoint,
  } from '../lib/animated'
  import { FX_IDS, startEffect } from '../lib/fx'
  import { shownAfterFetch, visualFieldsKey } from '../lib/canvasEdit'
  import { crossSelectionForPoints } from '../lib/dashboard'
  import { geoCoverage } from '../lib/geo'
  import { clearVisualProblems, nextVisualProblemsKey, reportVisualProblems, visualFallbackProblems, type VisualFallback } from '../lib/problems'

  // One visual drawn in Animated style over its fidelity rectangle. Data is
  // the engine's summarized visual data (filters/slicers applied), refetched
  // whenever the page re-renders (generation changes).
  //
  // Hover is the bklit/PowerBA behaviour on every surface (editor Animated,
  // Dashboard): a spring-follow tooltip with category + series + formatted
  // values, a crosshair snapping to the datum, sibling marks dimmed, and
  // slice/bar pop. Charts that run as bklit React islands keep the island's
  // own ChartTooltip (spring panel, crosshair, dots); islands without a
  // data panel (pie/ring/radial/radar/funnel/sparkline) and every SVG chart
  // get the same tooltip from the shared hover model (lib/animated).
  // Pointer events always reach the chart for hover; clicks bubble to the
  // editor canvas (select / cross-filter / context menu) unless a Dashboard
  // cross-filter handler consumes the datum click.
  //
  // Motion: entrance draw-in (bars grow, lines draw, slices pop, stagger),
  // then data changes morph datum geometry old -> new instead of replaying
  // from zero; bklit islands morph through motion because their React root
  // is kept mounted across generations. Effects are live canvas rAF loops.
  let {
    reportId,
    pageId,
    reportName,
    pageName,
    visualName,
    visualType,
    title,
    width,
    height,
    generation,
    forceAnimated = false,
    defaultFidelity = false,
    svgOnly = false,
    fields = [],
    onpointclick,
    onlegendclick,
    selectedPoint = null,
    selectedPoints = null,
    crossValues = null,
    onselectionrestore,
    sortChanged = false,
  }: {
    reportId: number
    pageId: number
    reportName: string
    pageName: string
    visualName: string
    visualType: string
    title: string | null
    width: number
    height: number
    generation: number
    forceAnimated?: boolean
    defaultFidelity?: boolean
    svgOnly?: boolean
    /** Model fields of the visual (format strings for View/Edit parity). */
    fields?: { displayName: string; field: string | null; formatString: string | null; formatStringDefinition?: string | null; role?: string; kind?: string; aggregation?: string | null }[]
    /** Cross-highlight: a category point was clicked (viewer / editor). */
    onpointclick?: (index: number, mods?: { ctrl: boolean; shift: boolean }, label?: string) => void
    /** Legend-field value clicked: cross-filter that series value. */
    onlegendclick?: (series: number, mods?: { ctrl: boolean; shift: boolean }, label?: string) => void
    selectedPoint?: number | null
    /** Ctrl/shift multi-select cross-filter points (data indices). */
    selectedPoints?: number[] | null
    /** Engine cross-filter values when this visual is the source:
     * highlights the datums even when the local selection never
     * learned their indices (set in view mode, then Edit). */
    crossValues?: string[] | null
    /** Reports the indices/labels restored from `crossValues`, so
     * the editor's local selection (Ctrl add/remove maths) starts
     * from the engine's multi-select, not from empty. */
    onselectionrestore?: (indices: number[], labels: string[]) => void
    /** A user sort override is active: keep the backend row order. */
    sortChanged?: boolean
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange((key) => { if (styleChangeAffects(key, reportName, pageName, visualName)) styleVersion++ }))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(reportName, pageName, visualName, defaultFidelity)
  })
  const chartId = $derived(style.chart ?? animatedFor(visualType))
  /** A horizontal bar visual keeps its dimension on the y axis unless the
   * user picked another bar design. */
  // A design picked for another chart (KPI "Dark", Pie "Donut") must not
  // leak into this chart when the tile changes; theme/effect are global.
  // No pick: the fidelity type's own identity (stacked bar/column are
  // stacked, 100% stacked is percent, donut is donut).
  const effDesign = $derived(
    style.design && designsFor(chartId).includes(style.design)
      ? style.design
      : defaultDesignFor(chartId, visualType),
  )
  const themeDef = $derived(ANIMATED_THEMES[style.theme ?? 'Default'] ?? ANIMATED_THEMES.Default)
  /** Legend well bound: series are legend-field category values. */
  const legendSeries = $derived(fields.some((f) => f.role === 'Series'))
  /** Bklit Utility layers enabled in Format visual (paintbrush tab). */
  /** Animated actually owns this visual right now. The template
   * gates on this, not on effect-cleared state: Back to Fidelity
   * (or a type change to a slicer/shape) left the old animated
   * background, utility overlay, brush and datum a11y labels on
   * screen for the frame(s) until the effect cleared svg/points. */
  const animatedActive = $derived(
    forceAnimated || (style.mode === 'animated' && !keepsFidelityVisual(visualType) && fields.length > 0),
  )
  const utilities = $derived(animatedActive ? cleanUtilities(style.utilities) : [])
  let lastData = $state.raw<ChartData | null>(null)
  let brushRange = $state<{ start: number; end: number } | null>(null)
  let brushDrag = $state<number | null>(null)
  let brushedAt = 0
  // Particle Line drag-scatter (bklit Fig. 01): pointer pos in chart px.
  let fxPointer: { x: number; y: number } | null = null
  const brushInfo = $derived(
    utilities.includes('brush') && lastData && brushRange
      ? brushSummary(lastData, brushRange.start, brushRange.end)
      : null,
  )
  function brushIndex(event: PointerEvent): number {
    const el = event.currentTarget as HTMLElement
    const r = el.getBoundingClientRect()
    const n = Math.max(1, lastData?.labels.length ?? 1)
    return Math.max(0, Math.min(n - 1, Math.floor(((event.clientX - r.left) / Math.max(1, r.width)) * n)))
  }

  let svg = $state<string | null>(null)
  let reactHost = $state<HTMLDivElement | null>(null)
  let reactMode = $state(false)
  let host = $state<HTMLDivElement | null>(null)
  let fxCanvas = $state<HTMLCanvasElement | null>(null)
  // First paint is the skeleton on every animated surface: starting
  // unloaded in the editor flashed the fidelity visual (garbled
  // header/country tiles) until the fetch effect flipped loading on.
  let loading = $state(!keepsFidelityVisual(visualType)
    && (forceAnimated || (fields.length > 0 && style.mode === 'animated')))
  /** Island module still importing after data landed: loading flips
   * off at fetch resolve, so without this the overlay unmounted
   * (no svg, no island, not loading) and the fidelity card under
   * it flashed through — country-code tiles before the map. */
  let islandPending = $state(false)
  /** A data/style refetch is in flight over an already-drawn chart:
   * the old values stay visible (dimmed) but must not read as
   * current — KPI/donut sat stale with no sign while neighbouring
   * visuals updated progressively through the serial queue. The
   * Updating badge shows for this state; a pure resize refetch is
   * not stale data and shows no badge. */
  let updating = $state(false)
  /** KPI count-up still running toward the published value: the
   * a11y points already name the true (final) reading, so the
   * host stays aria-busy until the card settles on it instead
   * of announcing a value the card has not reached yet. */
  let counting = $state(false)
  let points = $state<HoverPoint[]>([])
  let pointsChart = $state('')
  let pointsDesign = $state<string | null>(null)
  /** Identity of the data `points` describe (dataPointsKey), set
   * only when the matching chart actually draws. */
  let pointsKey = $state('')
  /** Field identity including aggregation/display name: changing a
   * field's aggregation (Sum -> Average) is new data even when
   * role/field/kind — visualFieldsKey's whole key — are unchanged,
   * and the cached payload must not answer for it. */
  const fieldsKeyNow = $derived(
    `${visualFieldsKey(fields)}|${fields.map((f) => `${f.aggregation ?? ''}:${f.displayName}`).join(',')}`,
  )
  const currentPointsKey = $derived(dataPointsKey({
    identity: `${reportId}|${pageId}`, visualName, generation,
    fieldsKey: fieldsKeyNow, chart: chartId, preserveOrder: sortChanged,
  }))
  /** Old points over new context (page switch, filter generation,
   * rebind, chart change): derived from props, so they read as
   * Updating and stay unclickable from the first frame — an
   * effect flipping `loading` lands a frame later, and a pure
   * resize keeps the key, so its points stay current. */
  const pointsStale = $derived(pointsAreStale(pointsKey, currentPointsKey, points.length > 0))
  let loadError = $state<string | null>(null)
  let retrySeq = $state(0)
  let viewportSeq = $state(0)
  let hoverPoint = $state<number | null>(null)
  /** Cursor in viewport (client) coords: the tooltip is portalled to
   * <body> and fixed-positioned, so no card/editor-canvas overflow or
   * zoom transform can clip it; placement flips/clamps to viewport. */
  let tipPos = $state<{ x: number; y: number } | null>(null)
  let viewport = $state({ w: 1280, h: 800 })
  let tipEl = $state<HTMLDivElement | null>(null)
  let tipSize = $state({ w: 220, h: 84 })
  $effect(() => {
    const el = tipEl
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const w = el.offsetWidth, h = el.offsetHeight
      if (w > 0 && h > 0 && (w !== tipSize.w || h !== tipSize.h)) tipSize = { w, h }
    })
    ro.observe(el)
    return () => ro.disconnect()
  })
  let seq = 0
  /** Last island payload, so a cross-filter selection re-renders the
   * island with selectedIndices (slice/bar highlight in its own shape)
   * instead of an overlay box. */
  let lastCatalog: {
    chart: string
    data: Record<string, unknown>
    design: string
    replayToken: number
    opts: { title?: string | null; theme?: string | null; palette?: string[]; background?: string }
    labels: string[]
    /** Source row per island row (cross-tab cell, else drawn order). */
    sourceIndices: number[]
  } | null = null
  /** Selected datum positions in island `rows` order, by source
   * index — label lookup sent duplicate labels to the first row. */
  const islandSelected = (sourceIndices: readonly number[]): number[] =>
    islandSelectedPositions(sourceIndices, selectedSet)
  let svgSeq = $state(0)
  let lastFetchKey = ''
  /** Last drawn payload + its data identity. A chart/design/effect/
   * theme/utility conversion changes only the drawing, not the
   * data: refetching summarized CSV through the serial ops queue on
   * every tile click was the conversion lag (the old chart sat
   * dimmed until the queue drained). Only a payload that actually
   * drew is cached, so not-ready/empty retry paths still refetch. */
  let dataCache: { key: string; csv: string; totals: { name: string; value: number | null }[]; totalsVisibility: { rowSubtotals: boolean; columnSubtotals: boolean; tableTotals: boolean } } | null = null
  let lastStyleKey = ''
  let lastReplayToken = 0
  let lastRenderedChart = ''
  const formats = $derived(fieldFormats(fields))
  const layout = $derived(hoverLayout(pointsChart || chartId, pointsDesign))
  const islandOwnsTip = $derived(reactMode && bklitHasTooltip(pointsChart))
  const restoredSelection = $derived(
    !pointsStale && crossValues?.length && !selectedPoints?.length && selectedPoint === null
      ? crossSelectionForPoints(crossValues, points)
      : { indices: [] as number[], labels: [] as string[] },
  )
  const selectedSet = $derived(new Set(
    selectedPoints?.length ? selectedPoints
      : selectedPoint !== null ? [selectedPoint]
        : restoredSelection.indices,
  ))
  $effect(() => {
    if (restoredSelection.indices.length)
      onselectionrestore?.(restoredSelection.indices, restoredSelection.labels)
  })
  const selectedPositions = $derived(
    points.map((p, i) => (p.index !== null && selectedSet.has(p.index) ? i : -1)).filter((i) => i >= 0),
  )
  /** Crosshair through the hovered datum slot inside the plot area
   * (axis margins included), in px of the measured host. Splitting the
   * full card into slots put the line right of the bar it marked. */
  const crossSlot = $derived.by(() => {
    if (hoverPoint === null || !points.length) return null
    return plotSlotGeometry(pointsChart || chartId, hoverPoint, points.length, {
      width: renderW, height: renderH, design: pointsDesign, title,
      island: reactMode, seriesCount: points[0]?.rows.length ?? 1,
      labelLengths: points.map((p) => p.label.length),
      // Diagonal matrix headers shift the drawn rows down; the
      // crosshair slot must shift with them.
      diagonalBand: (pointsChart || chartId) === 'matrix' && lastData
        ? matrixDiagonalHeader(lastData, renderW, renderH, title ? 30 : 10, dataCache?.totalsVisibility)?.bandHeight
        : undefined,
      extraRows: lastData && tableHasTotalRow(pointsChart || chartId, lastData, dataCache?.totals, dataCache?.totalsVisibility) ? 1 : 0,
      // Pinned total band position depends on the body-row count.
      bodyRows: lastData ? tableBodyRowCount(pointsChart || chartId, lastData) ?? undefined : undefined,
    })
  })

  // Real host size, measured — the width/height props are caller guesses
  // (DashboardView: position*scale minus padding guesses) and charts
  // rendered at the guess did not fit their card. The host is inset:0
  // of the card body / visual rectangle, so its box IS the chart box.
  let measured = $state<{ w: number; h: number } | null>(null)
  $effect(() => {
    const el = host
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (!r || r.width <= 0 || r.height <= 0) return
      const w = Math.round(r.width)
      const h = Math.round(r.height)
      if (!measured || Math.abs(measured.w - w) > 1 || Math.abs(measured.h - h) > 1)
        measured = { w, h }
    })
    ro.observe(el)
    return () => ro.disconnect()
  })
  const renderW = $derived(measured?.w ?? width)
  const renderH = $derived(measured?.h ?? height)

  // Pie/ring/funnel and bar (small card, multi-series included) run as
  // bklit islands on the full data (rows + realData): catalog counting
  // centre, slice/bar hover pop and data labels live there, and forcing
  // SVG killed them in both editor and viewer. bklitFits still gates
  // data the island cannot draw whole (negative/multi-series share
  // data) back to SVG. Only charts with no full-data island stay SVG.
  const svgForced = $derived(
    svgOnly ||
      ['kpi', 'card', 'multirow', 'table', 'matrix', 'treemap', 'slicerpanel', 'datepicker'].includes(chartId) ||
      // Share islands used to enforce a 160px minimum donut + legend
      // below, overflowing short visuals; the SVG pie/ring fit the
      // real box. The island now fits short cards itself (micro
      // legend rows, centre-hole floor, square sized to the card), so
      // pie/ring stay islands down to 110px — forcing SVG below 170px
      // lost the counting centre in view mode. Funnel/radar/radial
      // keep the old floor.
      (['pie', 'ring'].includes(chartId) && renderH < 110) ||
      (['funnel', 'radar', 'radial'].includes(chartId) && renderH < 170) ||
      (fields.length >= 3 && ['line', 'area', 'composed'].includes(chartId)),
  )

  const tipPlace = $derived(tipPos
    ? tooltipPlacement(tipPos.x, tipPos.y, viewport.w, viewport.h, tipSize.w, tipSize.h)
    : null)
  /** Move the tooltip node to <body>: inside the card it was clipped
   * by overflow:hidden (editor treemap at 59% zoom, small cards). */
  function portal(node: HTMLElement) {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }

  // Scroll replay: a chart rendered off-screen (below the fold in the
  // viewer, or outside the editor canvas viewport) finishes its
  // entrance unseen. When it enters the viewport, rerender once so
  // the entrance plays in front of the user; leaving re-arms it, so
  // each entry replays exactly once and it never loops while visible.
  // The first entry before the first render does not count: that
  // entrance is already about to play.
  $effect(() => {
    const el = host
    if (!el || typeof IntersectionObserver === 'undefined') return
    // Armed only by an observed exit: starting armed replayed the
    // entrance a second time when a cached/fast render finished
    // before the observer's first (visible) callback.
    let armed = false
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting && en.intersectionRatio >= 0.15) {
          if (armed && untrack(() => (svg || reactMode) && !reduced())) untrack(() => viewportSeq++)
          armed = false
        } else if (!en.isIntersecting) {
          armed = true
        }
      }
    }, { threshold: [0, 0.15] })
    io.observe(el)
    return () => io.disconnect()
  })

  const reduced = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  /** Datum boxes of the current SVG, for morphing into the next render. */
  function captureBoxes(): { x: number; y: number; w: number; h: number }[] {
    if (!host || reactMode) return []
    return [...host.querySelectorAll<SVGGraphicsElement>('svg .datum')].map((el) => {
      try {
        const b = el.getBBox()
        return { x: b.x, y: b.y, w: b.width, h: b.height }
      } catch {
        return { x: 0, y: 0, w: 0, h: 0 }
      }
    })
  }

  /** Morph datum geometry from the previous render (slicer/filter change),
   * bklit-style, instead of replaying the entrance from zero. */
  function playMorph(root: HTMLElement, prev: { x: number; y: number; w: number; h: number }[], suppressEntrance = false) {
    const els = [...root.querySelectorAll<SVGGraphicsElement>('svg .datum')]
    // The fresh SVG's CSS draw-in (grow/fade/pop) would mask the morph
    // and replay the diagonal cascade from zero on every slicer
    // change — suppress it on a filter update even when no datum
    // actually moves (matrix/table rows have no morph geometry).
    // The class stays until the next entrance draw removes it
    // (drawSvg): removing it on a timer restarted the CSS
    // animations from zero, so matrix heat cells faded out and
    // cascaded again ~720ms after every filter change.
    if (suppressEntrance) root.classList.add('morphing')
    if (reduced() || !prev.length || !els.length) return false
    root.classList.add('morphing')
    let moved = false
    els.forEach((el, i) => {
      let b: DOMRect
      try {
        b = el.getBBox() as unknown as DOMRect
      } catch {
        return
      }
      const p = prev[Math.min(i, prev.length - 1)]
      if (!p.w || !p.h || !b.width || !b.height) return
      const dx = p.x + p.w / 2 - (b.x + b.width / 2)
      const dy = p.y + p.h / 2 - (b.y + b.height / 2)
      const sx = Math.min(3, Math.max(0.05, p.w / b.width))
      const sy = Math.min(3, Math.max(0.05, p.h / b.height))
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02) return
      moved = true
      el.style.transformBox = 'fill-box'
      el.style.transformOrigin = 'center'
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          { transform: 'translate(0, 0) scale(1, 1)' },
        ],
        { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' },
      )
    })
    return moved
  }

  /** Entrance motion on the freshly injected SVG (powerba-anim timings). */
  function playEntrance(root: HTMLElement, horizontal: boolean) {
    if (reduced()) return
    const ease = 'cubic-bezier(.22,1,.36,1)'
    root.querySelectorAll<SVGElement>('.bar').forEach((el, i) => {
      el.style.transformBox = 'fill-box'
      el.style.transformOrigin = horizontal ? '0% 50%' : '50% 100%'
      el.animate(
        horizontal
          ? [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }]
          : [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
        { duration: 900, delay: Math.min(i * 36, 540), easing: ease, fill: 'backwards' },
      )
    })
    root.querySelectorAll<SVGElement>('.line').forEach((el) => {
      const path = el as unknown as SVGGeometryElement
      let len = 1200
      try {
        len = path.getTotalLength()
      } catch {
        /* keep default */
      }
      el.style.strokeDasharray = String(len)
      el.animate(
        [{ strokeDashoffset: String(len) }, { strokeDashoffset: '0' }],
        { duration: 1100, easing: ease, fill: 'backwards' },
      )
    })
    // Fade/pop end at the element's own opacity attribute: animating
    // to 1 flashed translucent table row bars / heat datums saturated.
    const ownOpacity = (el: SVGElement) => el.getAttribute('opacity') ?? '1'
    // WAAPI delay mirrors the inline CSS animation-delay (matrix
    // diagonal, pie slices): DOM-index delays ended before the CSS
    // animation, which then reapplied its from-state (opacity 0 /
    // scale .6, fill both) and re-popped late slices/cells.
    const inlineDelay = (el: SVGElement, fallback: number) => {
      const raw = parseFloat(el.style.animationDelay)
      return Number.isFinite(raw) ? Math.min(raw, 560) : fallback
    }
    root.querySelectorAll<SVGElement>('.pop').forEach((el, i) => {
      el.style.transformBox = 'fill-box'
      el.style.transformOrigin = 'center'
      el.animate(
        [
          { transform: 'scale(.6)', opacity: '0' },
          { transform: 'scale(1)', opacity: ownOpacity(el) },
        ],
        { duration: 600, delay: inlineDelay(el, Math.min(i * 70, 560)), easing: ease, fill: 'backwards' },
      )
    })
    root.querySelectorAll<SVGElement>('.fade').forEach((el, i) => {
      el.animate([{ opacity: '0' }, { opacity: ownOpacity(el) }], {
        duration: 800,
        delay: inlineDelay(el, Math.min(i * 50, 500)),
        easing: ease,
        fill: 'backwards',
      })
    })
  }

  /** Visible text of an SVG <text> without its <title> child.
   * textContent includes the title, so restoring it duplicated every
   * table value ("$25.6K$25.6K", "20242024"). */
  function visibleText(el: Element): string {
    const clone = el.cloneNode(true) as Element
    clone.querySelector('title')?.remove()
    return clone.textContent ?? ''
  }
  /** Set an SVG <text>'s visible text, keeping its <title> tooltip. */
  function setSvgText(el: Element, text: string) {
    const title = el.querySelector(':scope > title')
    if (!title) { el.textContent = text; return }
    for (const node of [...el.childNodes]) if (node !== title) node.remove()
    el.appendChild(document.createTextNode(text))
  }

  /** KPI count-up that always lands on the true value. The old tick
   * was tied to the render seq: a resize/scroll-replay/filter rerun
   * bumped seq mid-count and froze the card at $0/blank until the
   * refetch landed (and forever if rAF stalled in a background tab).
   * Now the token is per element, a replaced SVG disconnects the old
   * node, and a safety timer forces the final text. */
  function playCountUp(root: HTMLElement, _mine: number) {
    void _mine
    root.querySelectorAll('.countup').forEach((el) => {
      const target = Number(el.getAttribute('data-value') ?? 0)
      const fmt = el.getAttribute('data-format') || null
      const token = ((el as unknown as { __cu?: number }).__cu ?? 0) + 1
      ;(el as unknown as { __cu?: number }).__cu = token
      const current = () => (el as unknown as { __cu?: number }).__cu === token && el.isConnected
      const finalText = countUpText(target, target, fmt)
      if (reduced() || !Number.isFinite(target)) {
        setSvgText(el, Number.isFinite(target) ? finalText : formatWithString(target, fmt))
        return
      }
      // Start from the count-up's first frame, not the final text the
      // SVG carries: no flash of the end value, then a jump to ~0.
      setSvgText(el, countUpText(0, target, fmt))
      const t0 = performance.now()
      const tick = (t: number) => {
        if (!current()) return
        const f = Math.min(1, Math.max(0, (t - t0) / 950))
        const v = target * (1 - Math.pow(1 - f, 3))
        setSvgText(el, f < 1
          ? countUpText(Number.isInteger(target) ? Math.round(v) : v, target, fmt)
          : finalText)
        if (f < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      setTimeout(() => { if (current()) setSvgText(el, finalText) }, 1200)
    })
  }

  // Selection/hover highlight follows the datum's own shape — slice
  // pop + outline, bar lift + outline, point ring, funnel segment —
  // with siblings dimmed. Never a generic box over the plot (the old
  // orange selected-band sat right of the bar and covered donuts).
  // Datum identity comes from data-index (drawn position); older marks
  // without it repeat per series in DOM order.
  $effect(() => {
    void svg
    const hovered = hoverPoint
    const selected = selectedPositions
    const active = hovered !== null ? [hovered] : selected
    if (!host || reactMode || !points.length) return
    const chart = pointsChart || chartId
    host.querySelectorAll<SVGElement>('svg .datum').forEach((el, i) => {
      const idx = el.dataset.index !== undefined ? Number(el.dataset.index) : i % points.length
      const mine = active.includes(idx)
      const isSelected = selected.includes(idx)
      el.style.transition = 'opacity .18s ease, filter .18s ease, transform .18s cubic-bezier(.22,1,.36,1)'
      // Translucent datums (table data-bar .16, matrix hit-rect 0) keep
      // their own opacity: dimming siblings to .28 made them MORE
      // opaque than the active row and revealed the matrix rect.
      const ownOpacity = Number(el.getAttribute('opacity') ?? 1)
      // Matrix/table hit-rect is opacity 0: the active row showed no
      // highlight at all. Paint it as a translucent row band.
      el.style.opacity = mine && ownOpacity === 0 && (chart === 'matrix' || chart === 'table')
        ? '0.12'
        : ownOpacity <= 0.2 || !active.length || mine ? '' : '0.28'
      // Base = the baked-in design filter with any hover layers from a
      // previous pass stripped (baseDatumFilter): reading the live
      // inline filter as the base stacked one brightness + shadow
      // layer per hover and left the stack behind on mouse-leave.
      // One assignment, composed from the stripped base: repeated
      // hover is idempotent, leaving restores exactly the base.
      const baseFilter = baseDatumFilter(el.getAttribute('style'))
      el.style.filter = datumHoverFilter(baseFilter, active.length > 0 && mine, el.dataset.mid !== undefined)
      // Outline on the shape itself for a cross-filter selection.
      el.style.stroke = isSelected ? '#f97316' : ''
      el.style.strokeWidth = isSelected ? '2.5' : ''
      if (active.length && mine) {
        // The entrance CSS animation (fill both) would override the
        // inline pop transform; hovering ends it.
        el.style.animation = 'none'
        el.style.transformBox = 'fill-box'
        if (chart === 'bar' && pointsDesign === 'Horizontal') {
          el.style.transformOrigin = '0% 50%'
          el.style.transform = 'translateX(3px)'
        } else if (chart === 'bar' || chart === 'composed') {
          el.style.transformOrigin = '50% 100%'
          el.style.transform = el.tagName === 'circle' ? 'scale(1.7)' : 'translateY(-3px)'
        } else if (el.tagName === 'circle') {
          el.style.transformOrigin = 'center'
          el.style.transform = 'scale(1.7)'
        } else if (el.dataset.mid !== undefined) {
          // Donut/pie slice: pop outward along its mid angle with a
          // glow, the bklit translate hover, not a centre scale.
          const mid = Number(el.dataset.mid)
          el.style.transformOrigin = 'center'
          el.style.transform = `translate(${Math.cos(mid) * 8}px, ${Math.sin(mid) * 8}px) scale(1.02)`
          // Shadow is part of the single datumHoverFilter assignment
          // above (pieSlice), not a second filter write here.
        } else {
          // Funnel segment / tile: pop from its own centre.
          el.style.transformOrigin = 'center'
          el.style.transform = 'scale(1.045)'
        }
      } else {
        // Leave / sibling: pop transform fully removed (filter and
        // opacity already restored above), nothing accumulates.
        el.style.transform = ''
        el.style.transformOrigin = ''
      }
    })
  })

  // SVG fallback counting: bar data labels count up on hover, and the
  // pie/ring centre counts from the total to the hovered slice (and
  // back), naming the slice — the catalog behaviour, in SVG too.
  let countToken = 0
  /** Last centre value shown: a design/style re-render replaces the
   * SVG node, and counting from its fresh dataset restarted the
   * centre at 0 on every design change. */
  let centreShown: number | null = null
  $effect(() => {
    void svg
    const hp = hoverPoint
    if (!host || reactMode) return
    const mine = ++countToken
    const animateText = (el: Element, target: number, fmt: string | null, dur = 450, shownText?: string) => {
      // Land exactly on the visible cell/label text: countUpText's
      // compact form replaced an exact matrix value on hover and
      // jumped back on leave.
      const finalText = shownText ?? countUpText(target, target, fmt)
      const node = el as HTMLElement
      if (reduced()) {
        node.dataset.shown = String(target)
        setSvgText(el, finalText)
        return
      }
      // Count from the value currently shown (entrance: 0 -> total;
      // hover: total -> slice; leave: slice -> total), never restart
      // from 0 on every hover like the old tick did.
      // centreShown is donut-centre state only; it leaked into the
      // first matrix/bar label after a chart conversion.
      const from = Number(node.dataset.shown
        ?? (el.classList.contains('pie-center') ? centreShown ?? 0 : 0))
      const t0 = performance.now()
      const tick = (t: number) => {
        if (mine !== countToken || !el.isConnected) return
        const f = Math.min(1, Math.max(0, (t - t0) / dur))
        const v = from + (target - from) * (1 - Math.pow(1 - f, 3))
        node.dataset.shown = String(v)
        if (el.classList.contains('pie-center')) centreShown = v
        setSvgText(el, f < 1 ? countUpText(v, target, fmt, from) : finalText)
        if (f < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
      // rAF can stall (background tab): never leave a transient value.
      setTimeout(() => {
        if (mine === countToken && el.isConnected) {
          node.dataset.shown = String(target)
          if (el.classList.contains('pie-center')) centreShown = target
          setSvgText(el, finalText)
        }
      }, dur + 250)
    }
    host.querySelectorAll<SVGElement>('svg .bar-label').forEach((el) => {
      const target = Number(el.dataset.value ?? 0)
      el.dataset.text ??= visibleText(el)
      if (hp !== null && Number(el.dataset.index) === hp)
        animateText(el, target, el.dataset.format || null, 450, el.dataset.text)
      else { delete el.dataset.shown; setSvgText(el, el.dataset.text) }
    })
    const center = host.querySelector<SVGElement>('svg .pie-center')
    // No centre total (non-additive measure, engine total missing):
    // the centre reads — and must not count toward an invented sum.
    if (center && center.dataset.value === '' && hoverPoint === null) {
      setSvgText(center, '—')
      centreShown = null
      return
    }
    const centerLabel = host.querySelector<SVGElement>('svg .pie-center-label')
    if (center) {
      const total = Number(center.dataset.value ?? 0)
      const slice = hp !== null
        ? host.querySelector<SVGElement>(`svg .datum[data-index="${hp}"]`)
        : null
      const target = slice ? Number(slice.dataset.value ?? total) : total
      // Solid pie: centre text only while a slice is hovered.
      const solid = center.getAttribute('opacity') === '0'
      if (solid && hp === null) {
        center.style.opacity = '0'
        setSvgText(center, '')
        if (centerLabel) { centerLabel.style.opacity = '0'; setSvgText(centerLabel, '') }
        return
      }
      const entered = centreShown !== null
      center.dataset.entered = '1'
      if (centreShown !== null && center.dataset.shown === undefined)
        center.dataset.shown = String(centreShown)
      animateText(center, target, center.dataset.format || null, entered ? 450 : 950)
      if (solid) {
        center.style.opacity = '1'
        if (centerLabel) centerLabel.style.opacity = '1'
      }
      if (centerLabel) {
        const text = hp !== null && points[hp] ? points[hp].label : center.dataset.label ?? ''
        // Fit the hover category to the hole (data-hole from the
        // renderer): the raw label overflowed over the slices.
        const hole = Number(centerLabel.dataset.hole ?? 0)
        centerLabel.dataset.fs ??= String(parseFloat(centerLabel.style.fontSize) || 10)
        const baseFs = Number(centerLabel.dataset.fs)
        if (hole > 0 && text) {
          const fs = Math.max(6.5, Math.min(baseFs, (hole * 2 - 8) / Math.max(1, text.length * 0.58)))
          centerLabel.style.fontSize = `${fs}px`
          const maxChars = Math.max(4, Math.floor((hole * 2 - 8) / (fs * 0.58)))
          setSvgText(centerLabel, text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text)
        } else {
          centerLabel.style.fontSize = `${baseFs}px`
          setSvgText(centerLabel, text)
        }
      }
    }
    return () => { countToken++ }
  })

  function updateHover(e: PointerEvent) {
    if (!host) return
    // Progressive refresh: the drawn values are the previous filter
    // context. A hover tooltip naming them as current is stale
    // data; the Updating badge + dimming carry the state instead.
    if (pointsStale && (svg || reactMode)) { clearHover(); return }
    const r0 = host.getBoundingClientRect()
    if (r0.width && r0.height) fxPointer = { x: e.clientX - r0.left, y: e.clientY - r0.top }
    if (!points.length) return
    const r = host.getBoundingClientRect()
    if (!r.width || !r.height) return
    const xFrac = (e.clientX - r.left) / r.width
    const yFrac = (e.clientY - r.top) / r.height
    hoverPoint = hoverIndexAt(pointsChart || chartId, points, xFrac, yFrac, {
      design: pointsDesign, width: r.width, height: r.height, title, island: reactMode,
    })
    viewport = { w: window.innerWidth, h: window.innerHeight }
    tipPos = { x: e.clientX, y: e.clientY }
  }

  function clearHover() {
    fxPointer = null
    hoverPoint = null
    tipPos = null
  }

  // The tooltip is portalled to <body> and fixed to the viewport.
  // On touch there is no pointerleave: tapping a KPI card, then
  // scrolling to the Store map, left that card's "Return Rate"
  // tooltip floating over the globe. Scrolling or tapping outside
  // this visual clears it; the geo island owns its own tooltip.
  $effect(() => {
    const onScroll = () => clearHover()
    const onDown = (e: PointerEvent) => {
      if (host && e.target instanceof Node && !host.contains(e.target)) clearHover()
    }
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('pointerdown', onDown, { capture: true })
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true })
      window.removeEventListener('pointerdown', onDown, { capture: true })
    }
  })

  /** The fx canvas keeps its last frame until cleared: switching from
   * Live/an effect to Gauge/KPI/Table (or back to Fidelity) left the
   * effect painted over the new chart. */
  function clearFx() {
    const ctx = fxCanvas?.getContext('2d')
    if (fxCanvas && ctx) ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height)
  }

  /** Really unmount the React island. Hiding it kept its rAF/motion
   * loops (Live) running and its stale DOM ready to repaint over the
   * SVG charts that replaced it. */
  function unmountIsland() {
    const api = (window as unknown as { PowerBABklit?: { unmount?: (el: Element) => void } }).PowerBABklit
    if (reactHost) api?.unmount?.(reactHost)
    reactMode = false
  }

  const problemsKey = nextVisualProblemsKey(`visual:${reportName}/${pageName}/${visualName}`)
  onDestroy(() => {
    unmountIsland()
    clearFx()
    clearVisualProblems(problemsKey)
  })

  // Component reuse across pages/visuals (same card id): per-visual
  // animated state must not carry over — the donut centre counted
  // from the previous visual's total, a brush range and hover
  // points of the old chart stayed live over the new one. The drawn
  // chart itself goes too: it is another page's values, not this
  // visual's previous reading, and it sat on the new page unbadged
  // (the fetch key carried no page identity, so the refetch read as
  // a resize and `updating` stayed false). Skeleton until the new
  // page's data lands, like a fresh mount.
  let identityKey = ''
  $effect(() => {
    const key = `${reportId}|${pageId}|${visualName}`
    if (identityKey && key !== identityKey) {
      centreShown = null
      brushRange = null
      brushDrag = null
      points = []
      pointsKey = ''
      pointsChart = ''
      pointsDesign = null
      lastData = null
      lastCatalog = null
      dataCache = null
      lastRenderedChart = ''
      lastFetchKey = ''
      lastStyleKey = ''
      svg = null
      unmountIsland()
      clearFx()
      islandPending = false
      updating = false
      counting = false
      loadError = null
      loading = true
      clearHover()
      host?.classList.remove('morphing')
    }
    identityKey = key
  })

  // Fallback diagnostics for the Problems panel: a visual drawn as
  // something other than what was picked (non-geo list, SVG map,
  // empty card, truncated labels) must say so there, not silently.
  // The island reports its own non-geo/hatch states (it alone knows
  // geocoded places and the world country count).
  $effect(() => {
    // While data or the island is still loading, keep the last
    // reported state: reporting the transient empty/SVG state made
    // Problems entries appear and disappear on every refetch with no
    // change to the document.
    if (loading || islandPending) return
    const fallbacks: VisualFallback[] = []
    const name = title ?? visualName
    const labels = lastData?.labels ?? []
    if (!loading && loadError) {
      fallbacks.push({ kind: 'empty', visual: name, chart: chartId, detail: loadError })
    } else if (!loading && labels.length) {
      const geo = chartId === 'globe' || chartId === 'globebklit' || chartId === 'choropleth'
      if (geo && svg && !reactMode) {
        const matched = labels.filter((l) => isCountryLabel(String(l))).length
        if (!geoCoverage(labels.length, matched))
          fallbacks.push({ kind: 'non-geo', visual: name, chart: chartId, total: labels.length, matched })
        else
          fallbacks.push({ kind: 'svg-fallback', visual: name, chart: chartId, detail: 'map data unavailable' })
      }
      if (['bar', 'line', 'area', 'composed', 'candlestick'].includes(chartId) && labels.length >= 4) {
        const slot = renderW / labels.length
        const truncated = labels.filter((l) => String(l).length * 5.8 > slot - 4).length
        if (truncated >= 3 && truncated * 2 >= labels.length)
          fallbacks.push({ kind: 'truncated-labels', visual: name, chart: chartId, total: labels.length, truncated })
      }
    }
    reportVisualProblems(problemsKey, visualFallbackProblems(fallbacks))
  })

  // Cross-filter selection on an island chart: re-render the island
  // with the new selectedIndices so it highlights the datum itself
  // (slice pop/outline, bar outline/lift, point ring + dim siblings).
  // Same replayToken/key, so the entrance does not replay. No overlay
  // box is drawn over island or SVG charts anymore.
  $effect(() => {
    void selectedSet
    if (!reactMode || !reactHost || !lastCatalog) return
    const api = (window as unknown as { PowerBABklit?: { renderCatalog: (el: Element, t: string, d: unknown, design: string, replayToken?: number, opts?: { title?: string | null; theme?: string | null; palette?: string[]; background?: string }) => boolean } }).PowerBABklit
    api?.renderCatalog(
      reactHost,
      lastCatalog.chart,
      { ...lastCatalog.data, selectedIndices: islandSelected(lastCatalog.sourceIndices) },
      lastCatalog.design,
      lastCatalog.replayToken,
      lastCatalog.opts,
    )
  })

  $effect(() => {
    const gen = generation
    void gen
    void retrySeq
    void viewportSeq
    // Resize re-renders at the measured host size (the width/height
    // props are only the pre-measure guess). A pure resize keeps the
    // fetch key, so it debounces below instead of refetching per pixel.
    const width = renderW
    const height = renderH
    // Slicers and decorative visuals keep their fidelity rendering in
    // Animated style: covering a slicer with a text panel broke filtering.
    // Exact types only: a substring test for "shape" also matched
    // shapeMap, leaving every filled map a blank card (Revenue
    // Opportunities / Regional Sales). Maps animate as choropleth/globe.
    const keepFidelity = keepsFidelityVisual(visualType)
    if (keepFidelity || (!forceAnimated && fields.length === 0) || (!forceAnimated && style.mode !== 'animated')) {
      svg = null
      islandPending = false
      updating = false
      counting = false
      unmountIsland()
      clearFx()
      loading = false
      loadError = null
      points = []
      pointsKey = ''
      pointsChart = ''
      lastRenderedChart = ''
      clearHover()
      return
    }
    // First load shows a skeleton; a refetch keeps the current chart on
    // screen (dimmed) so the new data morphs from it, bklit-style.
    loading = true
    loadError = null
    // Pending/counting state belongs to the run that set it: a
    // superseded island import returns without clearing either,
    // and this run must not inherit its skeleton/aria-busy.
    islandPending = false
    counting = false
    const mine = ++seq
    const chart = chartId
    // A catalog pick (style.chart) is an explicit conversion: it may
    // draw the visual's only magnitude even when that measure sits
    // in the Tooltips well (filled map -> Sankey). Auto-convert
    // keeps the tooltip-only labels-only rule.
    const explicitPick = style.chart !== null
    if (lastRenderedChart && lastRenderedChart !== chart) {
      // A different chart type: keep the previous chart on screen until
      // the new one is ready, then swap atomically (drawSvg / island
      // render replaces it). Only the hover model is stale.
      points = []
      pointsKey = ''
      pointsChart = ''
      clearHover()
    }
    const effect = style.effect
    const utils = cleanUtilities(style.utilities)
    const variant = style.gaugeVariant
    const design = effDesign
    const theme = style.theme ?? null
    let stopFx: (() => void) | null = null
    const fmtMap = formats
    // A pure resize (dragging a visual, rotating the phone) debounces the
    // refetch instead of firing one per pixel; data changes fetch at once.
    const fieldsKey = fieldsKeyNow
    const fetchKey = animatedRenderKey({ generation, styleVersion, retrySeq, viewportSeq, chart, effect, gaugeVariant: variant, design, theme, utilities: utils, visualName, identity: `${reportId}|${pageId}`, fieldsKey, preserveOrder: sortChanged })
    const resizeOnly = fetchKey === lastFetchKey
    lastFetchKey = fetchKey
    updating = !resizeOnly
    // Count-up/entrance only on first load and style/chart changes.
    // A filter generation with the same style updates instantly:
    // replaying the count-up showed false intermediate values on
    // every slicer/cross-filter click (FMCG audit). Same replay
    // token = island re-renders new data without remounting.
    // Design/theme/utility picks restyle the same chart: morph to the
    // new look, never replay entrance + count-up from zero (the KPI
    // and donut centre flashed false intermediate values on a mere
    // Glow/Mono switch). Chart/effect changes still animate in.
    const styleKey = animatedRenderKey({ generation: 0, styleVersion: 0, retrySeq, viewportSeq, chart, effect, gaugeVariant: variant, design: null, theme: null, utilities: [], visualName, identity: `${reportId}|${pageId}` })
    const filterOnly = !resizeOnly && lastRenderedChart === chart && styleKey === lastStyleKey
    lastStyleKey = styleKey
    const replayToken = resizeOnly || filterOnly ? lastReplayToken : mine
    lastReplayToken = replayToken
    let timer: ReturnType<typeof setTimeout> | null = null
    let geoWatch: ReturnType<typeof setTimeout>[] = []
    let islandWatch: ReturnType<typeof setTimeout> | null = null
    const fetchStarted = performance.now()
    const retryDelay = (attempt: number) =>
      visualDataRetryDelayAt(attempt, performance.now() - fetchStarted)
    const dataKey = `${reportId}|${pageId}|${visualName}|${generation}|${fieldsKey}|${sortChanged ? 'sorted' : ''}`
    /** Every terminal outcome settles all busy flags together.
     * Terminal branches used to clear only `loading`, leaving
     * `updating`/`islandPending` from this (or a cancelled) run
     * set with no later run guaranteed to clear them: skeleton,
     * Updating badge and aria-busy stuck over the fidelity
     * visual / failure card. */
    const settleBusy = () => {
      loading = false
      updating = false
      islandPending = false
      counting = false
    }
    const process = (attempt: number, r: Awaited<ReturnType<typeof backend.visualData>>) => {
      if (mine !== seq) return
      // Labels without the bound measure are not ready: hold the skeleton
      // (or the previous true chart) and refetch, never draw Count=1.
      if (r.ok && r.value.csv.trim()) {
        const rawProbe = chartData(r.value.csv)
        rawProbe.totals = alignTotals(rawProbe.series.map((sr) => sr.name), r.value.totals)
        const probe = orderValueSeries(splitTooltipSeries(rawProbe, fields, chart, explicitPick), fields, chart)
        if ((probe.labels.length || probe.series.length) && !visualDataReady(chart, fields, probe)) {
          const retryIn = retryDelay(attempt)
          if (retryIn !== null) { timer = setTimeout(() => { if (mine === seq) start(attempt + 1) }, retryIn); return }
          // Retries exhausted: never leave the previous chart type
          // stuck on screen under the new pick (Globe tile over a
          // bar chart that never swaps). Editor falls back to the
          // fidelity visual, dashboard to its failure card; the
          // next generation/fetch re-renders Animated.
          settleBusy()
          unmountIsland()
          clearFx()
          points = []
          pointsKey = ''
          pointsChart = ''
          lastRenderedChart = ''
          svg = forceAnimated
            ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
            : null
          loadError = forceAnimated ? 'Values have not loaded yet.' : null
          return
        }
      }
      loading = false
      if (!r.ok) {
        // Atomic repaint: a failed refetch (bind/delete/clear/sort
        // raced it) keeps the previous true chart while it retries;
        // only a failure that persists swaps to fidelity (editor) or
        // the failure card with Retry (dashboard), never stale forever.
        // A deliberate cancellation with a chart drawn settles on
        // that chart instead (visualFetchFailureAction): retrying
        // re-queued the pre-mutation query, and the error swap
        // replaced a true chart with a "Cancelled" card while its
        // busy flags stayed set.
        const retryIn = retryDelay(attempt)
        const action = visualFetchFailureAction({
          error: r.error, hasChart: !!(svg || reactMode), retryDelay: retryIn,
        })
        if (action === 'settle-cancelled') { settleBusy(); return }
        if (action === 'retry' && retryIn !== null) {
          loading = true
          timer = setTimeout(() => { if (mine === seq) start(attempt + 1) }, retryIn)
          return
        }
        settleBusy()
        unmountIsland()
        clearFx()
        svg = shownAfterFetch(null, { kind: 'error' })
        loadError = forceAnimated
          ? (isVisualFetchCancelled(r.error) ? 'Values have not loaded yet.' : r.error)
          : null
        points = []
        pointsKey = ''
        pointsChart = ''
        lastRenderedChart = ''
        clearHover()
        return
      }
      // Tooltips-well fields ride along for hover rows only; they
      // must never draw as a series (Margin bars beside Revenue).
      // Engine grand totals align in export order, before the
      // tooltip split / well reorder carry them with their series:
      // aligning after the reorder handed a measure bound to both
      // Value and Target the other well's total. They ride the SVG
      // path too (donut centre, map header/share), not only the
      // island payload.
      const raw = r.value.csv.trim() ? chartData(r.value.csv) : null
      if (raw) raw.totals = alignTotals(raw.series.map((sr) => sr.name), r.value.totals)
      const data: ChartData | null = raw ? orderValueSeries(splitTooltipSeries(raw, fields, chart, explicitPick), fields, chart) : null
      if (!data || (!data.labels.length && !data.series.length)) {
        // No summarized data (textbox/image/button, or query failed):
        // in the editor leave the fidelity visual visible instead of
        // covering it with an opaque "No data" card. Dashboard
        // (forceAnimated) shows the visual title as a card.
        // Header-only can be transient (fetch raced the refresh) or a
        // true empty result (clear/filter to nothing): keep the old
        // chart through a few retries, then swap to the empty state.
        const retryIn = retryDelay(attempt)
        if ((svg || reactMode) && retryIn !== null) {
          loading = true
          timer = setTimeout(() => { if (mine === seq) start(attempt + 1) }, retryIn)
          return
        }
        settleBusy()
        unmountIsland()
        clearFx()
        points = []
        pointsKey = ''
        pointsChart = ''
        lastRenderedChart = ''
        clearHover()
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : shownAfterFetch(null, { kind: 'empty' })
        if (forceAnimated) loadError = 'No values for the current filters.'
        return
      }
      const pal = (ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default).pal
      // Points publish when the matching chart draws (drawSvg /
      // island render), not when data lands: publishing here named
      // the new values — labelled "previous value" — over the old
      // island/SVG for the whole island import, and over the
      // skeleton on first load. Until then the old points stay,
      // stale-keyed and badged Updating.
      const nextPoints = hoverPoints(chart, data, { design, height, width, title, formats: fmtMap, palette: pal, preserveOrder: sortChanged, totals: r.value.totals, totalsVisibility: r.value.totalsVisibility })
      const nextPointsKey = dataPointsKey({
        identity: `${reportId}|${pageId}`, visualName, generation,
        fieldsKey, chart, preserveOrder: sortChanged,
      })
      const publishPoints = () => {
        if (mine !== seq) return
        // lastData (brush totals, utility overlay) swaps with the
        // points, for the same reason: new totals over the old
        // island read as the old chart's current values.
        lastData = data
        points = nextPoints
        pointsKey = nextPointsKey
        pointsChart = chart
        pointsDesign = design
        // Publishing is the settle point: this chart drew, so no
        // busy flag from the fetch/island import may outlive it,
        // and only now is it the last rendered chart (recording
        // it before the island import made a cancelled import
        // read as drawn: the next run kept the old points and
        // suppressed the entrance as a filter-only update).
        lastRenderedChart = chart
        settleBusy()
        clearHover()
      }
      const prevBoxes = captureBoxes()
      const sameChart = lastRenderedChart === chart
      let svgStr: string
      try {
        svgStr = renderAnimated(chart, data, { width, height, title, effect, gaugeVariant: variant, design, theme, formats: fmtMap, utilities: utils, brushRange: untrack(() => brushRange), expectSeries: !visualDataReady(chart, fields, { labels: data.labels, series: [], headers: data.headers, rows: data.rows }), preserveOrder: sortChanged, legendSeries, totals: r.value.totals, totalsVisibility: r.value.totalsVisibility })
      } catch {
        settleBusy()
        unmountIsland()
        clearFx()
        // The failure card replaces the chart: its a11y points must
        // not keep naming the previous visual's values.
        points = []
        pointsKey = ''
        pointsChart = ''
        lastRenderedChart = ''
        clearHover()
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        if (forceAnimated) loadError = 'This visual could not be drawn.'
        return
      }
      // Cache only a payload that actually rendered: caching
      // before renderAnimated poisoned the style-only path with
      // a payload that throws, so every later restyle replayed
      // the failure from cache instead of refetching.
      dataCache = { key: dataKey, csv: r.value.csv, totals: r.value.totals, totalsVisibility: r.value.totalsVisibility }
      // Real bklit React island first (PowerBA stack: React + motion + d3 +
      // Tailwind CSS), exactly as PowerBA renders its catalog — but only
      // when the island draws every category and measure (bklitFits);
      // truncated/fabricated catalog compositions stay in SVG.
      const fxChart = (FX_IDS as readonly string[]).includes(chart)
      const drawSvg = () => {
        unmountIsland()
        clearFx()
        if (!resizeOnly && !filterOnly) svgSeq = replayToken
        // A real entrance draw lifts the morph suppression before
        // the new SVG lands; filter/resize draws keep it (above).
        if (!filterOnly && !resizeOnly) host?.classList.remove('morphing')
        // Surface first, points over it: publishing first put the
        // new a11y values over the previous chart/skeleton for
        // any flush between the two writes.
        svg = svgStr
        publishPoints()
        requestAnimationFrame(() => {
          if (mine !== seq || !host) return
          // Entrance + count-up on first load / style change only;
          // filter updates land on the true value at once.
          if (filterOnly) {
            if (sameChart) playMorph(host, prevBoxes, true)
          } else if (resizeOnly && sameChart) {
            // Resize morphs geometry; when nothing moved it must
            // still not fall through to entrance + count-up (every
            // visual drag replayed bars growing and KPI counting).
            playMorph(host, prevBoxes, true)
          } else {
            playEntrance(host, !!design?.includes('Horizontal'))
            playCountUp(host, mine)
            // Points already name the final KPI reading while the
            // card counts toward it: aria-busy until it lands
            // (playCountUp's own safety timer forces the final
            // text at 1200ms). A superseding run resets counting
            // at its start, so this timer only clears its own.
            if (!reduced() && host.querySelector('.countup')) {
              counting = true
              setTimeout(() => { if (mine === seq) counting = false }, 1250)
            }
          }
          // Live effect loop: the chosen effect, or the chart itself when
          // it is an effect chart (particle / fx-*), as PowerBA renders.
          const fxId =
            effect && (FX_IDS as readonly string[]).includes(effect)
              ? effect
              : (FX_IDS as readonly string[]).includes(chart)
                ? chart
                : null
          // Design 'Glow' is a drop-shadow on the chart's own marks
          // (renderAnimated), never the Warm Glow effect: that canvas
          // drew a radar polygon over e.g. a Rose Donut.
          if (fxId && fxCanvas) stopFx = startEffect(fxCanvas, fxId, data, { width, height, title, pal, pointer: () => fxPointer })
        })
      }
      // Warm Glow is overlay-only (lib/fx.ts draws no geometry or
      // labels), so it rides over the bklit island and the island
      // legend stays; the other effects redraw aligned geometry and
      // still need the SVG path.
      const overlayEffect = effect === 'fx-glow'
      if (!svgForced && !fxChart && (!effect || overlayEffect) && bklitFits(chart, data)) {
        islandPending = true
        // Progressive: the SVG is already computed. If the island
        // bundle import/render takes over 800ms (cold cache, slow
        // device), draw the SVG now and let the island swap in when
        // ready — the skeleton sat past 10s on a cold donut while
        // its data had long landed.
        islandWatch = setTimeout(() => {
          if (mine === seq && islandPending && !reactMode) drawSvg()
        }, 800)
        void (async () => {
          try {
            await import('../bklit/bklit.css')
            await import('../bklit/bklit-entry')
            // The overlay (and its react host) mounts when loading flips
            // on; a fast fetch could beat that flush and the old code
            // returned here, leaving Line/Radar blank from Fidelity.
            // Wait a few frames for the host, then fall back to SVG.
            for (let i = 0; i < 30 && mine === seq && !reactHost; i++)
              await new Promise((r) => requestAnimationFrame(r))
            if (mine !== seq) return
            if (!reactHost) { drawSvg(); return }
            const api = (window as unknown as { PowerBABklit?: { renderCatalog: (el: Element, t: string, d: unknown, design: string, replayToken?: number, opts?: { title?: string | null; theme?: string | null; palette?: string[]; background?: string }) => boolean } }).PowerBABklit
            pal.slice(0, 5).forEach((c, i) => reactHost?.style.setProperty('--chart-' + (i + 1), c))
            // Combo: bars carry the large-magnitude series, line the small
            // one (PowerBA Total Revenue), whatever the export column order.
            const mag = (s?: { values: number[] }) => Math.max(...(s?.values ?? [0]).map(Math.abs), 0)
            const swap = chart === 'composed' && mag(data.series[1]) > mag(data.series[0]) * 10
            const eff = swap ? [data.series[1], data.series[0]] : data.series
            // Island draws CSV order; hover points sort time-like labels
            // chronologically. Sort the island copy the same way so a
            // click lands on the category under the cursor.
            const tkey = (l: string) => {
              const iso = l.match(/(\d{4})[-\/](\d{1,2})/)
              if (iso) return Number(iso[1]) * 12 + Number(iso[2])
              const mon = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
                .findIndex((m) => l.trim().toLowerCase().startsWith(m))
              const yr = l.match(/(\d{4})/)
              return mon >= 0 ? (yr ? Number(yr[1]) : 0) * 12 + mon + 1 : null
            }
            const keys = data.labels.map((l) => tkey(String(l)))
            const order = !sortChanged && keys.length > 1 && keys.every((k) => k !== null)
              ? data.labels.map((_, i) => i).sort((a, b) => (keys[a]! - keys[b]!) || a - b)
              : data.labels.map((_, i) => i)
            const labels = order.map((i) => data.labels[i])
            const effS = eff.map((sr) => sr ? { ...sr, values: order.map((i) => sr.values[i]) } : sr)
            // Cross-tab visuals: chartData labels keep Dim1 only, so
            // sunburst/sankey get composite Dim1 \u00b7 Dim2 cell labels and
            // heatmap gets the Dim1 x Dim2 matrix — the island then draws
            // the real two dimensions, never a share split.
            // Heatmap axes keep engine/chronological order (matrixPivot);
            // crossTab's total-descending order reversed month columns.
            const ct = chart === 'heatmap' ? (matrixPivot(data) ?? crossTab(data))
              : ['sunburst', 'sankey'].includes(chart) ? crossTab(data) : null
            let islandLabels = labels
            let islandSeries = effS
            let islandSel: number[] | null = null
            let cellFirst: number[] | null = null
            if (ct && chart === 'heatmap') {
              islandLabels = ct.rows
              islandSeries = ct.cols.map((c) => ({
                name: c,
                values: ct.rows.map((r) => ct.cells.get(`${r}\0${c}`) ?? 0),
              }))
              cellFirst = ct.rows.map((r) => ct.cellRows.get(`${r}\0${ct.cols[0]}`)?.first ?? -1)
              islandSel = ct.rows.map((r, i) => ct.cols.some((c) => {
                const seen = ct.cellRows.get(`${r}\0${c}`)
                return seen && selectedSet.has(seen.first)
              }) ? i : -1).filter((i) => i >= 0)
            } else if (ct) {
              const cells: { label: string; value: number; first: number }[] = []
              for (const r of ct.rows) for (const c of ct.cols) {
                const v = ct.cells.get(`${r}\0${c}`)
                if (v === undefined) continue
                cells.push({ label: `${r} \u00b7 ${c}`, value: v, first: ct.cellRows.get(`${r}\0${c}`)?.first ?? -1 })
              }
              islandLabels = cells.map((c) => c.label)
              islandSeries = [{ name: ct.valueName, values: cells.map((c) => c.value) }]
              cellFirst = cells.map((c) => c.first)
              islandSel = cells.map((c, i) => selectedSet.has(c.first) ? i : -1).filter((i) => i >= 0)
            }
            const months = labels.map((l, i) => [
              l,
              effS[0]?.values[i] ?? 0,
              effS[1]?.values[i] ?? 0,
              // qty slot: the line/small series, so Dual Axis and
              // Area + Line draw it instead of an all-zero series.
              effS[1]?.values[i] ?? 0,
            ])
            const cats = labels.map((l, i) => [l, effS[0]?.values[i] ?? 0])
            const seriesNames = (ct && chart === 'heatmap' ? islandSeries : eff).map((sr) => sr?.name ?? '')
            // Same formatter as the SVG labels/hover: a Margin row
            // reads +12.3%, never the raw 0.12 decimal.
            const formatValue = (si: number, v: number) =>
              formatSeriesValue(seriesNames[si], v, fmtMap[seriesNames[si] ?? ''], title)
            // Unhide BEFORE rendering: Measure/ResizeObserver islands
            // (Radar, Pie, Radial) measured a hidden 0x0 host and the
            // entrance finished before the chart ever had a size.
            if (!filterOnly && !resizeOnly) host?.classList.remove('morphing')
            reactMode = true
            svg = null
            clearFx()
            const themeDef2 = ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default
            // Full real data for the island: every category, every
            // series (rows + realData). months/cats stay for catalog
            // charts that still read the legacy shape. selectedIndices
            // are rows positions: the island highlights the datum in
            // its own shape (slice/bar/point), no overlay box here.
            const effIdx = eff.map((sr) => (sr ? data.series.indexOf(sr) : -1))
            const payload: Record<string, unknown> = {
              months, cats, dests: cats, series: seriesNames, formatValue,
              rows: catalogRows(islandLabels, islandSeries.filter((sr): sr is { name: string; values: number[] } => !!sr), cellFirst ?? order),
              // Tooltips-well fields ride along for the island tooltip
              // rows only (never a drawn series): the island owns the
              // bar tooltip, so without this Margin vanished there
              // while the SVG hover showed it. Values in island order.
              tooltipSeries: (data.tooltipSeries ?? []).map((sr) => ({
                name: sr.name,
                values: order.map((i) => sr.values[i] ?? 0),
              })),
              formatTooltipValue: (si: number, v: number) => {
                const name = data.tooltipSeries?.[si]?.name ?? ''
                return formatSeriesValue(name, v, fmtMap[name], title)
              },
              legendSeries,
              // Ratio/average measure: island centre/share must not
              // sum slices into a total (YoY donut centre +25%).
              // Additivity from the bound field's aggregation
              // (a distinct count exports as `Count of …`), name
              // only as fallback. The gauge value series is first
              // after ordering; other island centres read series 0.
              nonAdditive: data.seriesNonAdditive?.[effIdx[0]] || isNonAdditiveSeries(seriesNames[0], fmtMap[seriesNames[0] ?? '']),
              shareOmitted: data.seriesShareOmitted?.[effIdx[0]] || isShareOmittedSeries(seriesNames[0], fmtMap[seriesNames[0] ?? '']),
              seriesRoles: effIdx.map((i) => data.seriesRoles?.[i] ?? null),
              // Grand totals carried with their series (export-order
              // alignment): the geo header counts the KPI reading,
              // not the grouped-row sum, and duplicate measure names
              // keep their own well's total.
              totals: effIdx.map((i) => data.totals?.[i] ?? null),
              realData: true,
              selectedIndices: islandSel ?? islandSelected(order),
            }
            const catalogOpts = { title, theme, palette: pal, background: themeDef2.bg }
            lastCatalog = { chart, data: payload, design: design ?? 'Default', replayToken, opts: catalogOpts, labels, sourceIndices: cellFirst ?? order }
            if (api?.renderCatalog(reactHost, chart, payload, design ?? 'Default', replayToken, catalogOpts)) {
              if (islandWatch) { clearTimeout(islandWatch); islandWatch = null }
              publishPoints()
              islandPending = false
              if (overlayEffect && fxCanvas)
                stopFx = startEffect(fxCanvas, 'fx-glow', data, { width, height, title, pal, pointer: () => fxPointer })
              // Geo islands fetch world geometry at render time.
              // Where that asset is not served (desktop shell, dev
              // server SPA fallback) the island settles on a ranked
              // bar list with "Map data failed to load" — the globe
              // pick reads as a stuck bar chart. Watch for that (or
              // a loading note that never clears) and swap to the
              // SVG globe/choropleth, which needs no fetched file.
              if (chart === 'globe' || chart === 'globebklit' || chart === 'choropleth') {
                const check = (final: boolean) => {
                  if (mine !== seq || !reactMode || !reactHost) return
                  const text = reactHost.textContent ?? ''
                  if (geoIslandFailed(text) || (final && /Loading map/.test(text))) drawSvg()
                }
                geoWatch = [900, 2600, 6500].map((ms, i) =>
                  setTimeout(() => check(i === 2), ms))
              }
              return
            }
            lastCatalog = null
            reactMode = false
          } catch { /* fall through to SVG */ }
          // renderCatalog false, or it threw after reactMode was set for
          // the unhide: either way the SVG fallback must still draw.
          if (mine === seq) drawSvg()
        })()
      } else {
        drawSvg()
      }
    }
    const start = (attempt = 0) => {
      // Style-only conversion: redraw the drawn payload at once
      // instead of queueing a fresh summarized-data fetch. A retry
      // (attempt > 0) always refetches: the cached payload was not
      // ready for the new chart.
      if (attempt === 0 && dataCache?.key === dataKey) {
        process(0, { ok: true, value: { csv: dataCache.csv, totals: dataCache.totals, totalsVisibility: dataCache.totalsVisibility } })
        return
      }
      void backend.visualData(reportId, pageId, visualName, generation, `${fieldsKey}|${sortChanged ? 'sorted' : ''}`)
        .then((r) => { if (mine === seq) process(attempt, r) })
    }
    if (resizeOnly) timer = setTimeout(start, 180)
    else start()
    return () => {
      if (timer) clearTimeout(timer)
      if (islandWatch) clearTimeout(islandWatch)
      geoWatch.forEach(clearTimeout)
      geoWatch = []
      // This run is cancelled (superseded or unmounting): its
      // in-flight fetch/island import will return without
      // touching state, so settle its busy flags here. The
      // next run re-raises loading/updating synchronously in
      // the same flush, before any paint.
      settleBusy()
      // Supersede: invalidate in-flight work and stop the effect loop.
      // The React island root stays mounted so the next generation
      // morphs through motion instead of remounting (draw-in replay);
      // onDestroy unmounts it for real.
      if (seq === mine) seq++
      stopFx?.()
      clearFx()
    }
  })
</script>

{#if animatedActive && (svg || reactMode || loading || islandPending || loadError)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="animated-visual"
    class:hovering={hoverPoint !== null}
    class:interactive={!!onpointclick}
    class:refreshing={(loading || islandPending || pointsStale) && (!!svg || reactMode)}
    bind:this={host}
    style:background={themeDef.bg}
    style:--chart-1={themeDef.pal[0]}
    style:--chart-2={themeDef.pal[1]}
    style:--chart-3={themeDef.pal[2]}
    style:--chart-4={themeDef.pal[3]}
    style:--chart-5={themeDef.pal[4]}
    aria-busy={loading || islandPending || pointsStale || counting}
    onpointermove={updateHover}
    onpointerdown={updateHover}
    onpointerleave={clearHover}
    onclick={(e) => {
      if (Date.now() - brushedAt < 250) return
      // Stale datum click: cross-filtering by the previous context's
      // index filters the wrong category. Let the click bubble to
      // the editor canvas (select) instead of consuming it here.
      if (pointsStale && (svg || reactMode)) return
      // Island chrome (Globe/Map toggle, zoom, facing panel rows)
      // handles its own click; it must not also cross-filter.
      const legendEl = (e.target as Element).closest('[data-legend-index]')
      if (legendEl && onpointclick) {
        const li = Number(legendEl.getAttribute('data-legend-index'))
        const lpt = points.find((p) => p.index === li)
        const legendLabel = legendEl.getAttribute('data-legend-label') ?? lpt?.label
        if (Number.isFinite(li) && li >= 0) { e.stopPropagation(); onpointclick(li, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }, legendLabel); return }
      }
      const seriesEl = (e.target as Element).closest('[data-legend-series]')
      if (seriesEl) {
        e.stopPropagation()
        const si = Number(seriesEl.getAttribute('data-legend-series'))
        if (onlegendclick && Number.isFinite(si) && si >= 0)
          onlegendclick(si, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }, seriesEl.getAttribute('data-legend-label') ?? undefined)
        return
      }
      if ((e.target as Element).closest('button, a, select, input, [role="button"]')) { e.stopPropagation(); return }
      if (!onpointclick || !points.length || !host) return
      const r = host.getBoundingClientRect()
      const idx = hoverIndexAt(pointsChart || chartId, points,
        (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height,
        { design: pointsDesign, width: r.width, height: r.height, title, island: reactMode })
      const pt = idx === null ? null : points[idx]
      if (pt && pt.index !== null) {
        // Datum click consumed here (Dashboard cross-filter, editor
        // cross-filter by animated geometry); other clicks bubble to
        // the canvas for select / slicer / context menu.
        e.stopPropagation()
        onpointclick(pt.index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }, pt.label)
      }
    }}
  >
    <div class="react-island" bind:this={reactHost} hidden={!reactMode}></div>
    {#if svg}
      {#key svgSeq}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
        {@html points.length ? stripNativeTooltips(svg) : svg}
      {/key}
    {/if}
    <canvas class="fx-layer" bind:this={fxCanvas}></canvas>

    {#if (updating || pointsStale) && (loading || islandPending || pointsStale) && (svg || reactMode)}
      <!-- Progressive refresh: this visual's old values are stale
           until its refetch lands (neighbours may already show new
           data). Dimming alone read as current on KPI/donut cards. -->
      <span class="updating-badge" role="status" aria-label="Updating visual">Updating…</span>
    {/if}

    {#if reactMode && utilities.length && lastData}
      <!-- Bklit Utility layers over the island (SVG mode embeds them). -->
      <div class="utility-layer" aria-hidden="true">
        <!-- Overlay geometry follows the drawn data's chart
             (pointsChart), not the incoming pick: during a
             conversion the old island is still on screen and
             new-chart utilities over its data desynced. -->
        {@html stripNativeTooltips(utilityOverlaySvg(pointsChart || chartId, lastData, {
          width: renderW, height: renderH, title, utilities,
          palette: themeDef.pal, ink: themeDef.bg === '#09090b' ? '#e4e4e7' : '#173f5f',
          dark: themeDef.bg === '#09090b', brushRange,
          geoChromeBottom: (pointsChart || chartId) === 'choropleth' ? 44 : 72, legendSeries,
        }))}
      </div>
    {/if}

    {#if utilities.includes('brush') && lastData && (svg || reactMode)}
      <!-- Brush strip drag: select a datum range, totals update live. -->
      <div
        class="brush-hit"
        style:bottom={chartId === 'globe' || chartId === 'globebklit' ? '84px' : chartId === 'choropleth' ? '56px' : '16px'}
        role="slider"
        aria-label="Brush range"
        aria-valuemin="0"
        aria-valuemax={Math.max(0, lastData.labels.length - 1)}
        aria-valuenow={brushInfo?.end ?? 0}
        aria-disabled={pointsStale}
        tabindex={pointsStale ? -1 : 0}
        onpointerdown={(e) => {
          e.stopPropagation()
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          brushDrag = brushIndex(e)
          brushRange = { start: brushDrag, end: brushDrag }
        }}
        onpointermove={(e) => {
          if (brushDrag === null) return
          e.stopPropagation()
          brushRange = { start: brushDrag, end: brushIndex(e) }
        }}
        onpointerup={(e) => {
          if (brushDrag === null) return
          e.stopPropagation()
          brushDrag = null
          brushedAt = Date.now()
        }}
        onkeydown={(e) => {
          const n = lastData?.labels.length ?? 0
          if (!n) return
          const cur = brushRange ?? { start: 0, end: n - 1 }
          if (e.key === 'ArrowLeft') brushRange = { start: cur.start, end: Math.max(cur.start, cur.end - 1) }
          else if (e.key === 'ArrowRight') brushRange = { start: cur.start, end: Math.min(n - 1, cur.end + 1) }
          else if (e.key === 'Escape') brushRange = null
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      ></div>
      {#if brushInfo}
        <div class="brush-summary" role="status">
          <span>{pointsStale ? 'Updating · ' : ''}Brush {brushInfo.label} · {brushInfo.totals.map((t) => `${t.name} ${t.value === null ? '—' : formatSeriesValue(t.name, t.value, formats[t.name], title)}`).join(' · ')}</span>
          <button type="button" aria-label="Clear brush" onclick={(e) => { e.stopPropagation(); brushRange = null }}>×</button>
        </div>
      {/if}
    {/if}

    <!-- No selection box: the datum itself is highlighted (SVG datum
         effect / island selectedIndices), siblings dimmed. -->

    {#if hoverPoint !== null && crossSlot && !islandOwnsTip && (layout === 'x' || layout === 'y')}
      <div
        class="crosshair"
        class:row={layout === 'y'}
        style={layout === 'y'
          ? `top:${crossSlot.top + crossSlot.height / 2}px;left:${crossSlot.left}px;width:${crossSlot.width}px`
          : `left:${crossSlot.left + crossSlot.width / 2}px;top:${crossSlot.top}px;height:${crossSlot.height}px`}
        aria-hidden="true"
      ></div>
    {/if}

    {#if pointsLayerVisible({ hasPoints: points.length > 0, hasSurface: !!(svg || reactMode), loadError })}
      <!-- Keyboard access to every datum; pointer-events none so hover,
           clicks, slicers and cross-filter are never blocked by it.
           Gated on a drawn surface: points outlive it across
           identity/chart switches and terminal failures, and
           announcing them over the skeleton/error card named
           values no chart on screen was showing. -->
      <div class="point-layer" role="group" aria-label={`Data points of ${title ?? visualName}`}>
        {#each points as pt, i (i)}
          <button
            type="button"
            class="point-hit"
            tabindex={pointsStale ? -1 : 0}
            aria-disabled={pt.index === null || pointsStale}
            aria-label={`${pointsStale ? 'Updating, previous value: ' : ''}${pt.index === null || !onpointclick ? `${pt.label}: ${pt.detail}` : `Filter by ${pt.label}: ${pt.detail}`}`}
            aria-pressed={onpointclick && pt.index !== null ? selectedSet.has(pt.index) : undefined}
            onclick={(e) => { e.stopPropagation(); if (pt.index !== null && !pointsStale) onpointclick?.(pt.index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }, pt.label) }}
            onfocus={() => {
              if (pointsStale) return
              hoverPoint = i
              if (host) {
                const r = host.getBoundingClientRect()
                viewport = { w: window.innerWidth, h: window.innerHeight }
                tipPos = layout === 'y'
                  ? { x: r.left + r.width * 0.55, y: r.top + ((i + 0.5) / points.length) * r.height }
                  : { x: r.left + ((i + 0.5) / points.length) * r.width, y: r.top + r.height * 0.3 }
              }
            }}
            onblur={clearHover}
          ></button>
        {/each}
      </div>
    {/if}

    {#if loadError && !loading && !svg && !reactMode}
      <div class="load-error" role="alert">
        <strong>{title ?? 'No data'}</strong>
        <span>{loadError}</span>
        <button type="button" onclick={() => retrySeq++}>Retry</button>
      </div>
    {:else if (loading || islandPending) && !svg && !reactMode}
      {#if chartId === 'globe' || chartId === 'globebklit' || chartId === 'choropleth'}
        <div class="skeleton geo-skeleton" role="status" aria-label="Loading map" data-geo-loading="1">
          {#if title}<div class="sk-title">{title}</div>{/if}
          <div class="sk-globe" aria-hidden="true"></div>
          <span>Loading map…</span>
        </div>
      {:else if chartId === 'kpi' || chartId === 'card' || chartId === 'multirow'}
        <!-- KPI skeleton is a number card, not a bar chart: the bars
             read as data and the header/value popped in over them. -->
        <div class="skeleton sk-kpi" role="status" aria-label="Loading visual" data-skeleton="kpi">
          {#if title}<div class="sk-title">{title}</div>{/if}
          <div class="sk-bar sk-value"></div>
          <div class="sk-bar" style="width:38%"></div>
        </div>
      {:else if chartId === 'pie' || chartId === 'ring' || chartId === 'sunburst' || chartId === 'rose'}
        <div class="skeleton sk-centre" role="status" aria-label="Loading visual" data-skeleton="donut">
          {#if title}<div class="sk-title">{title}</div>{/if}
          <div class="sk-donut" aria-hidden="true"></div>
          <div class="sk-bar" style="width:56%"></div>
        </div>
      {:else if chartId === 'sankey'}
        <div class="skeleton sk-centre" role="status" aria-label="Loading visual" data-skeleton="sankey">
          {#if title}<div class="sk-title">{title}</div>{/if}
          <div class="sk-sankey" aria-hidden="true"><span></span><span></span></div>
          <div class="sk-bar" style="width:48%"></div>
        </div>
      {:else if chartId === 'table' || chartId === 'matrix'}
        <div class="skeleton" role="status" aria-label="Loading visual" data-skeleton="table">
          {#if title}<div class="sk-title">{title}</div>{/if}
          {#each [92, 78, 86, 70, 82] as wd, i (i)}<div class="sk-bar" style="width:{wd}%"></div>{/each}
        </div>
      {:else}
        <div class="skeleton" role="status" aria-label="Loading visual">
          {#if title}<div class="sk-title">{title}</div>{:else}<div class="sk-bar" style="width:42%"></div>{/if}
          <div class="sk-chart">
            {#each [55, 80, 40, 90, 65, 75] as hgt, i (i)}<span style="height:{hgt}%"></span>{/each}
          </div>
          <div class="sk-bar" style="width:68%"></div>
        </div>
      {/if}
    {:else if !pointsStale && hoverPoint !== null && points[hoverPoint] && tipPos && !islandOwnsTip}
      <div
        class="point-tip"
        role="tooltip"
        use:portal
        bind:this={tipEl}
        style="transform:translate({tipPlace?.left ?? 4}px,{tipPlace?.top ?? 4}px)"
      >
        <strong>{points[hoverPoint].label}</strong>
        {#each points[hoverPoint].rows as row (row.name)}
          <span class="tip-row">
            <i style="background:{row.color}"></i>
            <em>{row.name}</em>
            <b>{row.value}</b>
          </span>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .animated-visual {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 4px;
    /* Opaque: Animated replaces the fidelity visual, never overlays it. */
    background: #fff;
    /* Hover always reaches the chart (tooltip/crosshair/dim); clicks
       bubble to the editor canvas unless a datum click is consumed. */
    pointer-events: auto;
    touch-action: pan-y;
  }
  .animated-visual.interactive { cursor: pointer; }
  .animated-visual.morphing :global(svg .bar),
  .animated-visual.morphing :global(svg .fade),
  .animated-visual.morphing :global(svg .pop),
  .animated-visual.morphing :global(svg .line) { animation: none !important; }
  .animated-visual.refreshing :global(svg),
  .animated-visual.refreshing .react-island { opacity: 0.55; }
  .updating-badge {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgb(15 23 42 / 0.88);
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.3;
    pointer-events: none;
  }
  .updating-badge::before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #f59e0b;
    animation: updating-pulse 1s ease-in-out infinite;
  }
  @keyframes updating-pulse {
    50% { opacity: 0.25; }
  }
  @media (prefers-reduced-motion: reduce) {
    .updating-badge::before { animation: none; }
  }
  .animated-visual :global(svg),
  .react-island { transition: opacity 0.2s ease; }
  .load-error {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: flex-start; justify-content: center; gap: 6px; padding: 14px;
    color: #173a5e; font-size: 12px; pointer-events: auto;
  }
  .load-error button {
    border: 1px solid #cbd8e6; background: #eef3f9; color: #173a5e;
    border-radius: 8px; padding: 3px 12px; cursor: pointer; font-weight: 600;
  }
  .animated-visual :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .react-island {
    position: absolute;
    inset: 0;
  }
  /* No blanket svg text fill: it overrode the renderer's ink (dark KPI
     cards, white decomposition labels, Ocean/Neon titles all read as
     the same slate). renderAnimated owns text colour per theme. */
  .fx-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .utility-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .utility-layer :global([data-legend-index]),
  .utility-layer :global([data-legend-series]) {
    pointer-events: auto;
    cursor: pointer;
  }
  .brush-hit {
    position: absolute;
    left: 52px;
    right: 16px;
    bottom: 16px;
    height: 24px;
    cursor: ew-resize;
    touch-action: none;
  }
  .brush-hit:focus-visible {
    outline: 2px solid #118dff;
    outline-offset: 2px;
  }
  .brush-summary {
    position: absolute;
    left: 52px;
    bottom: 44px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: calc(100% - 68px);
    padding: 3px 8px;
    border-radius: 6px;
    background: #101828;
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .brush-summary button {
    border: none;
    background: transparent;
    color: #fff;
    cursor: pointer;
    font-size: 14px;
    line-height: 1;
    padding: 0;
  }
  .skeleton {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: #fff;
  }
  .sk-title {
    font-size: 13px; font-weight: 600; color: #173f5f; line-height: 1.25;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none;
  }
  .sk-kpi { justify-content: center; }
  .sk-value { width: 62%; height: 34px; border-radius: 8px; }
  .sk-centre { align-items: center; }
  .sk-centre .sk-title { align-self: stretch; }
  .sk-donut {
    flex: 1; min-height: 0; aspect-ratio: 1; max-width: 72%;
    border-radius: 50%;
    background: radial-gradient(circle, #fff 0 42%, #dbe7f3 43% 72%, #eef4fa 73%);
    animation: shimmer 1.2s infinite;
  }
  .sk-sankey {
    flex: 1; min-height: 0; width: 100%; display: flex;
    justify-content: space-between; align-items: stretch;
  }
  .sk-sankey span {
    width: 18%; border-radius: 6px;
    background: linear-gradient(180deg, #dbe7f3, #eef4fa);
    animation: shimmer 1.2s infinite;
  }
  .geo-skeleton .sk-title { align-self: stretch; }
  .geo-skeleton {
    align-items: center;
    justify-content: center;
    color: #64748b;
    font-size: 12px;
  }
  .sk-globe {
    width: min(72%, 340px);
    aspect-ratio: 2 / 1;
    border-radius: 50%;
    background: linear-gradient(90deg, #e6edf5 25%, #f4f8fc 50%, #e6edf5 75%);
    background-size: 200% 100%;
    animation: shimmer 1.2s infinite;
  }
  .sk-bar {
    height: 12px;
    border-radius: 6px;
    background: linear-gradient(90deg, #e6edf5 25%, #f4f8fc 50%, #e6edf5 75%);
    background-size: 200% 100%;
    animation: shimmer 1.2s infinite;
  }
  .sk-chart {
    flex: 1;
    display: flex;
    align-items: flex-end;
    gap: 8px;
    min-height: 0;
  }
  .sk-chart span {
    flex: 1;
    border-radius: 6px 6px 0 0;
    background: linear-gradient(180deg, #dbe7f3, #eef4fa);
    animation: shimmer 1.2s infinite;
  }
  @keyframes shimmer {
    from { background-position: 200% 0; }
    to { background-position: -200% 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .sk-bar, .sk-chart span, .sk-globe { animation: none; }
    .point-tip, .crosshair { transition: none; }
  }
  .point-layer {
    position: absolute;
    inset: 0;
    display: flex;
    pointer-events: none;
  }
  .point-hit {
    flex: 1;
    border: none;
    background: transparent;
    padding: 0;
    pointer-events: none;
  }
  .point-hit:focus-visible {
    outline: 2px solid #f97316;
    outline-offset: -2px;
  }
  .crosshair {
    position: absolute;
    width: 0;
    border-left: 1px dashed rgb(23 63 95 / 0.45);
    pointer-events: none;
    transition: left 0.18s cubic-bezier(.22,1,.36,1), top 0.18s cubic-bezier(.22,1,.36,1);
    z-index: 2;
  }
  .crosshair.row {
    height: 0;
    border-left: none;
    border-top: 1px dashed rgb(23 63 95 / 0.45);
  }
  .point-tip {
    /* Portalled to <body>, fixed to the viewport: flips/clamps in
       tooltipPlacement, never clipped by the card or editor canvas. */
    position: fixed;
    left: 0;
    top: 0;
    max-width: min(280px, calc(100vw - 16px));
    max-height: calc(100vh - 16px);
    overflow: hidden;
    overflow-wrap: anywhere;
    padding: 8px 11px;
    border-radius: 10px;
    background: rgb(15 23 42 / 0.94);
    color: #f8fafc;
    font-size: 12px;
    line-height: 1.45;
    box-shadow: 0 12px 32px rgb(15 23 42 / 0.3);
    backdrop-filter: blur(6px);
    pointer-events: none;
    z-index: 90;
    /* Spring-follow: the panel chases the cursor like bklit's
       motion spring instead of jumping slot to slot. */
    transition: transform 0.16s cubic-bezier(.22,1,.36,1);
    animation: tip-in 0.18s cubic-bezier(.22,1,.36,1) both;
    will-change: transform;
  }
  @keyframes tip-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  .point-tip strong {
    display: block;
    margin-bottom: 3px;
    font-size: 12.5px;
    overflow-wrap: anywhere;
  }
  .tip-row {
    display: flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
  }
  .tip-row i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .tip-row em {
    font-style: normal;
    color: #cbd5e1;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 150px;
  }
  .tip-row b { margin-left: auto; font-variant-numeric: tabular-nums; }
</style>
