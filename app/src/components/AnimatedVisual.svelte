<script lang="ts">
  import * as backend from '../lib/backend'
  import {
    ANIMATED_THEMES,
    animatedFor,
    chartData,
    getStyle,
    onStyleChange,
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
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange(() => styleVersion++))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(reportName, pageName, visualName)
  })
  const chartId = $derived(forceAnimated ? animatedFor(visualType) : (style.chart ?? animatedFor(visualType)))

  let svg = $state<string | null>(null)
  let reactHost = $state<HTMLDivElement | null>(null)
  let reactMode = $state(false)
  let host = $state<HTMLDivElement | null>(null)
  let fxCanvas = $state<HTMLCanvasElement | null>(null)
  let seq = 0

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

  function playCountUp(root: HTMLElement) {
    root.querySelectorAll('.countup').forEach((el) => {
      const target = Number(el.getAttribute('data-value') ?? 0)
      if (reduced()) return
      const t0 = performance.now()
      const tick = (t: number) => {
        const f = Math.min(1, (t - t0) / 950)
        const v = target * (1 - Math.pow(1 - f, 3))
        el.textContent =
          Math.abs(v) >= 1e9
            ? `${(v / 1e9).toFixed(1)}B`
            : Math.abs(v) >= 1e6
              ? `${(v / 1e6).toFixed(1)}M`
              : Math.abs(v) >= 1e3
                ? `${(v / 1e3).toFixed(1)}K`
                : String(Math.round(v * 100) / 100)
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
      return
    }
    const mine = ++seq
    const chart = chartId
    const effect = style.effect
    const variant = style.gaugeVariant
    const design = style.design ?? null
    const theme = style.theme ?? null
    let stopFx: (() => void) | null = null
    void backend.visualDataCsv(reportId, pageId, visualName).then((r) => {
      if (mine !== seq) return
      const data: ChartData | null = r.ok && r.value.trim() ? chartData(r.value) : null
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
      svg = renderAnimated(chart, data, { width, height, title, effect, gaugeVariant: variant, design, theme })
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
          } catch { /* fall through to SVG */ }
          if (mine === seq) reactMode = false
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
    })
    return () => {
      stopFx?.()
    }
  })
</script>

{#if svg || reactMode}
  <div class="animated-visual" bind:this={host}>
    <div class="react-island" bind:this={reactHost} hidden={!reactMode}></div>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
    {@html svg}
    <canvas class="fx-layer" bind:this={fxCanvas}></canvas>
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
</style>
