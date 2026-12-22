<script lang="ts">
  import AnimatedVisual from '../AnimatedVisual.svelte'
  import { parseCsv } from '../../lib/animated'
  import { oaDateToIso, parseDate, periodFor, relativePeriods } from '../../lib/slicerRange'
  import * as backend from '../../lib/backend'
  import type { PageDto, ReportDto, VisualDto } from '../../lib/bindings'
  import type { ZoomMode } from '../../lib/shell'

  // PowerBA-style dashboard surface for published view mode: rounded cards
  // laid out from the page's visual rectangles, bklit Animated charts inside
  // (all charts/map from bklit, no ECharts), title on top. The board fits
  // the available height at Fit-to-page (like Edit), honours the status-bar
  // zoom, and stacks cards vertically on mobile instead of shrinking the
  // page. Slicers keep their real mode: multi-select list, Between range and
  // relative-date controls all drive the engine. Bar/slice clicks
  // cross-highlight through the canvas hit regions.
  let {
    report,
    page,
    title,
    generation,
    oninteract,
    zoomMode = 'fitPage',
    zoomPercent = 100,
    onzoom,
    mobile = false,
  }: {
    report: ReportDto
    page: PageDto
    title: string
    generation: number
    oninteract?: () => void
    zoomMode?: ZoomMode
    zoomPercent?: number
    onzoom?: (percent: number) => void
    mobile?: boolean
  } = $props()

  const DECORATIVE = ['shape', 'basicShape', 'image', 'actionButton', 'pageNavigator', 'bookmarkNavigator', 'group']
  const isSlicer = (v: VisualDto) => v.visualType.toLowerCase().includes('slicer')
  const isText = (v: VisualDto) => v.visualType === 'textbox'
  const visuals = $derived(
    page.visuals
      .filter((v) => !v.hidden && !v.isGroup)
      // Decorative shapes/buttons with no text are not empty white cards.
      .filter((v) => !(DECORATIVE.includes(v.visualType) && !v.title?.trim()))
      .filter((v) => !(isText(v) && !v.title?.trim()))
      .slice()
      .sort((a, b) => a.position.z - b.position.z),
  )
  const pct = (v: number, total: number) => `${(v / Math.max(total, 1)) * 100}%`

  // Fit-to-page / zoom: measure the surface, scale the board to fit both
  // dimensions (never wider than the surface at fit), report the
  // effective percent so the status bar label is the real zoom.
  let surfaceW = $state(0)
  let surfaceH = $state(0)
  const stacked = $derived(mobile || (surfaceW > 0 && surfaceW < 640))
  const scale = $derived.by(() => {
    if (stacked || surfaceW <= 0 || page.width <= 0) return 1
    const availW = Math.max(200, surfaceW - 44)
    const availH = Math.max(80, surfaceH - 118)
    switch (zoomMode) {
      case 'fitPage':
        return Math.min(availW / page.width, availH / page.height)
      case 'fitWidth':
        return availW / page.width
      case 'actual':
        return 1
      case 'custom':
        return Math.max(0.1, zoomPercent / 100)
    }
  })
  $effect(() => {
    if (!stacked && surfaceW > 0) onzoom?.(Math.round(scale * 1000) / 10)
  })

  // Switching page starts at the top: the previous page's scroll offset
  // must not carry over (the component is reused across pages).
  let dashboardEl = $state<HTMLDivElement | null>(null)
  let shownPageId = $state<number | null>(null)
  $effect(() => {
    if (page.id !== shownPageId) {
      shownPageId = page.id
      if (dashboardEl) {
        dashboardEl.scrollTop = 0
        dashboardEl.scrollLeft = 0
      }
    }
  })

  const isCardLike = (v: VisualDto) => ['kpi', 'scorecard', 'cardVisual', 'card'].includes(v.visualType)
  const isHeaderText = (v: VisualDto) => isText(v) && v.position.y < 20 && v.position.width > 300
  // Multi-measure cartesian charts and treemap/scatter render in SVG so
  // every series gets a legend and labels truncate instead of colliding
  // (the bklit island draws one series / untruncated labels there).
  const svgOnlyFor = (v: VisualDto) =>
    ['pieChart', 'donutChart', 'tableEx', 'pivotTable', 'kpi', 'scorecard', 'cardVisual', 'card', 'multiRowCard', 'treemap', 'scatterChart'].includes(v.visualType) ||
    (v.fields.length >= 3 &&
      ['clusteredBarChart', 'barChart', 'clusteredColumnChart', 'columnChart', 'stackedBarChart', 'stackedColumnChart', 'lineChart', 'areaChart', 'stackedAreaChart', 'lineClusteredColumnComboChart', 'lineStackedColumnComboChart'].includes(v.visualType))
  const textFont = $derived(stacked ? 13 : Math.max(10, Math.min(14, 13 * scale)))
  // Stacked (mobile) reading order is the page layout (top-to-bottom,
  // left-to-right), not z-order: FMCG stacked Total Revenue above its
  // own title textbox because the chart's z was lower.
  const displayVisuals = $derived(
    stacked ? visuals.slice().sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x) : visuals,
  )
  // Stacked card height: KPI/card strips size to their measure grid
  // (one row on a wide stacked board, two columns at 390px) instead of
  // a fixed 280/360px box with the cards floating in empty space.
  const stackedHeight = (v: VisualDto) => {
    if (isCardLike(v)) {
      const n = Math.max(1, v.fields.length)
      const boardW = Math.max(280, Math.min(536, surfaceW - 68))
      const cols = (boardW - 24) / n < 118 && n > 2 ? 2 : n
      return Math.ceil(n / cols) * 92 + 18
    }
    return v.fields.length > 2 ? 280 : Math.min(360, Math.max(150, v.position.height))
  }

  // Slicer state is hydrated from the rendered page (interactions +
  // selections), so a saved range/relative/list filter shows its real
  // values and Clear is enabled before the first Apply. Every request is
  // generation-guarded (a slow older response never overwrites a newer
  // page) and every result checks r.ok: failures surface, state rolls back.
  let slicerOptions = $state<Record<string, string[]>>({})
  let slicerValue = $state<Record<string, string[]>>({})
  let busySlicer = $state<string | null>(null)
  let slicerError = $state<string | null>(null)
  /** Slicers with an applied range/relative filter (Clear stays enabled). */
  let appliedSlicer = $state<Record<string, boolean>>({})
  /** Range slicer field is a date (date inputs, ISO bounds). */
  let rangeIsDate = $state<Record<string, boolean>>({})
  let rangeDraft = $state<Record<string, { low: string; high: string }>>({})
  type RelativeDraft = { anchor: 'last' | 'next' | 'this'; duration: number; period: string; includeToday: boolean; time: boolean }
  let relativeDraft = $state<Record<string, RelativeDraft>>({})
  const relOf = (v: VisualDto): RelativeDraft =>
    relativeDraft[v.name] ?? { anchor: 'last', duration: 3, period: 'months', includeToday: true, time: false }
  let hydrateSeq = 0
  let dirtyDraft = $state<Record<string, boolean>>({})

  $effect(() => {
    void generation
    const mine = ++hydrateSeq
    const reportId = report.id
    const pageId = page.id
    for (const v of visuals.filter(isSlicer)) {
      if (v.slicerMode === 'Between' || v.slicerMode === 'Relative') continue
      void backend.visualDataCsv(reportId, pageId, v.name).then((r) => {
        if (mine !== hydrateSeq) return
        if (r.ok) slicerOptions = { ...slicerOptions, [v.name]: parseCsv(r.value).slice(1).map((row) => row[0] ?? '').filter(Boolean) }
      })
    }
    void backend.renderPage(reportId, pageId).then((r) => {
      if (mine !== hydrateSeq || !r.ok) return
      const nextValue: Record<string, string[]> = {}
      for (const sel of r.value.selections) {
        if (sel.kind === 'slicer' && sel.values?.length) nextValue[sel.visual] = [...sel.values]
      }
      if (!busySlicer) slicerValue = nextValue
      const nextApplied: Record<string, boolean> = {}
      const nextIsDate: Record<string, boolean> = { ...rangeIsDate }
      const nextRange: Record<string, { low: string; high: string }> = { ...rangeDraft }
      const nextRel: Record<string, RelativeDraft> = { ...relativeDraft }
      for (const it of r.value.interactions) {
        if (it.range) {
          nextIsDate[it.visual] = it.range.isDate
          const applied = it.hasSelection
          nextApplied[it.visual] = applied
          if (!dirtyDraft[it.visual] && busySlicer !== it.visual) {
            nextRange[it.visual] = applied
              ? {
                  low: it.range.low == null ? '' : it.range.isDate ? oaDateToIso(it.range.low) : String(it.range.low),
                  high: it.range.high == null ? '' : it.range.isDate ? oaDateToIso(it.range.high) : String(it.range.high),
                }
              : { low: '', high: '' }
          }
        }
        if (it.relative) {
          nextApplied[it.visual] = it.relative.active
          if (!dirtyDraft[it.visual] && busySlicer !== it.visual) {
            nextRel[it.visual] = {
              anchor: it.relative.anchor,
              duration: it.relative.duration ?? 1,
              period: periodFor(it.relative.anchor, it.relative.time, it.relative.period),
              includeToday: it.relative.includeToday,
              time: it.relative.time,
            }
          }
        }
      }
      appliedSlicer = nextApplied
      rangeIsDate = nextIsDate
      rangeDraft = nextRange
      relativeDraft = nextRel
    })
  })

  async function runSlicer(v: VisualDto, run: () => Promise<{ ok: boolean; error?: string }>): Promise<boolean> {
    busySlicer = v.name
    slicerError = null
    try {
      const r = await run()
      if (!r.ok) {
        slicerError = r.error ?? 'The filter could not be applied.'
        return false
      }
      dirtyDraft = { ...dirtyDraft, [v.name]: false }
      oninteract?.()
      return true
    } finally {
      busySlicer = null
    }
  }

  // List slicers are real multi-select: every checked value is sent to
  // the engine together (setSlicer replaces the selection), unchecking
  // the last value clears the slicer.
  const slicerChecked = (v: VisualDto, opt: string) => (slicerValue[v.name] ?? []).includes(opt)
  const slicerChoices = (v: VisualDto) => {
    const opts = [...new Set(slicerOptions[v.name] ?? [])]
    for (const val of slicerValue[v.name] ?? []) if (!opts.includes(val)) opts.push(val)
    return opts
  }
  async function toggleSlicer(v: VisualDto, opt: string, checked: boolean) {
    const before = slicerValue[v.name] ?? []
    const next = checked ? [...before, opt] : before.filter((x) => x !== opt)
    slicerValue = { ...slicerValue, [v.name]: next }
    const ok = await runSlicer(v, () =>
      !next.length
        ? backend.clearSelections(report.id, page.id, v.name)
        : backend.setSlicer(report.id, page.id, v.name, next.map((value) => (value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value))),
    )
    if (!ok) slicerValue = { ...slicerValue, [v.name]: before }
  }
  async function clearSlicer(v: VisualDto) {
    const before = slicerValue[v.name] ?? []
    if (!before.length) return
    slicerValue = { ...slicerValue, [v.name]: [] }
    const ok = await runSlicer(v, () => backend.clearSelections(report.id, page.id, v.name))
    if (!ok) slicerValue = { ...slicerValue, [v.name]: before }
  }

  // Between (range) slicers: numeric or date inputs wired to canvas.setRange.
  async function applyRange(v: VisualDto) {
    const draft = rangeDraft[v.name] ?? { low: '', high: '' }
    const isDate = rangeIsDate[v.name] ?? false
    const bound = (text: string) => (text.trim() === '' ? null : isDate ? parseDate(text) : Number(text))
    const low = bound(draft.low)
    const high = bound(draft.high)
    if ((draft.low.trim() !== '' && (low === null || (typeof low === 'number' && !Number.isFinite(low)))) ||
        (draft.high.trim() !== '' && (high === null || (typeof high === 'number' && !Number.isFinite(high))))) {
      slicerError = isDate ? 'Enter dates as YYYY-MM-DD.' : 'Enter numbers for the range.'
      return
    }
    if (low !== null && high !== null && low > high) {
      slicerError = 'The range start is after its end.'
      return
    }
    if (await runSlicer(v, () => backend.setRange(report.id, page.id, v.name, low, high)))
      appliedSlicer = { ...appliedSlicer, [v.name]: low !== null || high !== null }
  }
  async function clearRange(v: VisualDto) {
    rangeDraft = { ...rangeDraft, [v.name]: { low: '', high: '' } }
    if (await runSlicer(v, () => backend.setRange(report.id, page.id, v.name, null, null)))
      appliedSlicer = { ...appliedSlicer, [v.name]: false }
  }

  // Relative-date slicers: anchor + duration + period (canvas.setRelativeDate).
  async function applyRelative(v: VisualDto) {
    const d = relOf(v)
    const period = periodFor(d.anchor, d.time, d.period as never)
    if (await runSlicer(v, () =>
      backend.setRelativeDate(report.id, page.id, v.name, {
        anchor: d.anchor,
        duration: Math.max(1, Math.round(d.duration) || 1),
        period,
        includeToday: d.includeToday,
      }),
    )) appliedSlicer = { ...appliedSlicer, [v.name]: true }
  }
  async function clearRelative(v: VisualDto) {
    if (await runSlicer(v, () => backend.setRelativeDate(report.id, page.id, v.name, null)))
      appliedSlicer = { ...appliedSlicer, [v.name]: false }
  }

  // Cross-highlight: click a bar/slice, the engine cross-filters the page
  // (KPIs included) via the fidelity hit region of that data point.
  // Ctrl/shift-click toggles points in/out of a multi-select; a plain
  // click replaces the selection (re-clicking the only point clears it).
  let selected = $state<Record<string, number[]>>({})
  const hasCross = $derived(Object.values(selected).some((idx) => idx.length > 0))
  let hitCache = $state<{ key: string; ids: Set<string> } | null>(null)
  async function pointClick(v: VisualDto, index: number, mods = { ctrl: false, shift: false }) {
    const key = `${report.id}|${page.id}|${generation}`
    if (!hitCache || hitCache.key !== key) {
      const rendered = await backend.renderPage(report.id, page.id)
      if (!rendered.ok) { slicerError = rendered.error; return }
      hitCache = { key, ids: new Set(rendered.value.hitRegions.map((h) => h.id)) }
    }
    const hitId =
      [`${v.name}|dataPoint|0|${index}`, `${v.name}|dataPoint|${index}|0`].find((id) => hitCache?.ids.has(id)) ??
      [...(hitCache?.ids ?? [])].find((id) => id.startsWith(`${v.name}|dataPoint|`) && id.endsWith(`|${index}`))
    if (!hitId) return
    const before = selected
    const mine = before[v.name] ?? []
    if (mods.ctrl || mods.shift) {
      const next = mine.includes(index) ? mine.filter((i) => i !== index) : [...mine, index]
      selected = { ...before, [v.name]: next }
    } else if (mine.length === 1 && mine[0] === index && Object.values(before).every((idx) => idx.length <= 1)) {
      selected = {}
    } else {
      selected = { [v.name]: [index] }
    }
    const r = await backend.canvasClick(report.id, page.id, hitId, mods)
    if (!r.ok) { slicerError = r.error; selected = before; return }
    oninteract?.()
  }
  async function clearCross() {
    const r = await backend.clearSelections(report.id, page.id, null)
    if (!r.ok) { slicerError = r.error; return }
    selected = {}
    oninteract?.()
  }
  // Hover (tooltip/crosshair/dim) works on every chart via
  // AnimatedVisual; these types also cross-filter on datum click.
  const clickable = (v: VisualDto) =>
    ['clusteredColumnChart', 'columnChart', 'clusteredBarChart', 'barChart', 'stackedBarChart', 'stackedColumnChart',
     'pieChart', 'donutChart', 'treemap', 'funnel', 'lineChart', 'areaChart', 'stackedAreaChart',
     'lineClusteredColumnComboChart', 'lineStackedColumnComboChart', 'waterfallChart', 'scatterChart', 'ribbonChart',
    ].includes(v.visualType)
