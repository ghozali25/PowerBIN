<script lang="ts">
  import * as backend from '../lib/backend'
  import {
    ANIMATED_THEMES,
    animatedFor,
    chartData,
    getStyle,
    onStyleChange,
    countUpText,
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
    /** Cross-highlight: a category point was clicked (viewer). */
    onpointclick?: (index: number) => void
    selectedPoint?: number | null
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange(() => styleVersion++))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(reportName, pageName, visualName)
  })
  const chartId = $derived(style.chart ?? animatedFor(visualType))

  let svg = $state<string | null>(null)
  let reactHost = $state<HTMLDivElement | null>(null)
  let reactMode = $state(false)
  let host = $state<HTMLDivElement | null>(null)
  let fxCanvas = $state<HTMLCanvasElement | null>(null)
  let loading = $state(forceAnimated)
  let shownChart = $state<string | null>(null)
  let points = $state<{ label: string; detail: string }[]>([])
  let hoverPoint = $state<number | null>(null)
  let seq = 0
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
  // View/Edit parity: the bklit island draws a donut as concentric rings
  // + a progress list, drops series on multi-measure charts and collides
  // category labels in small editor rectangles. DashboardView already
  // forced SVG for those; Edit Animated must match, whoever the caller is.
  const svgForced = $derived(
    svgOnly ||
      ['pie', 'ring', 'kpi', 'card', 'multirow', 'table', 'matrix', 'treemap', 'scatter', 'slicerpanel', 'datepicker'].includes(chartId) ||
      (fields.length >= 3 && ['bar', 'line', 'area', 'composed'].includes(chartId)) ||
      // Narrow editor rectangles: bklit category labels collide
      // (Camping/Hiking/… on one line); SVG truncates/rotates instead.
      (chartId === 'bar' && width < 360),
  )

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
        // A newer render superseded this one: stop writing its values.
        if (mine !== seq || !el.isConnected) return
        // rAF timestamps can precede t0 (frame time vs now): clamp, or
        // the first frame shows a small negative value (-3.3K).
        const f = Math.min(1, Math.max(0, (t - t0) / 950))
        const v = target * (1 - Math.pow(1 - f, 3))
        el.textContent = countUpText(f < 1 ? (Number.isInteger(target) ? Math.round(v) : v) : target, target, fmt)
        if (f < 1) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  }

  $effect(() => {
    const gen = generation
    void gen
    if (!forceAnimated && style.mode !== 'animated') {
      svg = null
      reactMode = false
      loading = false
      return
    }
    // Skeleton only on first load / chart-type change. Reloading the same
    // chart (generation bump after a slicer or render) kept blanking every
    // visual to a skeleton flash; keep the previous drawing until the new
    // data lands, then swap in place.
    const chart = chartId
    loading = (!svg && !reactMode) || shownChart !== chart
    const mine = ++seq
    const effect = style.effect
    const variant = style.gaugeVariant
    const design = style.design ?? null
    const theme = style.theme ?? null
    let stopFx: (() => void) | null = null
    const fmtMap = formats
    const forceSvg = svgForced
    void backend.visualDataCsv(reportId, pageId, visualName).then((r) => {
      if (mine !== seq) return
      loading = false
      shownChart = chart
      const data: ChartData | null = r.ok && r.value.trim() ? chartData(r.value) : null
      if (!data || (!data.labels.length && !data.series.length)) {
        // No summarized data (textbox/image/button, or query failed):
        // in the editor leave the fidelity visual visible instead of
        // covering it with an opaque "No data" card. Dashboard
        // (forceAnimated) shows the visual title as a card.
        reactMode = false
        // Never surface the raw visualType ("cardVisual", "lineChart")
        // as the card text: during a refresh every visual briefly has
        // no summarized data and the board read as type names.
        svg = forceAnimated
          ? renderAnimated('card', { labels: [title ?? 'No data'], series: [], headers: [title ?? 'No data'], rows: [[title ?? 'No data']] }, { width, height, title: null, effect: null, gaugeVariant: null, design, theme })
          : null
        return
      }
      const categorical = ['bar', 'pie', 'ring', 'treemap', 'funnel', 'area', 'line', 'composed', 'radar', 'waterfall'].includes(chart)
      // Hit columns must follow the rendered/backend order: both
      // renderAnimated and the fidelity hit regions sort categorical
      // charts largest-first, while the CSV export is alphabetical with
      // a leading blank row. Sorting the points the same way makes the
      // callback index match the backend dataPoint index (clicking
      // Camping filters Camping, not the alphabetical neighbour).
      // Whole month token + majority: "Juniper …" is a product, not June.
      const timeLike = data.labels.length > 0
        && data.labels.filter((l) => /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i.test(String(l).trim()) || /^\d{4}(-\d{1,2})?$/.test(String(l).trim())).length * 2 >= data.labels.length
      const sortedOrder = ['bar', 'pie', 'ring', 'funnel'].includes(chart) && !timeLike
        ? data.labels.map((_, i) => i).sort((a, b) => Math.abs(data.series[0]?.values[b] ?? 0) - Math.abs(data.series[0]?.values[a] ?? 0))
        : data.labels.map((_, i) => i)
      points = categorical && data.labels.length > 1 && data.labels.length <= 40 && data.series.length
        ? sortedOrder
            .map((i) => ({
              label: String(data.labels[i]).trim(),
              detail: data.series.map((sr) => `${sr.name}: ${formatWithString(sr.values[i] ?? 0, fmtMap[sr.name])}`).join(' · '),
            }))
            .filter((pt) => pt.label !== '' && pt.label !== '(Blank)')
        : []
      svg = renderAnimated(chart, data, { width, height, title, effect, gaugeVariant: variant, design, theme, formats: fmtMap })
      // Real bklit React island first (PowerBA stack: React + motion + d3 +
      // Tailwind CSS), exactly as PowerBA renders its catalog. Charts bklit
      // has no component for fall back to the SVG renderer + canvas effects.
      const fxChart = (FX_IDS as readonly string[]).includes(chart)
      // bklit catalog takes at most two numeric series; text-only data
      // and 3+ measures render in SVG so no real data is dropped.
      if (!forceSvg && !fxChart && !effect && data.series.length >= 1 && data.series.length <= 2) {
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
          } catch { /* fall through to SVG */ }
          if (mine === seq) reactMode = false
        })()
      } else reactMode = false
      if (!svg) return
      requestAnimationFrame(() => {
        if (mine !== seq || !host) return
        playEntrance(host)
        playCountUp(host, mine)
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
    })
    return () => {
      stopFx?.()
    }
  })
