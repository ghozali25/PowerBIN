<script lang="ts">
  import * as backend from '../lib/backend'
  import {
    ANIMATED_THEMES,
    animatedFor,
    chartData,
    getStyle,
    onStyleChange,
    formatWithString,
    renderAnimated,
    type ChartData,
  } from '../lib/animated'
  import { FX_IDS, startEffect } from '../lib/fx'

  // One visual drawn in Animated style over its fidelity rectangle. Data is
  // the engine's summarized visual data (filters/slicers applied), refetched
  // whenever the page re-renders (generation changes).
  //
  // Motion is the real PowerBA motion, not static decoration:
  // - entrance: bars grow, lines draw, slices pop with per-item stagger
  //   (Web Animations API, cubic-bezier(.22,1,.36,1) like powerba-anim.js)
  // - effects: live canvas requestAnimationFrame loops ported from
  //   PowerBA's bklit-catalog.js (particle stream, light band sweep,
  //   aurora strands, glitch tear, glyph rain, slice sparks, warm glow)
  // - KPI/card numbers count up; hover lifts slices/bars.
  let {
    reportId,
    pageId,
    reportName,
    docScope = '',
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
  }: {
    reportId: number
    pageId: number
    reportName: string
    /** Per-document style scope (hash of slug/path); styles never leak across files. */
    docScope?: string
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
    fields?: { displayName: string; field: string | null; formatString: string | null }[]
    /** Cross-highlight: a category point was clicked (viewer). */
    onpointclick?: (index: number) => void
    selectedPoint?: number | null
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange(() => styleVersion++))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(docScope ? `${docScope}::${reportName}` : reportName, pageName, visualName)
  })
  const chartId = $derived(style.chart ?? animatedFor(visualType))

  let svg = $state<string | null>(null)
  let reactHost = $state<HTMLDivElement | null>(null)
  let reactMode = $state(false)
  let host = $state<HTMLDivElement | null>(null)
  let fxCanvas = $state<HTMLCanvasElement | null>(null)
  let loading = $state(forceAnimated)
  let points = $state<{ label: string; detail: string; index: number | null }[]>([])
  let loadError = $state<string | null>(null)
  let retrySeq = $state(0)
  let hoverPoint = $state<number | null>(null)
  let seq = 0
  let lastFetchKey = ''
  const formats = $derived.by(() => {
    const map: Record<string, string | null> = {}
    for (const f of fields) {
      map[f.displayName] = f.formatString
      if (f.field) map[f.field] = f.formatString
    }
    return map
  })

  const reduced = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  /** Entrance motion on the freshly injected SVG (powerba-anim timings). */
  function playEntrance(root: HTMLElement) {
    if (reduced()) return
    const ease = 'cubic-bezier(.22,1,.36,1)'
    root.querySelectorAll<SVGElement>('.bar').forEach((el, i) => {
      el.style.transformBox = 'fill-box'
      el.style.transformOrigin = '50% 100%'
      el.animate(
        [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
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
    // Hover lift on slices/bars (tooltip is the SVG <title>).
    root.querySelectorAll<SVGElement>('.pop, .bar').forEach((el) => {
      el.style.transition = 'filter .18s ease'
      el.addEventListener('mouseenter', () => (el.style.filter = 'brightness(1.12)'))
      el.addEventListener('mouseleave', () => (el.style.filter = ''))
    })
  }

  /** KPI numbers settle immediately: a count-up reads as a wrong value
   * (and a screenshot/audit catches the transient). Entrance motion is
   * opacity/transform only, never the value. */
  function playCountUp(root: HTMLElement) {
    root.querySelectorAll('.countup').forEach((el) => {
      el.textContent = formatWithString(Number(el.getAttribute('data-value') ?? 0), el.getAttribute('data-format') || null)
    })
  }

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
      reactMode = false
      loading = false
      return
    }
    // Skeleton while (re)loading: stale numbers must not stay on show
    // during a filter/slicer change.
    loading = true
    loadError = null
    const mine = ++seq
    const chart = chartId
    const effect = style.effect
    const variant = style.gaugeVariant
    const design = style.design ?? null
    const theme = style.theme ?? null
    let stopFx: (() => void) | null = null
    const fmtMap = formats
    // A pure resize (dragging a visual, rotating the phone) debounces the
    // refetch instead of firing one per pixel; data changes fetch at once.
    const fetchKey = `${generation}|${chart}|${effect}|${variant}|${design}|${theme}|${visualName}`
    const resizeOnly = fetchKey === lastFetchKey
    lastFetchKey = fetchKey
    let timer: ReturnType<typeof setTimeout> | null = null
    const start = () => { void backend.visualDataCsv(reportId, pageId, visualName).then((r) => {
      if (mine !== seq) return
      loading = false
      if (!r.ok) {
        // Error fallback: editor keeps fidelity; dashboard shows the
        // failure with Retry instead of a fake title card.
        reactMode = false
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
        reactMode = false
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? visualType], series: [], headers: [title ?? visualType], rows: [[title ?? visualType]] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        return
      }
      const categorical = ['bar', 'pie', 'ring', 'treemap', 'funnel', 'area', 'line', 'composed', 'radar', 'waterfall'].includes(chart)
      // Hit columns follow the rendered order. Share charts render
      // largest-first; treemap aggregates past 11 categories into
      // "Other", which is not a data point and must not cross-filter.
      // Blank categories keep their slot (dropping them shifted every
      // later index onto its neighbour).
      const timeLike = data.labels.some((l) => /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(String(l).trim()) || /^\d{4}(-\d{1,2})?$/.test(String(l).trim()))
      const sortedOrder = ['pie', 'ring', 'funnel', 'treemap'].includes(chart) && !timeLike
        ? data.labels.map((_, i) => i).sort((a, b) => Math.abs(data.series[0]?.values[b] ?? 0) - Math.abs(data.series[0]?.values[a] ?? 0) || a - b)
        : data.labels.map((_, i) => i)
      const detailOf = (i: number) => data.series.map((sr) => `${sr.name}: ${formatWithString(sr.values[i] ?? 0, fmtMap[sr.name])}`).join(' · ')
      const drawnCap = chart === 'funnel' ? Math.max(1, Math.floor((height - 40) / 18))
        : chart === 'bar' && design === 'Horizontal' ? Math.max(1, Math.floor((height - 40) / 16))
        : sortedOrder.length
      points = categorical && data.labels.length > 1 && data.labels.length <= 40 && data.series.length
        ? chart === 'treemap' && sortedOrder.length > 12
          ? [
              ...sortedOrder.slice(0, 11).map((i, pos) => ({ label: String(data.labels[i]).trim() || '(Blank)', detail: detailOf(i), index: pos })),
              { label: 'Other', detail: `${sortedOrder.length - 11} categories`, index: null },
            ]
          : sortedOrder.slice(0, drawnCap).map((i, pos) => ({ label: String(data.labels[i]).trim() || '(Blank)', detail: detailOf(i), index: pos }))
        : []
      try {
        svg = renderAnimated(chart, data, { width, height, title, effect, gaugeVariant: variant, design, theme, formats: fmtMap })
      } catch {
        reactMode = false
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? visualType], series: [], headers: [title ?? visualType], rows: [[title ?? visualType]] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        if (forceAnimated) loadError = 'This visual could not be drawn.'
        return
      }
      // Real bklit React island first (PowerBA stack: React + motion + d3 +
      // Tailwind CSS), exactly as PowerBA renders its catalog. Charts bklit
      // has no component for fall back to the SVG renderer + canvas effects.
      const fxChart = (FX_IDS as readonly string[]).includes(chart)
      // bklit catalog takes at most two numeric series; text-only data
      // and 3+ measures render in SVG so no real data is dropped.
      if (!svgOnly && !fxChart && !effect && data.series.length >= 1 && data.series.length <= 2) {
        void (async () => {
          try {
            await import('../bklit/bklit.css')
            await import('../bklit/bklit-entry')
            if (mine !== seq || !reactHost) return
            const api = (window as unknown as { PowerBABklit?: { renderCatalog: (el: Element, t: string, d: unknown, design: string) => boolean } }).PowerBABklit
            const pal = (ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default).pal
            pal.slice(0, 5).forEach((c, i) => reactHost?.style.setProperty('--chart-' + (i + 1), c))
            // Combo: bars carry the large-magnitude series, line the small
            // one (PowerBA Total Revenue), whatever the export column order.
            const mag = (s?: { values: number[] }) => Math.max(...(s?.values ?? [0]).map(Math.abs), 0)
            const swap = chart === 'composed' && mag(data.series[1]) > mag(data.series[0]) * 10
            const months = data.labels.map((l, i) => [l, data.series[swap ? 1 : 0]?.values[i] ?? 0, data.series[swap ? 0 : 1]?.values[i] ?? 0])
            const cats = data.labels.map((l, i) => [l, data.series[0]?.values[i] ?? 0])
            if (api?.renderCatalog(reactHost, chart, { months, cats, dests: cats }, design ?? 'Default')) {
              reactMode = true
              svg = null
              return
            }
          } catch { reactHost?.replaceChildren() /* fall through to SVG */ }
          if (mine === seq) { reactMode = false; if (reactHost && !reactMode) reactHost.replaceChildren() }
        })()
      } else reactMode = false
      if (!svg) return
      requestAnimationFrame(() => {
        if (mine !== seq || !host) return
        playEntrance(host)
        playCountUp(host)
        // Live effect loop: the chosen effect, or the chart itself when it
        // is an effect chart (particle / fx-*), exactly as PowerBA renders.
        const fxId =
          effect && (FX_IDS as readonly string[]).includes(effect)
            ? effect
            : (FX_IDS as readonly string[]).includes(chart)
              ? chart
              : design === 'Glow'
                ? 'fx-glow'
                : null
        if (fxId && fxCanvas) {
          const pal = (ANIMATED_THEMES[theme ?? 'Default'] ?? ANIMATED_THEMES.Default).pal
          stopFx = startEffect(fxCanvas, fxId, data, { width, height, title, pal })
        }
      })
    }) }
    if (resizeOnly) timer = setTimeout(start, 180)
    else start()
    return () => {
      if (timer) clearTimeout(timer)
      // Unmount / supersede: invalidate in-flight work, stop the effect
      // loop and unmount the React island so nothing keeps running or
      // paints into a detached host.
      if (seq === mine) seq++
      stopFx?.()
      if (reactHost) reactHost.replaceChildren()
    }
  })