</script>

<div class="dashboard" bind:this={dashboardEl} bind:clientWidth={surfaceW} bind:clientHeight={surfaceH}>
  <header>
    <h1>{title}</h1>
    <span class="page-name">{page.displayName}</span>
    {#if hasCross}
      <button type="button" class="clear-cross" onclick={() => void clearCross()}>
        Clear cross-filter ✕
      </button>
    {/if}
    {#if slicerError}<span class="slicer-error" role="alert">{slicerError}</span>{/if}
  </header>
  <div
    class="board"
    class:stacked
    style={stacked ? '' : `width:${page.width * scale}px;height:${page.height * scale}px`}
  >
    {#each displayVisuals as v, i (v.id)}
      <section
        class="card"
        class:slicer-card={isSlicer(v)}
        class:header-card={isHeaderText(v)}
        class:stacked-card={stacked}
        style={stacked
          ? `animation-delay:${Math.min(i * 70, 560)}ms`
          : `left:${pct(v.position.x, page.width)};top:${pct(v.position.y, page.height)};width:${pct(v.position.width, page.width)};height:${pct(v.position.height, page.height)};animation-delay:${Math.min(i * 70, 560)}ms`}
      >
        {#if v.title && !isText(v) && !isSlicer(v) && !isCardLike(v)}<h2 style="font-size:{textFont}px">{v.title}</h2>{/if}
        <div class="card-body" style={stacked && !isSlicer(v) && !isText(v) ? `height:${v.fields.length > 2 ? 280 : Math.min(360, Math.max(150, v.position.height))}px` : ''}>
          {#if isSlicer(v)}
            {#if v.slicerMode === 'Between'}
              <div class="slicer range-slicer">
                <span>{v.title ?? v.fields[0]?.displayName ?? 'Filter'} (range)</span>
                <div class="range-row">
                  <input type={rangeIsDate[v.name] ? 'date' : 'number'} inputmode="decimal" placeholder="Min" aria-label="Minimum"
                    value={rangeDraft[v.name]?.low ?? ''}
                    oninput={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; rangeDraft = { ...rangeDraft, [v.name]: { low: (e.target as HTMLInputElement).value, high: rangeDraft[v.name]?.high ?? '' } } }} />
                  <span aria-hidden="true">–</span>
                  <input type={rangeIsDate[v.name] ? 'date' : 'number'} inputmode="decimal" placeholder="Max" aria-label="Maximum"
                    value={rangeDraft[v.name]?.high ?? ''}
                    oninput={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; rangeDraft = { ...rangeDraft, [v.name]: { low: rangeDraft[v.name]?.low ?? '', high: (e.target as HTMLInputElement).value } } }} />
                </div>
                <div class="slicer-actions">
                  <button type="button" disabled={busySlicer === v.name} onclick={() => void applyRange(v)}>Apply</button>
                  <button type="button" class="ghost" disabled={busySlicer === v.name || (!appliedSlicer[v.name] && !(rangeDraft[v.name]?.low || rangeDraft[v.name]?.high))} onclick={() => void clearRange(v)}>Clear</button>
                </div>
              </div>
            {:else if v.slicerMode === 'Relative'}
              {@const d = relOf(v)}
              <!-- Compact two-row layout: fits the visual's own rectangle
                   instead of growing over the KPI row below it. -->
              <div class="slicer range-slicer relative-slicer">
                <div class="range-row">
                  <span class="slicer-label">{v.title ?? v.fields[0]?.displayName ?? 'Date'} (relative)</span>
                  <select aria-label="Relative anchor" value={d.anchor}
                    onchange={(e) => { const anchor = (e.target as HTMLSelectElement).value as RelativeDraft['anchor']; dirtyDraft = { ...dirtyDraft, [v.name]: true }; relativeDraft = { ...relativeDraft, [v.name]: { ...d, anchor, period: periodFor(anchor, d.time, d.period as never) } } }}>
                    <option value="last">Last</option>
                    <option value="next">Next</option>
                    <option value="this">This</option>
                  </select>
                  <input type="number" min="1" aria-label="Duration" value={d.duration}
                    oninput={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; relativeDraft = { ...relativeDraft, [v.name]: { ...d, duration: Number((e.target as HTMLInputElement).value) } } }} />
                  <select aria-label="Period" value={d.period}
                    onchange={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; relativeDraft = { ...relativeDraft, [v.name]: { ...d, period: (e.target as HTMLSelectElement).value } } }}>
                    {#each relativePeriods(d.anchor, d.time) as o (o.value)}
                      <option value={o.value}>{o.label}</option>
                    {/each}
                  </select>
                </div>
                <div class="range-row">
                  <label class="include-today">
                    <input type="checkbox" checked={d.includeToday}
                      onchange={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; relativeDraft = { ...relativeDraft, [v.name]: { ...d, includeToday: (e.target as HTMLInputElement).checked } } }} />
                    Include today
                  </label>
                  <div class="slicer-actions">
                    <button type="button" disabled={busySlicer === v.name} onclick={() => void applyRelative(v)}>Apply</button>
                    <button type="button" class="ghost" disabled={busySlicer === v.name || !appliedSlicer[v.name]} onclick={() => void clearRelative(v)}>Clear</button>
                  </div>
                </div>
              </div>
            {:else}
              <div class="slicer">
                <span>{v.title ?? v.fields[0]?.displayName ?? 'Filter'}{(slicerValue[v.name]?.length ?? 0) > 0 ? ` (${slicerValue[v.name].length} selected)` : ''}</span>
                <div class="slicer-options" role="group" aria-label={v.title ?? v.fields[0]?.displayName ?? 'Filter'}>
                  {#each slicerChoices(v) as opt (opt)}
                    <label class="slicer-option">
                      <input
                        type="checkbox"
                        checked={slicerChecked(v, opt)}
                        disabled={busySlicer === v.name}
                        onchange={(e) => void toggleSlicer(v, opt, (e.target as HTMLInputElement).checked)}
                      />
                      <span>{opt}</span>
                    </label>
                  {:else}
                    <span class="slicer-empty">No values</span>
                  {/each}
                </div>
                {#if (slicerValue[v.name]?.length ?? 0) > 0}
                  <div class="slicer-actions">
                    <button type="button" class="ghost" disabled={busySlicer === v.name} onclick={() => void clearSlicer(v)}>Clear</button>
                  </div>
                {/if}
              </div>
            {/if}
          {:else if isText(v)}
            <p class="text-visual" style="font-size:{isHeaderText(v) ? Math.max(13, textFont + 3) : textFont}px">{v.title ?? ''}</p>
          {:else}
            <AnimatedVisual
              reportId={report.id}
              pageId={page.id}
              reportName={report.name}
              pageName={page.name}
              visualName={v.name}
              visualType={v.visualType}
              title={isCardLike(v) ? v.title : null}
              width={stacked ? Math.max(280, Math.min(536, surfaceW - 68)) : Math.max(v.position.width, 120)}
              height={stacked ? stackedHeight(v) : Math.max(v.position.height - 28, 80)}
              {generation}
              fields={v.fields.map((f) => (f.formatString?.includes('%') || /%|percent/i.test(f.displayName ?? '') ? { ...f, formatString: f.formatString?.includes('%') ? f.formatString : '0.0%' } : f))}
              forceAnimated
              svgOnly={svgOnlyFor(v)}
              onpointclick={clickable(v) ? (index, mods) => void pointClick(v, index, mods) : undefined}
              selectedPoints={selected[v.name] ?? []}
            />
          {/if}
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  /* overflow-x auto, not hidden: zoomed past fit, the board is wider
     than the surface and its right side must be scrollable to. */
  .dashboard { padding: 18px 22px; background: linear-gradient(180deg, #eef3f9, #f7fafc); height: 100%; min-height: 0; overflow-y: auto; overflow-x: auto; box-sizing: border-box; }
  header { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 28px; color: #0f3556; letter-spacing: -0.02em; }
  .page-name { color: #5b7186; font-size: 13px; }
  .slicer-error { color: #b42318; font-size: 12px; font-weight: 600; }
  .clear-cross { border: 1px solid #f0b27a; background: #fff4e8; color: #9a4a00; border-radius: 999px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
  .board { position: relative; margin: 0 auto; }
  .board.stacked { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 560px; }
  @keyframes card-in { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
  .card {
    position: absolute; box-sizing: border-box; padding: 10px 12px;
    background: #fff; border-radius: 14px; box-shadow: 0 6px 24px rgba(15, 53, 86, 0.10);
    overflow: hidden; display: flex; flex-direction: column;
    animation: card-in .65s cubic-bezier(.22,1,.36,1) both;
  }
  .card.stacked-card { position: static; width: 100%; height: auto; }
  /* Slicer controls (dropdown / range / relative) must never clip inside
     the visual's page rectangle: the card grows past it instead, but the
     controls themselves are compact so growth stays within the gap to
     the next row instead of covering the KPI cards below. */
  .card.slicer-card { height: auto !important; min-height: 0; z-index: 2; padding: 8px 10px; }
  /* Page header textbox sits on the report's dark header shape in
     fidelity; render the band dark with white text, not white-on-white. */
  .card.header-card { background: #0f3556; box-shadow: none; }
  .card.header-card .text-visual { color: #fff; display: flex; align-items: center; height: 100%; }
  .card.slicer-card .card-body { flex: none; }
  .card.stacked-card .card-body { flex: none; }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  .card h2 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: #173a5e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-body { position: relative; flex: 1; min-height: 0; }
  .slicer { display: flex; flex-direction: column; gap: 4px; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #5b7186; }
  .slicer-options { display: flex; flex-direction: column; gap: 2px; max-height: 132px; overflow-y: auto; text-transform: none; letter-spacing: 0; }
  .slicer-option { display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; color: #173a5e; padding: 2px 4px; border-radius: 6px; cursor: pointer; }
  .slicer-option:hover { background: #eef3f9; }
  .slicer-option input { accent-color: #f97316; flex: none; }
  .slicer-option span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slicer-empty { font-size: 12px; font-weight: 500; text-transform: none; letter-spacing: 0; }
  .slicer select, .range-row input, .range-row select { padding: 4px 7px; border: 1px solid #cbd8e6; border-radius: 8px; background: #fff; font-size: 12px; color: #173a5e; min-width: 0; }
  .range-row { display: flex; align-items: center; gap: 6px; }
  .range-row input, .range-row select { flex: 1; width: 100%; }
  .relative-slicer { gap: 5px; }
  .relative-slicer .slicer-label { white-space: nowrap; font-size: 10px; letter-spacing: .03em; }
  .relative-slicer .range-row input[type='number'] { flex: 0 1 52px; }
  .slicer-actions { display: flex; gap: 6px; margin-left: auto; }
  .slicer-actions button { padding: 3px 11px; border: none; border-radius: 8px; background: #f97316; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; }
  .slicer-actions button.ghost { background: #eef3f9; color: #173a5e; }
  .slicer-actions button:disabled { opacity: .55; cursor: default; }
  .include-today { display: flex; align-items: center; gap: 6px; font-size: 12px; text-transform: none; letter-spacing: 0; }
  .text-visual { margin: 0; font-size: 13px; line-height: 1.35; font-weight: 600; color: #173a5e; white-space: pre-wrap; overflow: hidden; max-height: 100%; }
  /* bklit category labels: steepen + shrink so neighbouring labels
     (Camping / Hiking / …) stop touching on narrow cards. */
  .card-body :global(.react-island) { padding-bottom: 16px; box-sizing: border-box; }
  .card-body :global(.react-island svg text) { font-size: 10px; }
  .card-body :global(.react-island .text-chart-label) { font-size: 9px; display: inline-block; transform: translate(-2px, -10px) rotate(-38deg); transform-origin: 100% 50%; }
  /* Mobile viewer (390px): tighter padding, title and page name stack
     instead of running off the right edge, and every stacked card /
     slicer control is capped at the board width (no horizontal clip). */
  @media (max-width: 640px) {
    .dashboard { padding: 14px 12px; }
    header { flex-direction: column; align-items: flex-start; gap: 2px; margin-bottom: 10px; }
    h1 { font-size: 22px; max-width: 100%; overflow-wrap: anywhere; }
    .page-name { max-width: 100%; overflow-wrap: anywhere; }
    .board.stacked { max-width: 100%; min-width: 0; }
    .card.stacked-card { min-width: 0; max-width: 100%; }
    .card-body { min-width: 0; max-width: 100%; }
    .slicer { min-width: 0; }
    .slicer select { width: 100%; max-width: 100%; }
    .range-row { flex-wrap: wrap; min-width: 0; }
    .text-visual { overflow-wrap: anywhere; }
  }
</style>