</script>

{#if svg || reactMode || loading}
  <div class="animated-visual" bind:this={host} aria-busy={loading}>
    <div class="react-island" bind:this={reactHost} hidden={!reactMode || loading}></div>
    {#if !loading}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
      {@html svg}
    {/if}
    <canvas class="fx-layer" bind:this={fxCanvas}></canvas>
    {#if loading}
      <div class="skeleton" role="status" aria-label="Loading visual">
        <div class="sk-bar" style="width:42%"></div>
        <div class="sk-chart">
          {#each [55, 80, 40, 90, 65, 75] as hgt, i (i)}<span style="height:{hgt}%"></span>{/each}
        </div>
        <div class="sk-bar" style="width:68%"></div>
      </div>
    {:else if onpointclick && points.length}
      <!-- Cross-highlight hit columns + specific tooltip, over SVG and
           bklit islands alike. -->
      <div class="point-layer" role="group" aria-label="Cross-filter by category">
        {#each points as pt, i (i)}
          <button
            type="button"
            class="point-hit"
            class:selected={selectedPoint === i}
            class:dimmed={selectedPoint !== null && selectedPoint !== i}
            aria-label={`Filter by ${pt.label}: ${pt.detail}`}
            aria-pressed={selectedPoint === i}
            onclick={() => onpointclick?.(i)}
            onmouseenter={() => (hoverPoint = i)}
            onmouseleave={() => (hoverPoint = null)}
            onfocus={() => (hoverPoint = i)}
            onblur={() => (hoverPoint = null)}
          ></button>
        {/each}
      </div>
      {#if hoverPoint !== null && points[hoverPoint]}
        <div class="point-tip" style="left:clamp(92px, {((hoverPoint + 0.5) / points.length) * 100}%, calc(100% - 92px))">
          <strong>{points[hoverPoint].label}</strong>
          <span>{points[hoverPoint].detail}</span>
        </div>
      {/if}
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
  .point-hit:hover {
    background: rgb(23 63 95 / 0.06);
  }
  .point-hit:focus-visible {
    background: rgb(23 63 95 / 0.06);
    outline: 2px solid #f97316;
    outline-offset: -2px;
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
    background: #16213a;
    color: #f4f7fc;
    font-size: 12px;
    pointer-events: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    z-index: 3;
  }
  .point-tip strong { margin-right: 8px; }
</style>