</script>

{#if svg || reactMode || loading || loadError}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class="animated-visual"
    class:hovering={hoverPoint !== null}
    class:interactive={!!onpointclick}
    bind:this={host}
    aria-busy={loading}
    onclick={(e) => {
      if (!reactMode || !onpointclick || !points.length || !host) return
      const r = host.getBoundingClientRect()
      const i = Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)))
      const idx = points[i]?.index
      if (idx != null) onpointclick(idx)
    }}
    onmousemove={(e) => {
      if (!reactMode || !points.length || !host) return
      const r = host.getBoundingClientRect()
      hoverPoint = Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length)))
    }}
    onmouseleave={() => (hoverPoint = null)}
  >
    <div class="react-island" bind:this={reactHost} hidden={!reactMode || loading}></div>
    {#if !loading}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
      {@html svg}
    {/if}
    <canvas class="fx-layer" bind:this={fxCanvas}></canvas>
    {#if loadError && !loading}
      <div class="load-error" role="alert">
        <strong>{title ?? visualType}</strong>
        <span>{loadError}</span>
        <button type="button" onclick={() => retrySeq++}>Retry</button>
      </div>
    {:else if loading}
      <div class="skeleton" role="status" aria-label="Loading visual">
        <div class="sk-bar" style="width:42%"></div>
        <div class="sk-chart">
          {#each [55, 80, 40, 90, 65, 75] as hgt, i (i)}<span style="height:{hgt}%"></span>{/each}
        </div>
        <div class="sk-bar" style="width:68%"></div>
      </div>
    {:else if onpointclick && points.length && !reactMode}
      <!-- Cross-highlight hit columns + specific tooltip, over SVG and
           bklit islands alike. -->
      <div class="point-layer" role="group" aria-label="Cross-filter by category">
        {#each points as pt, i (i)}
          <button
            type="button"
            class="point-hit"
            class:selected={pt.index !== null && selectedPoint === pt.index}
            class:dimmed={selectedPoint !== null && pt.index !== selectedPoint}
            disabled={pt.index === null}
            aria-label={pt.index === null ? `${pt.label}: ${pt.detail}` : `Filter by ${pt.label}: ${pt.detail}`}
            aria-pressed={pt.index !== null && selectedPoint === pt.index}
            onclick={() => { if (pt.index !== null) onpointclick?.(pt.index) }}
            onmouseenter={() => (hoverPoint = i)}
            onmouseleave={() => (hoverPoint = null)}
            onfocus={() => (hoverPoint = i)}
            onblur={() => (hoverPoint = null)}
          ></button>
        {/each}
      </div>
      {#if hoverPoint !== null && points[hoverPoint]}
        <div class="point-tip" style="left:{((hoverPoint + 0.5) / points.length) * 100}%">
          <strong>{points[hoverPoint].label}</strong>
          <span>{points[hoverPoint].detail}</span>
        </div>
      {/if}
    {:else if reactMode && hoverPoint !== null && points[hoverPoint]}
      <div class="point-tip" style="left:{((hoverPoint + 0.5) / points.length) * 100}%">
        <strong>{points[hoverPoint].label}</strong>
        <span>{points[hoverPoint].detail}</span>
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
    /* Editor: clicks belong to the canvas underneath (select, drag,
       slicer and cross-filter hit regions); only the dashboard's
       cross-filter layer takes clicks. */
    pointer-events: none;
  }
  .animated-visual.interactive { pointer-events: auto; }
  .load-error {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: flex-start; justify-content: center; gap: 6px; padding: 14px;
    color: #173a5e; font-size: 12px; pointer-events: auto;
  }
  .load-error button {
    border: 1px solid #cbd8e6; background: #eef3f9; color: #173a5e;
    border-radius: 8px; padding: 3px 12px; cursor: pointer; font-weight: 600;
  }
  .point-hit:disabled { cursor: default; }
  .animated-visual :global(svg) {
    display: block;
    width: 100%;
    height: 100%;
  }
  .react-island {
    position: absolute;
    inset: 0;
    animation: island-in 0.65s cubic-bezier(.22,1,.36,1) both;
  }
  @keyframes island-in {
    from { opacity: 0; transform: translateY(8px) scale(.99); }
    to { opacity: 1; transform: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .react-island { animation: none; }
  }
  .animated-visual :global(.text-chart-label),
  .animated-visual :global(svg text) {
    fill: #334155;
  }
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
  }
  .point-layer {
    position: absolute;
    inset: 0;
    display: flex;
  }
  .point-hit {
    flex: 1;
    border: none;
    background: transparent;
    cursor: pointer;
    padding: 0;
  }
  .point-hit:hover, .point-hit:focus-visible {
    background: rgb(23 63 95 / 0.06);
    outline: none;
  }
  .point-hit.selected {
    box-shadow: inset 0 0 0 2px #f97316;
    background: rgb(249 115 22 / 0.08);
  }
  .point-hit.dimmed {
    background: rgb(255 255 255 / 0.45);
  }
  .point-tip {
    position: absolute;
    top: 8px;
    transform: translateX(-50%);
    max-width: 90%;
    padding: 6px 10px;
    border-radius: 8px;
    background: rgb(15 23 42 / 0.94);
    color: #f8fafc;
    font-size: 12px;
    box-shadow: 0 10px 28px rgb(15 23 42 / 0.28);
    backdrop-filter: blur(6px);
    pointer-events: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    z-index: 3;
  }
  .point-tip strong { margin-right: 8px; }
</style>
