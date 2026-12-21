<script lang="ts">
  import AnimatedVisual from '../AnimatedVisual.svelte'
  import { animatedFor } from '../../lib/animated'
  import type { PageDto, ReportDto } from '../../lib/bindings'

  // PowerBA-style dashboard surface for published view mode: rounded cards
  // laid out from the page's visual rectangles, bklit Animated charts inside
  // (all charts/map from bklit, no ECharts), title on top. The fidelity
  // canvas remains the editor surface.
  let {
    report,
    page,
    title,
    generation,
  }: { report: ReportDto; page: PageDto; title: string; generation: number } = $props()

  const visuals = $derived(page.visuals.filter((v) => !v.hidden && !v.isGroup))
  const pct = (v: number, total: number) => `${(v / Math.max(total, 1)) * 100}%`
</script>

<div class="dashboard">
  <header>
    <h1>{title}</h1>
    <span class="page-name">{page.displayName}</span>
  </header>
  <div class="board" style="aspect-ratio: {page.width} / {page.height}">
    {#each visuals as v (v.id)}
      <section
        class="card"
        style="left:{pct(v.position.x, page.width)};top:{pct(v.position.y, page.height)};width:{pct(v.position.width, page.width)};height:{pct(v.position.height, page.height)}"
      >
        {#if v.title}<h2>{v.title}</h2>{/if}
        <div class="card-body">
          {#if animatedFor(v.visualType)}
            <AnimatedVisual
              reportId={report.id}
              pageId={page.id}
              reportName={report.name}
              pageName={page.name}
              visualName={v.name}
              visualType={v.visualType}
              title={v.title}
              width={Math.max(v.position.width, 120)}
              height={Math.max(v.position.height - 28, 80)}
              {generation}
              forceAnimated
            />
          {:else}
            <p class="fallback">{v.visualType}</p>
          {/if}
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  .dashboard { padding: 18px 22px; background: linear-gradient(180deg, #eef3f9, #f7fafc); min-height: 100%; box-sizing: border-box; }
  header { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; }
  h1 { margin: 0; font-size: 28px; color: #0f3556; letter-spacing: -0.02em; }
  .page-name { color: #5b7186; font-size: 13px; }
  .board { position: relative; width: 100%; }
  .card {
    position: absolute; box-sizing: border-box; padding: 10px 12px;
    background: #fff; border-radius: 14px; box-shadow: 0 6px 24px rgba(15, 53, 86, 0.10);
    overflow: hidden; display: flex; flex-direction: column;
  }
  .card h2 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: #173a5e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-body { position: relative; flex: 1; min-height: 0; }
  .fallback { color: #7a8ca0; font-size: 12px; }
</style>
