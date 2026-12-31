<script lang="ts">
  import Icon from '../Icon.svelte'
  import MeasuresPanel from './MeasuresPanel.svelte'
  import ReportCanvas from './ReportCanvas.svelte'
  import type { CanvasAction, FilterDto, FilterSpec, MeasureValue, PageDto, RenderedPage, ReportDto } from '../../lib/backend'
  import { fieldTooltip } from '../../lib/model'
  import { canvasEdgeState, reportZoomScale, revealScroll, type ZoomMode } from '../../lib/shell'
  import { visualKind } from '../../lib/visuals'

  // Report view centre: the gray canvas surround with the page (ReportCanvas: the rendered,
  // interactive page, scaled per View → Page view or the status bar zoom), the PowerBIN "Outline"
  // alternative, and the Measures panel docked at the bottom (PowerBIN extra: every measure under
  // the canvas's filters, slicers and cross-filter, or the report / page filters only).
  let {
    report,
    page,
    selectedVisualId,
    onselectvisual,
    onselect,
    zoomMode,
    zoomPercent,
    onzoom,
    onzoomrequest,
    canvasMode,
    filters,
    dataVersion,
    documentRevision = 0,
    dataLoaded,
    hasMeasures,
    onmeasures,
    canvasIncoming = null,
    canvasFilters = null,
    oncanvasrendered,
    oncanvasaction,
    oncanvaserror,
    canEdit = false,
    readOnly = false,
    onmovevisual,
    onresizevisual,
    ondeletevisual,
    onungroupvisual,
    gridlines = false,
    snapToGrid = false,
    locked = false,
    mobile = false,
    defaultFidelity = false,
  }: {
    report: ReportDto | null
    page: PageDto | null
    selectedVisualId: number | null
    onselectvisual: (id: number | null) => void
    /** Selects any object (Properties / formula bar). */
    onselect: (id: number) => void
    zoomMode: ZoomMode
    /** Used with `zoomMode = custom`. */
    zoomPercent: number
    /** Reports the effective zoom in percent (after fitting). */
    onzoom: (percent: number) => void
    /** Ctrl/⌘ + wheel asks for a custom zoom (percent). */
    onzoomrequest: (percent: number) => void
    canvasMode: 'wireframe' | 'outline'
    filters: FilterSpec | null
    dataVersion: number
    documentRevision?: number
    dataLoaded: boolean | null
    hasMeasures: boolean
    onmeasures: (values: MeasureValue[]) => void
    /** A canvas render made outside the canvas (Reset to default, Filters pane). */
    canvasIncoming?: RenderedPage | null
    /** The canvas's effective filters (report + page filters, slicers, cross-filter). */
    canvasFilters?: FilterSpec | null
    oncanvasrendered?: (page: RenderedPage) => void
    oncanvasaction?: (action: CanvasAction) => void
    oncanvaserror?: (message: string) => void
    canEdit?: boolean
    readOnly?: boolean
    onmovevisual?: (visualId: number, x: number, y: number) => void
    onresizevisual?: (visualId: number, x: number, y: number, width: number, height: number) => void
    ondeletevisual?: (visualId: number) => void
    onungroupvisual?: (visualName: string) => void
    gridlines?: boolean
    snapToGrid?: boolean
    locked?: boolean
    /** Mobile layout preview: fit the page into a 420 px phone width. */
    mobile?: boolean
    defaultFidelity?: boolean
  } = $props()

  let viewportWidth = $state(0)
  let viewportHeight = $state(0)
  let surround = $state<HTMLDivElement | null>(null)

  // Actual size stays 100% however small the canvas: the surround
  // scrolls to the page's right/bottom edges (reportZoomScale).
  const zoom = $derived(
    page
      ? reportZoomScale({
          mode: zoomMode, percent: zoomPercent,
          viewportWidth, viewportHeight,
          pageWidth: page.width, pageHeight: page.height, mobile,
        })
      : 1,
  )

  // Switching page starts at the top-left: the previous page's scroll
  // offset must not carry over, or the new page opens apparently
  // clipped at its top/left with no sign it can scroll back.
  let shownPageId = $state<number | null>(null)
  $effect(() => {
    const id = page?.id ?? null
    if (id !== shownPageId) {
      shownPageId = id
      if (surround) {
        surround.scrollTop = 0
        surround.scrollLeft = 0
      }
    }
  })

  $effect(() => {
    if (viewportWidth > 0) onzoom(zoom * 100)
  })

  // At Actual size (100%) the page overflows the canvas and the cut
  // right/bottom edge read as clipped, not scrollable (thin/overlay
  // scrollbars are near-invisible over the surround texture). Fade
  // every edge that still hides content; the fade clears as the
  // edge is reached.
  let edges = $state({ left: false, right: false, top: false, bottom: false })
  function measureEdges() {
    if (!surround) return
    const next = canvasEdgeState({
      scrollLeft: surround.scrollLeft,
      scrollTop: surround.scrollTop,
      clientWidth: surround.clientWidth,
      clientHeight: surround.clientHeight,
      scrollWidth: surround.scrollWidth,
      scrollHeight: surround.scrollHeight,
    })
    if (next.left !== edges.left || next.right !== edges.right
      || next.top !== edges.top || next.bottom !== edges.bottom) edges = next
  }
  $effect(() => {
    void zoom
    void viewportWidth
    void viewportHeight
    void page?.id
    void page?.width
    void page?.height
    const raf = requestAnimationFrame(measureEdges)
    return () => cancelAnimationFrame(raf)
  })

  // Selecting a visual clipped outside the 100% canvas (right/bottom
  // edge) scrolls the surround just enough to reveal its outline
  // and handles; a visual already visible never moves the canvas.
  $effect(() => {
    const id = selectedVisualId
    const z = zoom
    void viewportWidth
    void viewportHeight
    if (!surround || !page || id === null) return
    const v = page.visuals.find((x) => x.id === id)
    if (!v || surround.clientWidth <= 0) return
    const next = revealScroll({
      rect: v.position,
      zoom: z,
      pad: 24,
      scrollLeft: surround.scrollLeft,
      scrollTop: surround.scrollTop,
      clientWidth: surround.clientWidth,
      clientHeight: surround.clientHeight,
    })
    if (next) {
      surround.scrollLeft = next.scrollLeft
      surround.scrollTop = next.scrollTop
      measureEdges()
    }
  })

  /** Ctrl/⌘ + wheel zooms the canvas, as in Desktop (a non-passive listener, to stop scrolling). */
  $effect(() => {
    const el = surround
    if (!el) return
    const wheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !page) return
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1
      onzoomrequest(Math.max(10, Math.min(400, zoom * 100 * factor)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  const outline = $derived(page ? [...page.visuals].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x) : [])
  const label = (v: PageDto['visuals'][number]) => v.title ?? v.fields[0]?.displayName ?? visualKind(v.visualType).label
  const filterLabel = (f: FilterDto) => f.displayName ?? f.field ?? f.name
</script>

<div class="report-view">
  {#if !report}
    <div class="surround">
      <p class="empty">This file has no report pages. Use the Table, Model, DAX query or TMDL view.</p>
    </div>
  {:else if !page}
    <div class="surround"><p class="empty">The report has no pages.</p></div>
  {:else if canvasMode === 'wireframe'}
    <div class="surround-wrap">
    <div class="surround" class:fit={zoomMode === 'fitPage'} bind:clientWidth={viewportWidth} bind:clientHeight={viewportHeight} bind:this={surround} onscroll={measureEdges}>
      <div class="pad">
        <ReportCanvas
          {report}
          {page}
          {zoom}
          {filters}
          {dataVersion}
          {documentRevision}
          {selectedVisualId}
          {onselectvisual}
          incoming={canvasIncoming}
          onrendered={oncanvasrendered}
          onaction={oncanvasaction}
          onerror={oncanvaserror}
          {canEdit}
          {readOnly}
          {onmovevisual}
          {onresizevisual}
          {ondeletevisual}
          {onungroupvisual}
          {gridlines}
          {snapToGrid}
          {locked}
          {defaultFidelity}
        />
      </div>
    </div>
    {#if edges.right}<div class="edge-fade right" aria-hidden="true"></div>{/if}
    {#if edges.bottom}<div class="edge-fade bottom" aria-hidden="true"></div>{/if}
    {#if edges.left}<div class="edge-fade left" aria-hidden="true"></div>{/if}
    {#if edges.top}<div class="edge-fade top" aria-hidden="true"></div>{/if}
    </div>
  {:else}
    <div class="outline-scroll">
      <table class="outline">
        <thead>
          <tr><th>Visual</th><th>Position</th><th>Fields</th><th>Filters</th></tr>
        </thead>
        <tbody>
          {#each outline as v (v.id)}
            <tr class:selected={selectedVisualId === v.id} class:hidden-visual={v.hidden}>
              <td>
                <button class="link visual-name" onclick={() => onselectvisual(v.id)} title={label(v)}>
                  <Icon name={visualKind(v.visualType).icon} size={14} />
                  {label(v)}
                </button>
                {#if v.hidden}<Icon name="hidden" size={12} title="Hidden" />{/if}
                <span class="sub mono">{v.visualType}{v.parentGroup ? ' · grouped' : ''}</span>
              </td>
              <td class="mono nowrap">
                {Math.round(v.position.x)}, {Math.round(v.position.y)}
                <span class="sub muted">{Math.round(v.position.width)}×{Math.round(v.position.height)}</span>
              </td>
              <td class="fields-cell">
                {#each v.fields as f, i (i)}
                  <span class="field-row" title={fieldTooltip(f)}>
                    <span class="role">{f.role}</span>
                    <span class:renamed={f.renamed}>{f.displayName}</span>
                  </span>
                {/each}
              </td>
              <td class="filters-cell">
                {#each v.filters as f (f.id)}
                  <button class="link mono small" onclick={() => onselect(f.id)} title={f.summary}>{filterLabel(f)}</button>
                {/each}
              </td>
            </tr>
          {:else}
            <tr><td colspan="4" class="empty-hint">No visuals on this page.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  {#if hasMeasures}
    <MeasuresPanel {report} {page} version={dataVersion} loaded={dataLoaded} {onselect} onvalues={onmeasures} {canvasFilters} />
  {/if}
</div>

<style>
  .report-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--color-canvas);
  }

  .surround-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }

  .surround {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    /* Reserve the scrollbar track: an overlay scrollbar covered the
       page's right edge (KPI/donut/matrix) at 100% with the Filters
       pane open, reading as a clipped report. */
    scrollbar-gutter: stable;
    /* Classic, visible scrollbars on the canvas: the global thin
       scrollbar (app.css) disables the ::-webkit-scrollbar sizing
       below in Chromium and its pale thumb over the surround
       texture read as no scrollbar at all — the 100% page looked
       permanently clipped instead of scrollable. `auto` restores
       the 12px track/thumb; Firefox takes the colour pair. */
    scrollbar-width: auto;
    scrollbar-color: #5b7d9e #d7e2ee;
    background: var(--color-canvas);
    background-image: var(--home-texture);
    background-size: 28px 28px;
  }

  .surround::-webkit-scrollbar {
    width: 12px;
    height: 12px;
  }

  .surround::-webkit-scrollbar-track {
    background: #d7e2ee;
  }

  .surround::-webkit-scrollbar-thumb {
    background: #5b7d9e;
    border-radius: 6px;
  }

  /* Scroll edge fades: an edge that still hides page content at
     100% fades out instead of ending in a hard cut against the
     pane; each fade clears when its edge is reached. */
  .edge-fade {
    position: absolute;
    pointer-events: none;
    z-index: 5;
  }
  .edge-fade.right {
    top: 0; right: 0; bottom: 0; width: 20px;
    background: linear-gradient(90deg, transparent, rgb(23 63 95 / 0.28));
  }
  .edge-fade.left {
    top: 0; left: 0; bottom: 0; width: 20px;
    background: linear-gradient(270deg, transparent, rgb(23 63 95 / 0.28));
  }
  .edge-fade.bottom {
    left: 0; right: 0; bottom: 0; height: 18px;
    background: linear-gradient(180deg, transparent, rgb(23 63 95 / 0.28));
  }
  .edge-fade.top {
    left: 0; right: 0; top: 0; height: 18px;
    background: linear-gradient(0deg, transparent, rgb(23 63 95 / 0.28));
  }

  /* Fit-to-page normally fits exactly, but the 10% zoom floor (or a
     stale viewport measure while panes toggle) must scroll, never
     clip the page's right/bottom unreachable. */
  .surround.fit {
    overflow: auto;
  }

  .pad {
    display: flex;
    /* safe: when the page overflows at 100%, centring must never push
       its left/top edge out of the scrollable area. */
    justify-content: safe center;
    align-items: flex-start;
    width: max-content;
    min-width: 100%;
    min-height: 100%;
    /* Extra bottom room: the last visual row clears the page-tabs
       strip below the canvas instead of ending flush against it. */
    padding: 24px 24px 48px;
  }

  .surround.fit .pad {
    align-items: safe center;
  }

  .empty {
    margin: 48px auto;
    color: var(--color-text-muted);
    text-align: center;
  }

  .outline-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    background: var(--color-pane);
  }

  .outline {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }

  .outline th,
  .outline td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--color-border);
    text-align: left;
    vertical-align: top;
  }

  .outline th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-chrome);
    font-weight: 600;
  }

  .outline tr.selected {
    background: var(--color-selected);
  }

  .hidden-visual {
    opacity: 0.6;
  }

  .sub {
    display: block;
    color: var(--color-text-subtle);
    font-size: 11px;
  }

  .fields-cell {
    min-width: 200px;
  }

  .filters-cell {
    min-width: 110px;
  }

  .field-row {
    display: block;
  }

  .role {
    margin-right: 4px;
    color: var(--color-text-subtle);
    font-size: 11px;
  }

  .renamed {
    text-decoration: underline dotted var(--color-text-subtle);
  }

  .mono {
    font-family: var(--font-mono);
  }

  .small {
    display: block;
    font-size: 11px;
  }

  .nowrap {
    white-space: nowrap;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--color-brand);
    text-align: left;
    cursor: pointer;
  }

  .link:hover {
    text-decoration: underline;
  }

  .visual-name {
    max-width: 220px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }
</style>
