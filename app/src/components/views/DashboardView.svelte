<script lang="ts">
  import AnimatedVisual from '../AnimatedVisual.svelte'
  import { parseCsv } from '../../lib/animated'
  import * as backend from '../../lib/backend'
  import type { PageDto, ReportDto, VisualDto } from '../../lib/bindings'

  // PowerBA-style dashboard surface for published view mode: rounded cards
  // laid out from the page's visual rectangles, bklit Animated charts inside
  // (all charts/map from bklit, no ECharts), title on top. EVERY visual type
  // renders as a card (animatedFor is total) — no label fallback. Slicers
  // become PowerBA dropdowns wired to the engine's canvas hits; KPI cards
  // carry delta + sparkline; globe/map use the bklit catalog globe.
  // powerba-anim global motion: staggered card entrance, replayed whenever
  // the data generation changes (slicer/cross-filter).
  let {
    report,
    page,
    title,
    generation,
    oninteract,
  }: {
    report: ReportDto
    page: PageDto
    title: string
    generation: number
    oninteract?: () => void
  } = $props()

  const visuals = $derived(page.visuals.filter((v) => !v.hidden && !v.isGroup))
  const pct = (v: number, total: number) => `${(v / Math.max(total, 1)) * 100}%`
  const isSlicer = (v: VisualDto) => v.visualType.toLowerCase().includes('slicer')
  const isText = (v: VisualDto) => ['textbox', 'shape', 'basicShape', 'image', 'actionButton', 'pageNavigator', 'bookmarkNavigator', 'group'].includes(v.visualType)

  // Slicer dropdown options from the visual's own summarized data.
  let slicerOptions = $state<Record<string, string[]>>({})
  $effect(() => {
    void generation
    for (const v of visuals.filter(isSlicer)) {
      void backend.visualDataCsv(report.id, page.id, v.name).then((r) => {
        if (r.ok) slicerOptions = { ...slicerOptions, [v.name]: parseCsv(r.value).slice(1).map((row) => row[0] ?? '').filter(Boolean) }
      })
    }
  })

  // Chosen value per slicer, bound to the <select> so the board re-render
  // (generation key) does not snap it back to "All".
  let slicerValue = $state<Record<string, string>>({})
  async function pickSlicer(v: VisualDto, value: string) {
    slicerValue = { ...slicerValue, [v.name]: value }
    if (!value) {
      await backend.clearSelections(report.id, page.id, v.name)
    } else {
      // Set the selection by value in the engine (`canvas.setSlicer`), so
      // filtering/cross-filter stay engine-true. Numeric options (a Year
      // slicer) go as numbers; text options as text.
      const num = Number(value)
      await backend.setSlicer(report.id, page.id, v.name, [value.trim() !== '' && Number.isFinite(num) ? num : value])
    }
    oninteract?.()
  }
</script>

<div class="dashboard">
  <header>
    <h1>{title}</h1>
    <span class="page-name">{page.displayName}</span>
  </header>
  {#key generation}
    <div class="board" style="aspect-ratio: {page.width} / {page.height}">
      {#each visuals as v, i (v.id)}
        <section
          class="card"
          style="left:{pct(v.position.x, page.width)};top:{pct(v.position.y, page.height)};width:{pct(v.position.width, page.width)};height:{pct(v.position.height, page.height)};animation-delay:{Math.min(i * 70, 560)}ms"
        >
          {#if v.title && !isText(v)}<h2>{v.title}</h2>{/if}
          <div class="card-body">
            {#if isSlicer(v)}
              <label class="slicer">
                <span>{v.title ?? v.fields[0]?.displayName ?? 'Filter'}</span>
                <select value={slicerValue[v.name] ?? ''} onchange={(e) => void pickSlicer(v, (e.target as HTMLSelectElement).value)}>
                  <option value="">All</option>
                  {#each slicerOptions[v.name] ?? [] as opt (opt)}
                    <option value={opt}>{opt}</option>
                  {/each}
                </select>
              </label>
            {:else if isText(v)}
              <p class="text-visual">{v.title ?? ''}</p>
            {:else}
              <AnimatedVisual
                reportId={report.id}
                pageId={page.id}
                reportName={report.name}
                pageName={page.name}
                visualName={v.name}
                visualType={v.visualType}
                title={null}
                width={Math.max(v.position.width, 120)}
                height={Math.max(v.position.height - 28, 80)}
                {generation}
                forceAnimated
                svgOnly={['pieChart','donutChart','tableEx','pivotTable','kpi','scorecard','cardVisual','card','multiRowCard'].includes(v.visualType)}
              />
            {/if}
          </div>
        </section>
      {/each}
    </div>
  {/key}
</div>

<style>
  .dashboard { padding: 18px 22px; background: linear-gradient(180deg, #eef3f9, #f7fafc); height: 100%; min-height: 0; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; }
  header { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; }
  h1 { margin: 0; font-size: 28px; color: #0f3556; letter-spacing: -0.02em; }
  .page-name { color: #5b7186; font-size: 13px; }
  .board { position: relative; width: 100%; }
  @keyframes card-in { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
  .card {
    position: absolute; box-sizing: border-box; padding: 10px 12px;
    background: #fff; border-radius: 14px; box-shadow: 0 6px 24px rgba(15, 53, 86, 0.10);
    overflow: hidden; display: flex; flex-direction: column;
    animation: card-in .65s cubic-bezier(.22,1,.36,1) both;
  }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  .card h2 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: #173a5e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-body { position: relative; flex: 1; min-height: 0; }
  .slicer { display: flex; flex-direction: column; gap: 6px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #5b7186; }
  .slicer select { padding: 8px 10px; border: 1px solid #cbd8e6; border-radius: 9px; background: #fff; font-size: 14px; color: #173a5e; }
  .text-visual { margin: 0; font-size: 15px; font-weight: 600; color: #173a5e; white-space: pre-wrap; }
</style>
