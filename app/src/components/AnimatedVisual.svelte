<script lang="ts">
  import { onDestroy } from 'svelte'
  import * as backend from '../lib/backend'
  import {
    ANIMATED_THEMES,
    animatedFor,
    animatedRenderKey,
    bklitFits,
    bklitHasTooltip,
    chartData,
    countUpText,
    designsFor,
    getStyle,
    hoverIndexAt,
    hoverLayout,
    hoverPoints,
    onStyleChange,
    formatWithString,
    renderAnimated,
    type ChartData,
    type HoverPoint,
  } from '../lib/animated'
  import { FX_IDS, startEffect } from '../lib/fx'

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
    svgOnly = false,
    fields = [],
    onpointclick,
    selectedPoint = null,
    selectedPoints = null,
  }: {
    reportId: number
    pageId: number
    reportName: string
    /** Per-document style scope (hash of slug/path); styles never leak across files. */
    pageName: string
    visualName: string
    visualType: string
    title: string | null
    width: number
    height: number
    generation: number
    forceAnimated?: boolean
    svgOnly?: boolean
    /** Model fields of the visual (format strings for View/Edit parity). */
    fields?: { displayName: string; field: string | null; formatString: string | null; formatStringDefinition?: string | null }[]
    /** Cross-highlight: a category point was clicked (viewer / editor). */
    onpointclick?: (index: number, mods?: { ctrl: boolean; shift: boolean }) => void
    selectedPoint?: number | null
    /** Ctrl/shift multi-select cross-filter points (data indices). */
    selectedPoints?: number[] | null
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange(() => styleVersion++))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(reportName, pageName, visualName)
  })
  const chartId = $derived(style.chart ?? animatedFor(visualType))
  const HORIZONTAL_BARS = ['barChart', 'clusteredBarChart', 'stackedBarChart', 'hundredPercentStackedBarChart']
  /** A horizontal bar visual keeps its dimension on the y axis unless the
   * user picked another bar design. */
  // A design picked for another chart (KPI "Dark", Pie "Donut") must not
  // leak into this chart when the tile changes; theme/effect are global.
  const effDesign = $derived(
    style.design && designsFor(chartId).includes(style.design)
      ? style.design
      : chartId === 'bar' && HORIZONTAL_BARS.includes(visualType)
        ? 'Horizontal'
        : null,
  )
  const themeDef = $derived(ANIMATED_THEMES[style.theme ?? 'Default'] ?? ANIMATED_THEMES.Default)

  let svg = $state<string | null>(null)
  let reactHost = $state<HTMLDivElement | null>(null)
  let reactMode = $state(false)
  let host = $state<HTMLDivElement | null>(null)
  let fxCanvas = $state<HTMLCanvasElement | null>(null)
  let loading = $state(forceAnimated)
  let points = $state<HoverPoint[]>([])
  let pointsChart = $state('')
  let pointsDesign = $state<string | null>(null)
  let loadError = $state<string | null>(null)
  let retrySeq = $state(0)
  let hoverPoint = $state<number | null>(null)
  let tipPos = $state<{ x: number; y: number; flipX: boolean; flipY: boolean } | null>(null)
  let seq = 0
  let svgSeq = $state(0)
  let lastFetchKey = ''
  let lastReplayToken = 0
  let lastRenderedChart = ''
  const formats = $derived.by(() => {
    const map: Record<string, string | null> = {}
    for (const f of fields) {
      // Dynamic format string (Sales (Scaled): $457.4K) wins over the
      // absent static one; formatWithString resolves its IF branches.
      const fmt = f.formatStringDefinition ?? f.formatString
      map[f.displayName] = fmt
      if (f.field) map[f.field] = fmt
    }
    return map
  })
  const layout = $derived(hoverLayout(pointsChart || chartId, pointsDesign))
  const islandOwnsTip = $derived(reactMode && bklitHasTooltip(pointsChart))
  const selectedSet = $derived(new Set(selectedPoints ?? (selectedPoint === null ? [] : [selectedPoint])))
  const selectedPositions = $derived(
    points.map((p, i) => (p.index !== null && selectedSet.has(p.index) ? i : -1)).filter((i) => i >= 0),
  )
  /** Crosshair centre (%) for the hovered slot; treemap follows tile share. */
  const crossAt = $derived.by(() => {
    if (hoverPoint === null || !points.length) return null
    if (pointsChart === 'treemap' && points.every((p) => p.share !== null)) {
      let acc = 0
      for (let i = 0; i < hoverPoint; i++) acc += points[i].share ?? 0
      return (acc + (points[hoverPoint].share ?? 0) / 2) * 100
    }
    return ((hoverPoint + 0.5) / points.length) * 100
  })

  // View/Edit parity: the bklit island draws a donut as concentric rings
  // + a progress list, drops series on multi-measure charts and collides
  // category labels in small editor rectangles. DashboardView already
  // forced SVG for those; Edit Animated must match, whoever the caller is.
  const svgForced = $derived(
    svgOnly ||
      ['pie', 'ring', 'kpi', 'card', 'multirow', 'table', 'matrix', 'treemap', 'scatter', 'slicerpanel', 'datepicker'].includes(chartId) ||
      (fields.length >= 3 && ['bar', 'line', 'area', 'composed'].includes(chartId)) ||
      (chartId === 'bar' && width < 360),
  )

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
  let morphTimer: ReturnType<typeof setTimeout> | null = null
  function playMorph(root: HTMLElement, prev: { x: number; y: number; w: number; h: number }[]) {
    const els = [...root.querySelectorAll<SVGGraphicsElement>('svg .datum')]
    if (reduced() || !prev.length || !els.length) return false
    // The fresh SVG's CSS draw-in (grow/fade/pop) would mask the morph
    // and replay from zero on every slicer change.
    root.classList.add('morphing')
    if (morphTimer) clearTimeout(morphTimer)
    morphTimer = setTimeout(() => root.classList.remove('morphing'), 720)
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
    root.querySelectorAll<SVGElement>('.pop').forEach((el, i) => {
      el.style.transformBox = 'fill-box'
      el.style.transformOrigin = 'center'
      el.animate(
        [
          { transform: 'scale(.6)', opacity: '0' },
          { transform: 'scale(1)', opacity: '1' },
        ],
        { duration: 600, delay: Math.min(i * 70, 560), easing: ease, fill: 'backwards' },
      )
    })
    root.querySelectorAll<SVGElement>('.fade').forEach((el, i) => {
      el.animate([{ opacity: '0' }, { opacity: '1' }], {
        duration: 800,
        delay: Math.min(i * 50, 500),
        easing: ease,
        fill: 'backwards',
      })
    })
  }

  /** KPI numbers settle immediately: a count-up reads as a wrong value
   * (and a screenshot/audit catches the transient). Entrance motion is
   * opacity/transform only, never the value. */
  function playCountUp(root: HTMLElement, mine: number) {
    root.querySelectorAll('.countup').forEach((el) => {
      const target = Number(el.getAttribute('data-value') ?? 0)
      const fmt = el.getAttribute('data-format') || null
      if (reduced() || !Number.isFinite(target)) {
        el.textContent = formatWithString(target, fmt)
        return
      }
      // Start from the count-up's first frame, not the final text the
      // SVG carries: no flash of the end value, then a jump to ~0.
      el.textContent = countUpText(0, target, fmt)
      const t0 = performance.now()
      const tick = (t: number) => {
        if (mine !== seq || !el.isConnected) return
        const f = Math.min(1, Math.max(0, (t - t0) / 950))
        const v = target * (1 - Math.pow(1 - f, 3))
        el.textContent = countUpText(f < 1 ? (Number.isInteger(target) ? Math.round(v) : v) : target, target, fmt)
        if (f < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }

  // Dim sibling marks while one datum is hovered (or cross-filter
  // selected); the active mark lifts. Datum DOM order is point order,
  // repeating per series on grouped bars.
  $effect(() => {
    void svg
    const active = hoverPoint !== null ? [hoverPoint] : selectedPositions
    if (!host || reactMode || !points.length) return
    host.querySelectorAll<SVGElement>('svg .datum').forEach((el, i) => {
      const mine = active.includes(i % points.length)
      el.style.opacity = !active.length || mine ? '' : '0.3'
      el.style.filter = active.length && mine ? 'brightness(1.13) saturate(1.15)' : ''
    })
  })

  function updateHover(e: PointerEvent) {
    if (!host || !points.length) return
    const r = host.getBoundingClientRect()
    if (!r.width || !r.height) return
    const xFrac = (e.clientX - r.left) / r.width
    const yFrac = (e.clientY - r.top) / r.height
    hoverPoint = hoverIndexAt(pointsChart || chartId, points, xFrac, yFrac, {
      design: pointsDesign, width: r.width, height: r.height, title, island: reactMode,
    })
    tipPos = {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      flipX: e.clientX - r.left > r.width - 300 && e.clientX - r.left > 300,
      flipY: e.clientY - r.top > r.height - 150 && e.clientY - r.top > 150,
    }
  }

  function clearHover() {
    hoverPoint = null
    tipPos = null
  }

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

  onDestroy(() => {
    unmountIsland()
    clearFx()
  })

  $effect(() => {
    const gen = generation
    void gen
    void retrySeq
    // Resize re-renders at the new size (width/height were only read in
    // the async callback, so a resize never re-ran this effect).
    void width
    void height
    // Slicers and decorative visuals keep their fidelity rendering in
    // Animated style: covering a slicer with a text panel broke filtering.
    const keepFidelity = /slicer|textbox|shape|image|button|navigator/i.test(visualType)
    if (keepFidelity || (!forceAnimated && style.mode !== 'animated')) {
      svg = null
      unmountIsland()
      clearFx()
      loading = false
      loadError = null
      points = []
      pointsChart = ''
      lastRenderedChart = ''
      clearHover()
      return
    }
    // First load shows a skeleton; a refetch keeps the current chart on
    // screen (dimmed) so the new data morphs from it, bklit-style.
    loading = true
    loadError = null
    const mine = ++seq
    const chart = chartId
    if (lastRenderedChart && lastRenderedChart !== chart) {
      // A different chart type: the previous SVG/island/tooltip is stale
      // overlay, not a morph source. Clear it before the fetch lands.
      svg = null
      unmountIsland()
      clearFx()
      points = []
      pointsChart = ''
      clearHover()
    }
    const effect = style.effect
    const variant = style.gaugeVariant
    const design = effDesign
    const theme = style.theme ?? null
    let stopFx: (() => void) | null = null
    const fmtMap = formats
    // A pure resize (dragging a visual, rotating the phone) debounces the
    // refetch instead of firing one per pixel; data changes fetch at once.
    const fetchKey = animatedRenderKey({ generation, styleVersion, retrySeq, chart, effect, gaugeVariant: variant, design, theme, visualName })
    const resizeOnly = fetchKey === lastFetchKey
    lastFetchKey = fetchKey
    // Every style choice/change and every filter generation is a fresh
    // Animated render, even when the CSV and SVG bytes are identical.
    // The token forces the bklit island to remount (its unchanged-data
    // guard otherwise keeps the finished entrance) and keys the SVG so
    // Svelte replaces the DOM instead of reusing animated nodes.
    const replayToken = resizeOnly ? lastReplayToken : mine
    lastReplayToken = replayToken
    let timer: ReturnType<typeof setTimeout> | null = null
    const start = () => { void backend.visualDataCsv(reportId, pageId, visualName).then((r) => {
      if (mine !== seq) return
      loading = false
      if (!r.ok) {
        // Error fallback: editor keeps fidelity; dashboard shows the
        // failure with Retry instead of a fake title card.
        unmountIsland()
        clearFx()
        svg = null
        loadError = forceAnimated ? r.error : null
        points = []
        return
      }
      const data: ChartData | null = r.value.trim() ? chartData(r.value) : null
      if (!data || (!data.labels.length && !data.series.length)) {
        // No summarized data (textbox/image/button, or query failed):
        // in the editor leave the fidelity visual visible instead of
        // covering it with an opaque "No data" card. Dashboard
        // (forceAnimated) shows the visual title as a card.
        unmountIsland()
        clearFx()
        points = []
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        return
      }
      const pal = (ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default).pal
      points = hoverPoints(chart, data, { design, height, width, title, formats: fmtMap, palette: pal })
      clearHover()
      pointsChart = chart
      pointsDesign = design
      const prevBoxes = captureBoxes()
      const sameChart = lastRenderedChart === chart
      let svgStr: string
      try {
        svgStr = renderAnimated(chart, data, { width, height, title, effect, gaugeVariant: variant, design, theme, formats: fmtMap })
      } catch {
        unmountIsland()
        clearFx()
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        if (forceAnimated) loadError = 'This visual could not be drawn.'
        return
      }
      lastRenderedChart = chart
      // Real bklit React island first (PowerBA stack: React + motion + d3 +
      // Tailwind CSS), exactly as PowerBA renders its catalog — but only
      // when the island draws every category and measure (bklitFits);
      // truncated/fabricated catalog compositions stay in SVG.
      const fxChart = (FX_IDS as readonly string[]).includes(chart)
      const drawSvg = () => {
        unmountIsland()
        clearFx()
        if (!resizeOnly) svgSeq = replayToken
        svg = svgStr
        requestAnimationFrame(() => {
          if (mine !== seq || !host) return
          // Style/filter rerenders replay the entrance animation.
          // Only a pure resize keeps the morph path.
          if (resizeOnly && sameChart && playMorph(host, prevBoxes)) {
            // morph already playing
          } else playEntrance(host, design === 'Horizontal')
          playCountUp(host, mine)
          // Live effect loop: the chosen effect, or the chart itself when
          // it is an effect chart (particle / fx-*), as PowerBA renders.
          const fxId =
            effect && (FX_IDS as readonly string[]).includes(effect)
              ? effect
              : (FX_IDS as readonly string[]).includes(chart)
                ? chart
                : design === 'Glow'
                  ? 'fx-glow'
                  : null
          if (fxId && fxCanvas) stopFx = startEffect(fxCanvas, fxId, data, { width, height, title, pal })
        })
      }
      if (!svgForced && !fxChart && !effect && bklitFits(chart, data)) {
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
            const order = keys.length > 1 && keys.every((k) => k !== null)
              ? data.labels.map((_, i) => i).sort((a, b) => (keys[a]! - keys[b]!) || a - b)
              : data.labels.map((_, i) => i)
            const labels = order.map((i) => data.labels[i])
            const effS = eff.map((sr) => sr ? { ...sr, values: order.map((i) => sr.values[i]) } : sr)
            const months = labels.map((l, i) => [
              l,
              effS[0]?.values[i] ?? 0,
              effS[1]?.values[i] ?? 0,
              // qty slot: the line/small series, so Dual Axis and
              // Area + Line draw it instead of an all-zero series.
              effS[1]?.values[i] ?? 0,
            ])
            const cats = labels.map((l, i) => [l, effS[0]?.values[i] ?? 0])
            const seriesNames = eff.map((sr) => sr?.name ?? '')
            const formatValue = (si: number, v: number) =>
              formatWithString(v, fmtMap[seriesNames[si] ?? ''], true)
            // Unhide BEFORE rendering: Measure/ResizeObserver islands
            // (Radar, Pie, Radial) measured a hidden 0x0 host and the
            // entrance finished before the chart ever had a size.
            reactMode = true
            svg = null
            clearFx()
            const themeDef2 = ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default
            if (api?.renderCatalog(reactHost, chart, { months, cats, dests: cats, series: seriesNames, formatValue }, design ?? 'Default', replayToken, { title, theme, palette: pal, background: themeDef2.bg })) {
              return
            }
            reactMode = false
          } catch { /* fall through to SVG */ }
          // renderCatalog false, or it threw after reactMode was set for
          // the unhide: either way the SVG fallback must still draw.
          if (mine === seq) drawSvg()
        })()
      } else {
        drawSvg()
      }
    }) }
    if (resizeOnly) timer = setTimeout(start, 180)
    else start()
    return () => {
      if (timer) clearTimeout(timer)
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

{#if svg || reactMode || loading || loadError}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="animated-visual"
    class:hovering={hoverPoint !== null}
    class:interactive={!!onpointclick}
    class:refreshing={loading && (!!svg || reactMode)}
    bind:this={host}
    style:background={themeDef.bg}
    style:--chart-1={themeDef.pal[0]}
    style:--chart-2={themeDef.pal[1]}
    style:--chart-3={themeDef.pal[2]}
    style:--chart-4={themeDef.pal[3]}
    style:--chart-5={themeDef.pal[4]}
    aria-busy={loading}
    onpointermove={updateHover}
    onpointerdown={updateHover}
    onpointerleave={clearHover}
    onclick={(e) => {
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
        onpointclick(pt.index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })
      }
    }}
  >
    <div class="react-island" bind:this={reactHost} hidden={!reactMode}></div>
    {#if svg}
      {#key svgSeq}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
        {@html svg}
      {/key}
    {/if}
    <canvas class="fx-layer" bind:this={fxCanvas}></canvas>

    {#if points.length && (layout === 'x' || layout === 'y')}
      {#each selectedPositions as pos (pos)}
        <div
          class="selected-band"
          class:row={layout === 'y'}
          style={layout === 'y'
            ? `top:${(pos / points.length) * 100}%;height:${100 / points.length}%`
            : `left:${(pos / points.length) * 100}%;width:${100 / points.length}%`}
          aria-hidden="true"
        ></div>
      {/each}
    {/if}

    {#if hoverPoint !== null && crossAt !== null && !islandOwnsTip && (layout === 'x' || layout === 'y')}
      <div
        class="crosshair"
        class:row={layout === 'y'}
        style={layout === 'y' ? `top:${crossAt}%` : `left:${crossAt}%`}
        aria-hidden="true"
      ></div>
    {/if}

    {#if points.length}
      <!-- Keyboard access to every datum; pointer-events none so hover,
           clicks, slicers and cross-filter are never blocked by it. -->
      <div class="point-layer" role="group" aria-label="Chart data points">
        {#each points as pt, i (i)}
          <button
            type="button"
            class="point-hit"
            disabled={pt.index === null}
            aria-label={pt.index === null || !onpointclick ? `${pt.label}: ${pt.detail}` : `Filter by ${pt.label}: ${pt.detail}`}
            aria-pressed={onpointclick && pt.index !== null ? selectedSet.has(pt.index) : undefined}
            onclick={(e) => { if (pt.index !== null) onpointclick?.(pt.index, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }) }}
            onfocus={() => {
              hoverPoint = i
              if (host) {
                const w = host.clientWidth
                const h = host.clientHeight
                tipPos = layout === 'y'
                  ? { x: w * 0.55, y: ((i + 0.5) / points.length) * h, flipX: false, flipY: i / points.length > 0.7 }
                  : { x: ((i + 0.5) / points.length) * w, y: h * 0.3, flipX: i / points.length > 0.62, flipY: false }
              }
            }}
            onblur={clearHover}
          ></button>
        {/each}
      </div>
    {/if}

    {#if loadError && !loading}
      <div class="load-error" role="alert">
        <strong>{title ?? 'No data'}</strong>
        <span>{loadError}</span>
        <button type="button" onclick={() => retrySeq++}>Retry</button>
      </div>
    {:else if loading && !svg && !reactMode}
      <div class="skeleton" role="status" aria-label="Loading visual">
        <div class="sk-bar" style="width:42%"></div>
        <div class="sk-chart">
          {#each [55, 80, 40, 90, 65, 75] as hgt, i (i)}<span style="height:{hgt}%"></span>{/each}
        </div>
        <div class="sk-bar" style="width:68%"></div>
      </div>
    {:else if hoverPoint !== null && points[hoverPoint] && tipPos && !islandOwnsTip}
      <div
        class="point-tip"
        role="tooltip"
        style="transform:translate({tipPos.x}px,{tipPos.y}px) translate({tipPos.flipX ? 'calc(-100% - 14px)' : '14px'},{tipPos.flipY ? 'calc(-100% - 14px)' : '14px'})"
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
  .skeleton {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    background: #fff;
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
    .sk-bar, .sk-chart span { animation: none; }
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
  .selected-band {
    position: absolute;
    top: 0;
    bottom: 0;
    background: rgb(249 115 22 / 0.08);
    box-shadow: inset 0 0 0 2px #f97316;
    pointer-events: none;
    transition: left 0.25s cubic-bezier(.22,1,.36,1), top 0.25s cubic-bezier(.22,1,.36,1);
    z-index: 2;
  }
  .selected-band.row { left: 0; right: 0; bottom: auto; }
  .crosshair {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 1px dashed rgb(23 63 95 / 0.45);
    pointer-events: none;
    transition: left 0.18s cubic-bezier(.22,1,.36,1), top 0.18s cubic-bezier(.22,1,.36,1);
    z-index: 2;
  }
  .crosshair.row {
    left: 0;
    right: 0;
    bottom: auto;
    width: auto;
    height: 0;
    border-left: none;
    border-top: 1px dashed rgb(23 63 95 / 0.45);
  }
  .point-tip {
    position: absolute;
    left: 0;
    top: 0;
    max-width: min(280px, 88%);
    padding: 8px 11px;
    border-radius: 10px;
    background: rgb(15 23 42 / 0.94);
    color: #f8fafc;
    font-size: 12px;
    line-height: 1.45;
    box-shadow: 0 12px 32px rgb(15 23 42 / 0.3);
    backdrop-filter: blur(6px);
    pointer-events: none;
    z-index: 4;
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
