<script lang="ts">
  import * as backend from '../lib/backend'
  import { animatedFor, chartData, getStyle, onStyleChange, renderAnimated } from '../lib/animated'

  // One visual drawn in Animated style over its fidelity rectangle. Data is
  // the engine's summarized visual data (filters/slicers applied), refetched
  // whenever the page re-renders (generation changes).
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
  } = $props()

  let styleVersion = $state(0)
  $effect(() => onStyleChange(() => styleVersion++))

  const style = $derived.by(() => {
    void styleVersion
    return getStyle(reportName, pageName, visualName)
  })
  const chartId = $derived(style.chart ?? animatedFor(visualType))

  let svg = $state<string | null>(null)
  let host = $state<HTMLDivElement | null>(null)
  let seq = 0
  $effect(() => {
    const gen = generation
    void gen
    if (style.mode !== 'animated' || !chartId) {
      svg = null
      return
    }
    const mine = ++seq
    const chart = chartId
    const effect = style.effect
    const variant = style.gaugeVariant
    const design = style.design ?? null
    const theme = style.theme ?? null
    void backend.visualDataCsv(reportId, pageId, visualName).then((r) => {
      if (mine !== seq) return
      svg = r.ok
        ? renderAnimated(chart, chartData(r.value), { width, height, title, effect, gaugeVariant: variant, design, theme })
        : null
      if (svg) requestAnimationFrame(() => {
        host?.querySelectorAll('.countup').forEach((el) => {
          const target = Number(el.getAttribute('data-value') ?? 0)
          const t0 = performance.now()
          const tick = (t: number) => {
            const f = Math.min(1, (t - t0) / 800)
            const v = target * (1 - Math.pow(1 - f, 3))
            el.textContent = Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v * 100) / 100)
            if (f < 1) requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        })
      })
    })
  })
</script>

{#if svg}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- own generated SVG, text escaped in renderAnimated -->
  <div class="animated-visual" bind:this={host}>{@html svg}</div>
{/if}

<style>
  .animated-visual {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: 4px;
    pointer-events: none;
  }
</style>
