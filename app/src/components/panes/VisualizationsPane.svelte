<script lang="ts">
  import Icon from '../Icon.svelte'
  import FormatPane from './FormatPane.svelte'
  import { activeCoverage, coverageKey, uncoveredCards, valueForKey, type FormatCoverage } from '../../lib/formatPane'
  import * as backend from '../../lib/backend'
  import type { FormatCardDto, PageDto, VisualDto, VisualFormatDto } from '../../lib/bindings'
  import { buildWellRows, fallbackWellSpecs, nextVisualPlacement, remapFieldsForVisualType, rovingGridIndex, wellBindState, wellSpecsFor } from '../../lib/canvasEdit'
  import { fieldTooltip } from '../../lib/model'
  import { ops, type OpsOutcome, type VisualWellOut } from '../../lib/ops'
  import { NOT_AVAILABLE } from '../../lib/shell'
  import { GALLERY, galleryEntry, galleryUnavailableReason, visualKind } from '../../lib/visuals'
  import { chartIconSvg } from '../../lib/chartIcons'
  import { ANIMATED_CHARTS, ANIMATED_EFFECTS, ANIMATED_THEMES, ANIMATED_UTILITIES, FIDELITY, GAUGE_VARIANTS, animatedFor, cleanUtilities, defaultDesignFor, designsFor, getStyle, notifyStyleChange, onStyleChange, resetStyleChart, setStyle, styleChangeAffects, styleForChartChange } from '../../lib/animated'

  const wellCache = new Map<string, VisualWellOut[]>()

  export interface SelectedModelField {
    label: string
    ref: string
    isMeasure: boolean
  }

  // Visualizations pane: "Build visual" edits visual types and field wells through `report.visual.*`;
  // "Format visual" shows its formatting objects (Visual / General); with no visual selected, page settings.
  let {
    visual,
    page,
    canEdit = false,
    docId = null,
    reportName = null,
    selectedField = null,
    onselectfield,
    onedited,
    onstatus,
    oncollapse,
    defaultFidelity = false,
  }: {
    visual: VisualDto | null
    page: PageDto | null
    canEdit?: boolean
    docId?: string | null
    reportName?: string | null
    selectedField?: SelectedModelField | null
    /** A field chip was clicked: select the model object (by `Table[Field]`). */
    onselectfield?: (table: string | null, field: string | null) => void
    onedited?: (opts?: { selectVisual?: string }) => Promise<void> | void
    onstatus?: (message: string, isError?: boolean) => void
    /** Clicking the already-active tab collapses the pane (Desktop). */
    oncollapse?: () => void
    defaultFidelity?: boolean
  } = $props()

  let tab = $state<'build' | 'format'>('build')
  let formatTab = $state<'visual' | 'general'>('visual')
  // Keyed by the visual id it was loaded for: the read-only cards and
  // layout of the previous visual (a matrix's labels) must not show
  // for the newly selected one (a slicer) while its format loads.
  let loadedFormat = $state.raw<{ key: string; value: VisualFormatDto } | null>(null)
  let loadedFormatError = $state.raw<{ key: string; value: string } | null>(null)
  const format = $derived(valueForKey(loadedFormat, visual ? String(visual.id) : null))
  const formatError = $derived(valueForKey(loadedFormatError, visual ? String(visual.id) : null))
  let search = $state('')
  let openCards = $state<Record<string, boolean>>({})
  let seq = 0

  let wellSpecs = $state.raw<VisualWellOut[]>([])
  let wellSpecsType = $state<string | null>(null)
  let wellsLoading = $state(false)
  let editError = $state<string | null>(null)
  let busy = $state(false)
  let insertMode = $state(false)
  // Type of a visual being added / switched to: its wells render in
  // the same frame as the tile click, before the backend round-trip
  // selects the new visual.
  let pendingType = $state<string | null>(null)
  let wellSeq = 0
  let galleryEl = $state<HTMLDivElement | null>(null)
  let wellsEl = $state<HTMLDivElement | null>(null)
  let lastVisualId: number | null = null
  let galleryFocus = $state(0)

  // Chart-tile tooltip: chart name only, shown instantly on hover or
  // keyboard focus. Native title= was unreliable here: animated /
  // effect / utility tiles are inert until a visual is selected, and
  // a disabled button swallows hover, so its title never appeared
  // exactly when the user hovers to learn the chart names. Tiles now
  // carry data-tip={label} (name only) + aria-disabled instead of
  // disabled (clicks stay guarded in applyAnimated/clickGalleryType),
  // and this fixed tooltip is portalled to <body> like the chart
  // point-tip, so pane overflow cannot clip it. No title= on tiles:
  // native + custom would be two tooltips again.
  let tileTip = $state<{ text: string; x: number; y: number; side: 'left' | 'right' } | null>(null)
  function showTileTip(el: HTMLElement) {
    const text = el.dataset.tip
    if (!text) return
    const r = el.getBoundingClientRect()
    // Outside the pane, never over the grid: a tooltip under or
    // beside the tile covered neighbouring tiles and their geo
    // captions. Anchor at the pane edge (the pane sits at the right,
    // so open to the left unless there is no room there).
    const pane = el.closest('.viz')?.getBoundingClientRect()
    const side = (pane?.left ?? r.left) > 190 ? 'left' : 'right'
    tileTip = {
      text,
      x: side === 'left' ? (pane?.left ?? r.left) - 8 : (pane?.right ?? r.right) + 8,
      y: Math.min(Math.max(r.top + r.height / 2, 18), window.innerHeight - 18),
      side,
    }
  }
  function tileTipOver(e: PointerEvent | FocusEvent) {
    const el = (e.target as Element | null)?.closest?.('[data-tip]') as HTMLElement | null
    if (el) showTileTip(el)
  }
  function tileTipOut(e: PointerEvent | FocusEvent) {
    const el = (e.target as Element | null)?.closest?.('[data-tip]') as HTMLElement | null
    if (el && !(e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) tileTip = null
  }
  function portal(node: HTMLElement) {
    document.body.appendChild(node)
    return { destroy: () => node.remove() }
  }
  $effect(() => {
    const hide = () => (tileTip = null)
    window.addEventListener('scroll', hide, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', hide, { capture: true })
  })

  let styleVersion = $state(0)
  $effect(() => onStyleChange((key) => { if (!visual || !page || !reportName || styleChangeAffects(key, reportName, page.name, visual.name)) styleVersion++ }))
  const visualStyle = $derived.by(() => {
    void styleVersion
    return visual && page && reportName ? getStyle(reportName, page.name, visual.name, defaultFidelity) : null
  })

  function applyAnimated(patch: Partial<{ chart: string | null; effect: string | null; gaugeVariant: string | null; design: string | null; theme: string | null; utilities: string[] }>) {
    if (!canEdit || !visual || !page || !reportName) return
    const current = getStyle(reportName, page.name, visual.name, defaultFidelity)
    // A chart-type switch keeps picks that still apply to the new
    // type (Glow design/effect survive; Rose resets). An explicit
    // design/effect in the same patch still wins.
    const effective = current.chart ?? animatedFor(visual.visualType)
    const base = patch.chart ? styleForChartChange({ ...current, chart: effective }, patch.chart) : current
    setStyle(reportName, page.name, visual.name, { ...base, ...patch, mode: 'animated' })
    onstatus?.('Animated style applied to the selected visual', false)
  }

  // Bklit Utility layers live in Format visual (paintbrush tab), not a
  // new menu: multi-toggle chips, stacked on the selected visual.
  // Utility chips read pressed only while Animated owns the
  // visual: in Fidelity the retained Background pick showed on
  // (aria-pressed) over a fidelity visual that draws no utility.
  // Effect chips already gated on the mode; utilities did not.
  const activeUtilities = $derived(
    visualStyle?.mode === 'animated' ? cleanUtilities(visualStyle?.utilities) : [],
  )
  function toggleUtility(id: string) {
    const next = activeUtilities.includes(id)
      ? activeUtilities.filter((u) => u !== id)
      : [...activeUtilities, id]
    applyAnimated({ utilities: cleanUtilities(next) })
  }

  const entry = $derived(visual ? galleryEntry(visual.visualType) : null)
  const kind = $derived(visual ? visualKind(visual.visualType) : null)
  // Wells only from the selected visual's own type: specs cached for
  // the previous visual must not label the new visual's fields.
  const wellRows = $derived(
    pendingType
      ? buildWellRows(remapFieldsForVisualType(visual?.fields ?? [], pendingType), fallbackWellSpecs(pendingType))
      : visual
        ? buildWellRows(visual.fields, wellSpecsFor(visual.visualType, wellSpecsType, wellSpecs))
        : [],
  )

  // A newly added visual has no fields yet: show Build with its field
  // wells in view instead of leaving them below the animated gallery.
  $effect(() => {
    const id = visual?.id ?? null
    const changed = id !== null && id !== lastVisualId
    lastVisualId = id
    if (!changed) return
    insertMode = false
    tab = 'build'
    if (visual && visual.fields.length === 0) requestAnimationFrame(() => wellsEl?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  })

  $effect(() => {
    const idx = entry ? GALLERY.indexOf(entry) : -1
    if (idx >= 0) galleryFocus = idx
  })

  function galleryKey(event: KeyboardEvent, index: number) {
    const next = rovingGridIndex(event.key, index, GALLERY.length, 6)
    if (next == null) return
    event.preventDefault()
    galleryFocus = next
    galleryEl?.querySelector<HTMLElement>(`[data-tile="${next}"]`)?.focus()
  }

  $effect(() => {
    const vType = visual?.visualType ?? null
    const mine = ++wellSeq
    editError = null
    if (!visual) insertMode = false
    if (!vType || !backend.hasBackend) {
      wellSpecs = []
      wellSpecsType = null
      wellsLoading = false
      return
    }
    const cached = wellCache.get(vType)
    if (cached) {
      wellSpecs = cached
      wellSpecsType = vType
      wellsLoading = false
      return
    }
    // Same-render wells from the mirrored catalog; the backend
    // answer below replaces them (identical for known types).
    wellSpecs = fallbackWellSpecs(vType)
    wellSpecsType = vType
    wellsLoading = true
    void ops.reportVisualWells({ visualType: vType }).then((r) => {
      if (mine !== wellSeq) return
      wellsLoading = false
      if (r.ok) {
        wellCache.set(vType, r.value.wells)
        wellSpecs = r.value.wells
        wellSpecsType = vType
      } else if (wellSpecsType !== vType) {
        wellSpecs = fallbackWellSpecs(vType)
        wellSpecsType = vType
      }
    })
  })

  async function runOp<T>(fn: () => Promise<OpsOutcome<T>>, label: string, selectFrom?: (v: T) => string | undefined): Promise<boolean> {
    if (!canEdit || !docId || busy) return false
    busy = true
    editError = null
    try {
      const r = await fn()
      if (!r.ok) {
        editError = r.error
        onstatus?.(r.error, true)
        return false
      }
      await onedited?.(selectFrom ? { selectVisual: selectFrom(r.value) } : undefined)
      // Status last: it must describe the settled state (new visual
      // selected, wells shown), not the pre-refresh one.
      onstatus?.(label, false)
      return true
    } finally {
      busy = false
    }
  }

  function clickGalleryType(visualType: string, label: string) {
    const unavailableReason = galleryUnavailableReason(visualType)
    if (unavailableReason) {
      onstatus?.(unavailableReason, true)
      return
    }
    if (!canEdit || !docId || !page || busy) return
    pendingType = visualType
    const done = () => { if (pendingType === visualType) pendingType = null }
    if (visual && !insertMode && !visual.isGroup) {
      // Silent reset, notified once the conversion settles: notifying
      // up front redrew/refetched the old type before the edit even
      // queued (conversion lag, two entrances). On failure the
      // previous style returns, with its notify.
      const prevStyle = reportName ? getStyle(reportName, page.name, visual.name, defaultFidelity) : null
      if (reportName) resetStyleChart(reportName, page.name, visual.name, defaultFidelity, { notify: false })
      void runOp(
        () => ops.reportVisualChangeType({ docId, report: reportName ?? undefined, page: page.name, visual: visual.name, visualType }),
        `Changed visual to ${label}`,
      ).then((ok) => {
        if (reportName && visual && page) {
          if (ok) notifyStyleChange(reportName, page.name, visual.name)
          else if (prevStyle) setStyle(reportName, page.name, visual.name, prevStyle)
        }
        done()
      })
    } else {
      const rect = nextVisualPlacement({ width: page.width, height: page.height, count: page.visuals.length, existing: page.visuals.map((v) => v.position) })
      insertMode = false
      void runOp(
        () => ops.reportVisualAdd({ docId, report: reportName ?? undefined, page: page.name, visualType, ...rect }),
        `Added ${label}`,
        (out) => out.visual,
      ).then(done)
    }
  }

  function deleteSelected() {
    if (!visual || !page || !docId) return
    void runOp(
      () => ops.reportVisualDelete({ docId, report: reportName ?? undefined, page: page.name, visual: visual.name }),
      'Deleted visual',
    )
  }

  function bindSelected(role: string, displayName: string) {
    if (!visual || !page || !docId || !selectedField) return
    void runOp(
      () =>
        ops.reportVisualAddField({
          docId,
          report: reportName ?? undefined,
          page: page.name,
          visual: visual.name,
          role,
          field: selectedField.ref,
        }),
      `Added ${selectedField.label} to ${displayName}`,
    ).then(() => requestAnimationFrame(() => wellsEl?.scrollIntoView({ block: 'start', behavior: 'smooth' })))
  }

  function removeBound(role: string, index: number, label: string) {
    if (!visual || !page || !docId) return
    void runOp(
      () => ops.reportVisualRemoveField({ docId, report: reportName ?? undefined, page: page.name, visual: visual.name, role, index }),
      `Removed ${label}`,
    )
  }

  function moveBoundTo(role: string, index: number, toRole: string, toLabel: string, label: string) {
    if (!visual || !page || !docId) return
    void runOp(
      () =>
        ops.reportVisualMoveField({
          docId,
          report: reportName ?? undefined,
          page: page.name,
          visual: visual.name,
          role,
          index,
          toRole,
        }),
      `Moved ${label} to ${toLabel}`,
    )
  }

  function moveBound(role: string, index: number, delta: -1 | 1, label: string) {
    if (!visual || !page || !docId) return
    void runOp(
      () =>
        ops.reportVisualMoveField({
          docId,
          report: reportName ?? undefined,
          page: page.name,
          visual: visual.name,
          role,
          index,
          toIndex: index + delta,
        }),
      `Moved ${label}`,
    )
  }

  // What the editable catalog covers, for the visual it was loaded for (`null`: no catalog).
  let loadedCoverage = $state.raw<FormatCoverage | null>(null)
  const formatMounted = $derived(!!docId && !!page && !!visual && !visual.isGroup)
  const catalogCoverage = $derived(
    activeCoverage(loadedCoverage, page && visual ? coverageKey(page.name, visual.name) : null, formatMounted),
  )

  $effect(() => {
    const id = visual?.id ?? null
    // The visual object itself: an edit/undo replaces it, and the
    // read-only cards must follow instead of showing pre-edit values
    // until the visual is reselected.
    void visual
    const wanted = tab === 'format'
    if (id == null || !wanted) return
    const mine = ++seq
    void backend.visualFormat(id).then((r) => {
      if (mine !== seq) return
      if (r.ok) {
        loadedFormat = { key: String(id), value: r.value }
        loadedFormatError = null
      } else {
        loadedFormat = null
        loadedFormatError = { key: String(id), value: r.error }
      }
    })
  })

  const q = $derived(search.trim().toLowerCase())
  function cards(list: FormatCardDto[]): FormatCardDto[] {
    if (!q) return list
    return list
      .map((c) => ({
        ...c,
        entries: c.entries
          .map((e) => ({ ...e, properties: e.properties.filter((p) => c.label.toLowerCase().includes(q) || p.label.toLowerCase().includes(q)) }))
          .filter((e) => e.properties.length > 0),
      }))
      .filter((c) => c.entries.length > 0)
  }
  const shownCards = $derived(
    format ? uncoveredCards(cards(formatTab === 'visual' ? format.visual : format.general), catalogCoverage) : [],
  )
  const shownEffects = $derived(
    !q || 'effect'.includes(q) ? ANIMATED_EFFECTS : ANIMATED_EFFECTS.filter((e) => e.label.toLowerCase().includes(q)),
  )
  const shownUtilities = $derived(
    !q || 'utility'.includes(q) ? ANIMATED_UTILITIES : ANIMATED_UTILITIES.filter((u) => u.label.toLowerCase().includes(q)),
  )
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- delegation only shows/hides the tile tooltip -->
<div class="viz" onpointerover={tileTipOver} onpointerout={tileTipOut} onfocusin={tileTipOver} onfocusout={tileTipOut} onclick={() => (tileTip = null)}>
  <div class="tabs" role="tablist" aria-label="Visualizations">
    <span class="tabs-label">{tab === 'build' ? 'Build visual' : 'Format visual'}</span>
    <span class="icons">
      <button role="tab" aria-selected={tab === 'build'} class:active={tab === 'build'} onclick={() => (tab === 'build' ? oncollapse?.() : (tab = 'build'))} title="Build visual" aria-label="Build visual">
        <Icon name="build" size={24} />
      </button>
      <button role="tab" aria-selected={tab === 'format'} class:active={tab === 'format'} onclick={() => (tab === 'format' ? oncollapse?.() : (tab = 'format'))} title="Format visual" aria-label="Format visual">
        <Icon name="format" size={24} />
      </button>
      <button role="tab" aria-selected="false" disabled title={`Analytics — ${NOT_AVAILABLE}`} aria-label="Analytics">
        <Icon name="analytics" size={24} />
      </button>
    </span>
  </div>

  {#if tab === 'build'}
    {#if canEdit && page}
      <div class="build-mode">
        {#if visual && !visual.isGroup}
          <button
            class="mode-btn"
            class:active={insertMode}
            onclick={() => (insertMode = !insertMode)}
            title={insertMode ? 'Click a tile to add a new visual (click again to edit selected)' : 'Insert another visual instead of changing the selected visual type'}
          >
            <Icon name="add" size={13} />
            <span>{insertMode ? 'Adding new visual' : 'New visual'}</span>
          </button>
          <button class="mode-btn danger" disabled={busy} onclick={deleteSelected} title="Delete selected visual (Del)" aria-label="Delete selected visual">
            <Icon name="close" size={13} />
            <span>Delete</span>
          </button>
        {:else}
          <span class="mode-hint">Click a visual below to add it to {page.displayName}</span>
        {/if}
      </div>
    {/if}
    <div class="gallery" role={canEdit && page ? 'toolbar' : 'list'} aria-label="Visual types" bind:this={galleryEl}>
      {#each GALLERY as g, i (g.label)}
        {#if canEdit && page}
          <button
            data-tile={i}
            tabindex={i === galleryFocus ? 0 : -1}
            class="tile"
            class:current={!insertMode && entry === g}
            aria-disabled={busy || galleryUnavailableReason(g.types[0]) !== null}
            aria-label={g.label}
            aria-pressed={!insertMode && entry === g}
            data-tip={g.label}
            onfocus={() => (galleryFocus = i)}
            onkeydown={(e) => galleryKey(e, i)}
            onclick={() => clickGalleryType(g.types[0], g.label)}
          >
            <Icon name={g.icon} size={20} />
          </button>
        {:else}
          <span role="listitem" class="tile" class:current={entry === g} data-tip={g.label} aria-label={g.label}>
            <Icon name={g.icon} size={20} />
          </span>
        {/if}
      {/each}
      <button type="button" class="tile" data-tip="Get more visuals" aria-label="Get more visuals (not available in PowerBIN)" onclick={() => onstatus?.('The AppSource custom-visual marketplace needs a Microsoft account; PowerBIN cannot install custom visuals. The built-in gallery plus Animated charts below are available.', true)}><Icon name="more" size={20} /></button>
    </div>
    {#if visual && !entry && kind}
      <p class="other"><Icon name={kind.icon} size={16} /> <span>{kind.label}{kind.label !== visual.visualType ? ` (${visual.visualType})` : ' (custom or element)'}</span></p>
    {/if}

    <div class="wells" bind:this={wellsEl}>
      {#if editError}
        <p class="error" role="alert">{editError}</p>
      {/if}
      {#if !visual && !pendingType}
        <p class="hint">Select a visual on the canvas{canEdit ? ' or pick a visual type above' : ' to see its fields'}.</p>
      {:else if visual?.isGroup && !pendingType}
        <p class="hint">Visual groups do not hold data fields.</p>
      {:else if wellsLoading && wellRows.length === 0}
        <p class="hint">Loading field wells…</p>
      {:else if wellRows.length === 0}
        <p class="hint">This visual has no data fields.</p>
      {:else}
        {#each wellRows as w (w.role)}
          <div class="well-head">
            <h4>{w.displayName}</h4>
            {#if canEdit}
              {@const bindState = wellBindState(w, selectedField)}
              <button
                class="bind-btn"
                disabled={busy || (bindState !== 'bind' && bindState !== 'replace')}
                title={bindState === 'no-selection'
                  ? 'Select a column or measure in the Data pane first'
                  : bindState === 'measure-blocked'
                    ? `${w.displayName} only accepts columns`
                    : bindState === 'duplicate'
                      ? `${selectedField?.label} is already in ${w.displayName}`
                      : bindState === 'full'
                        ? `${w.displayName} takes at most ${w.maxFields} fields`
                        : bindState === 'replace'
                          ? `Replace the ${w.displayName} field with ${selectedField?.label}`
                          : `Bind ${selectedField?.label} to ${w.displayName}`}
                onclick={() => bindSelected(w.role, w.displayName)}
              >
                {bindState === 'replace' ? 'Replace with' : '+'} {selectedField ? selectedField.label : 'Bind field'}
              </button>
            {/if}
          </div>
          <div class="well" class:empty={w.items.length === 0}>
            {#if w.items.length === 0}
              <span class="well-empty">{w.acceptsMeasures ? 'Columns or measures' : 'Columns only'}</span>
            {:else}
              {#each w.items as item (item.roleIndex)}
                <div class="chip-row">
                  <button class="chip" class:measure={item.dto.kind === 'measure'} title={fieldTooltip(item.dto)} onclick={() => onselectfield?.(item.dto.table, item.dto.field)}>
                    <span class="chip-name" class:renamed={item.dto.renamed}>{item.dto.displayName}</span>
                    {#if item.dto.aggregation}<span class="agg">{item.dto.aggregation}</span>{/if}
                  </button>
                  {#if canEdit}
                    {#if w.items.length > 1}
                      <button
                        class="chip-act"
                        disabled={busy || item.roleIndex === 0}
                        aria-label={`Move ${item.dto.displayName} up`}
                        title="Move up"
                        onclick={() => moveBound(w.role, item.roleIndex, -1, item.dto.displayName)}
                      >↑</button>
                      <button
                        class="chip-act"
                        disabled={busy || item.roleIndex === w.items.length - 1}
                        aria-label={`Move ${item.dto.displayName} down`}
                        title="Move down"
                        onclick={() => moveBound(w.role, item.roleIndex, 1, item.dto.displayName)}
                      >↓</button>
                    {/if}
                    {#each wellRows.filter((o) => o.role !== w.role && (item.dto.kind !== 'measure' || o.acceptsMeasures)) as o (o.role)}
                      <button
                        class="chip-act move-to"
                        disabled={busy || o.items.length >= o.maxFields}
                        aria-label={`Move ${item.dto.displayName} to ${o.displayName}`}
                        title={o.items.length >= o.maxFields ? `${o.displayName} is full` : `Move to ${o.displayName}`}
                        onclick={() => moveBoundTo(w.role, item.roleIndex, o.role, o.displayName, item.dto.displayName)}
                      >→{o.displayName}</button>
                    {/each}
                    <button
                      class="chip-act remove"
                      disabled={busy}
                      aria-label={`Remove ${item.dto.displayName} from ${w.displayName}`}
                      title="Remove field"
                      onclick={() => removeBound(w.role, item.roleIndex, item.dto.displayName)}
                    >
                      <Icon name="close" size={11} />
                    </button>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        {/each}
      {/if}
      <h4 class="drill">Drill through</h4>
      <p class="hint">Right-click a data point and choose Drill through. Setting up drill-through fields for a page is not available in PowerBIN yet; pages that already have them work.</p>
    </div>
    <div class="animated">
      <h4>Animated charts (PowerBA)</h4>
      <p class="hint">
        {visual && page
          ? 'Charts animate automatically in bklit style. Pick another chart or effect, or use Back to Fidelity below.'
          : 'Charts animate automatically in bklit style. Select a visual to change its chart or effect.'}
      </p>
      <div class="animated-grid" role="list" aria-label="Animated charts">
        {#each ANIMATED_CHARTS as c (c.id)}
          <button
            class="animated-tile"
            class:geo-tile={['globe', 'globebklit', 'choropleth'].includes(c.id)}
            class:current={visualStyle?.mode === 'animated' && (visualStyle?.chart ?? (visual ? animatedFor(visual.visualType) : null)) === c.id}
            aria-disabled={!canEdit || !visual || !page || !reportName}
            data-tip={c.label}
            onclick={() => applyAnimated({ chart: c.id })}
            aria-label={c.label}
          >
            {@html chartIconSvg(c.id)}
            {#if c.id === 'globe'}<span class="geo-tile-label">PowerBA</span>
            {:else if c.id === 'globebklit'}<span class="geo-tile-label">Bklit</span>
            {:else if c.id === 'choropleth'}<span class="geo-tile-label">Choropleth</span>{/if}
          </button>
        {/each}
      </div>
      <h4>Effects</h4>
      <div class="animated-grid" role="list" aria-label="Animated effects">
        {#each ANIMATED_EFFECTS as e (e.id)}
          <button
            class="animated-tile"
            class:current={visualStyle?.mode === 'animated' && visualStyle?.effect === e.id}
            aria-disabled={!canEdit || !visual || !page || !reportName}
            data-tip={e.label}
            onclick={() => applyAnimated({ effect: visualStyle?.effect === e.id ? null : e.id })}
            aria-label={e.label}
          >
            {@html chartIconSvg(e.id)}
          </button>
        {/each}
      </div>
      {#if visual && page}
        {@const currentChart = visualStyle?.chart ?? animatedFor(visual.visualType)}
        {#if currentChart}
          <label class="gauge-variant">
            Design
            <select
              disabled={!canEdit || !visual || !page || !reportName}
              value={visualStyle?.design ?? (visual ? defaultDesignFor(currentChart, visual.visualType) : null) ?? designsFor(currentChart)[0]}
              onchange={(e) => applyAnimated({ design: (e.currentTarget as HTMLSelectElement).value })}
            >
              {#each designsFor(currentChart) as v (v)}<option value={v}>{v}</option>{/each}
            </select>
          </label>
          <label class="gauge-variant">
            Theme
            <select
              disabled={!canEdit || !visual || !page || !reportName}
              value={visualStyle?.theme ?? 'Default'}
              onchange={(e) => applyAnimated({ theme: (e.currentTarget as HTMLSelectElement).value })}
            >
              {#each Object.keys(ANIMATED_THEMES) as v (v)}<option value={v}>{v}</option>{/each}
            </select>
          </label>
        {/if}
      {/if}
      {#if visualStyle?.chart === 'gauge' || visual?.visualType === 'gauge'}
        <label class="gauge-variant">
          Gauge design
          <select
            disabled={!canEdit || !visual || !page || !reportName}
            value={visualStyle?.gaugeVariant ?? 'Needle'}
            onchange={(e) => applyAnimated({ chart: 'gauge', gaugeVariant: (e.currentTarget as HTMLSelectElement).value })}
          >
            {#each GAUGE_VARIANTS as v (v)}<option value={v}>{v}</option>{/each}
          </select>
        </label>
      {/if}
      {#if visual && page && reportName && visualStyle?.mode === 'animated'}
        <button class="animated-tile fidelity-btn" disabled={!canEdit} onclick={() => { if (canEdit && visual && page && reportName) { setStyle(reportName, page.name, visual.name, FIDELITY); onstatus?.('Fidelity style restored for the selected visual', false) } }}>
          Back to Fidelity
        </button>
      {/if}
    </div>

  {:else}
    <div class="format">
      <div class="search">
        <Icon name="search" size={14} />
        <input type="search" placeholder="Search" bind:value={search} aria-label="Search format settings" />
      </div>
      {#if !visual}
        {#if page}
          <h4 class="page-head">Format page</h4>
          <dl class="props">
            <dt>Page name</dt><dd>{page.displayName}</dd>
            <dt>Canvas size</dt><dd>{Math.round(page.width)} × {Math.round(page.height)}</dd>
            <dt>Page view</dt><dd>{page.displayOption}</dd>
            <dt>Hidden</dt><dd>{page.hidden ? 'Yes' : 'No'}</dd>
            <dt>Visuals</dt><dd>{page.visuals.length}</dd>
          </dl>
        {:else}
          <p class="hint">Select a visual on the canvas.</p>
        {/if}
      {:else}
        <div class="subtabs" role="tablist">
          <button role="tab" aria-selected={formatTab === 'visual'} class:active={formatTab === 'visual'} onclick={() => (formatTab = 'visual')}>Visual</button>
          <button role="tab" aria-selected={formatTab === 'general'} class:active={formatTab === 'general'} onclick={() => (formatTab = 'general')}>General</button>
        </div>
        {#if docId && page && !visual.isGroup}
          <FormatPane
            {docId}
            {reportName}
            pageName={page.name}
            visualName={visual.name}
            refreshKey={visual}
            tab={formatTab}
            {search}
            {canEdit}
            onsupported={(coverage) => (loadedCoverage = coverage)}
            onedited={() => onedited?.()}
            {onstatus}
          />
          {#if catalogCoverage && shownCards.length > 0}
            <h4 class="other-head">Other formatting (read-only)</h4>
          {/if}
        {/if}
        {#if formatError}
          <p class="error">{formatError}</p>
        {:else if !format}
          <p class="hint">Loading…</p>
        {:else}
          {#if formatTab === 'general' && (!q || 'properties'.includes(q) || format.layout.some((p) => p.label.toLowerCase().includes(q)))}
            <details class="card" open>
              <summary>Properties</summary>
              <dl class="props">
                {#each format.layout.filter((p) => !q || 'properties'.includes(q) || p.label.toLowerCase().includes(q)) as p (p.label)}
                  <dt>{p.label}</dt><dd>{p.value}</dd>
                {/each}
              </dl>
            </details>
          {/if}
          {#each shownCards as c (c.name)}
            <details class="card" open={q !== '' || openCards[c.name]} ontoggle={(e) => { if (q === '') openCards[c.name] = (e.currentTarget as HTMLDetailsElement).open }}>
              <summary title={c.name}>{c.label}</summary>
              {#each c.entries as e, i (i)}
                {#if e.selector}<div class="selector" title="Applies to">{e.selector}</div>{/if}
                <dl class="props">
                  {#each e.properties as p, j (j)}
                    <dt title={p.tooltip ?? ''}>{p.label}</dt>
                    <dd>
                      {#if /^#[0-9A-Fa-f]{6}$/.test(p.value.replace(/^'|'$/g, ''))}<span class="swatch" style:background={p.value.replace(/^'|'$/g, '')}></span>{/if}
                      {p.value}
                    </dd>
                  {/each}
                </dl>
              {/each}
            </details>
          {:else}
            {#if !catalogCoverage}
              <p class="hint">{q ? 'No matching settings.' : formatTab === 'visual' ? 'No visual formatting set: the theme defaults apply.' : 'No general formatting set.'}</p>
            {/if}
          {/each}
        {/if}
        <!-- Settings first; Effect/Utility below them and filtered
             by the same search (unfiltered grids above the settings
             buried them and read as search not filtering). -->
        {#if shownEffects.length > 0}
        <section class="utility" aria-label="Effect">
          <div class="utility-head">
            <h4>Effect</h4>
            <span class="utility-count">{visualStyle?.mode === 'animated' && visualStyle?.effect ? ANIMATED_EFFECTS.find((e) => e.id === visualStyle.effect)?.label : 'None'}</span>
            <button class="utility-all" disabled={!canEdit || !page || !reportName || !visualStyle?.effect} onclick={() => applyAnimated({ effect: null })}>None</button>
          </div>
          <p class="hint">One at a time. Stacks with Utility.</p>
          <div class="utility-grid" role="group" aria-label="Chart effects">
            {#each shownEffects as e (e.id)}
              <button
                type="button"
                class="utility-chip"
                class:on={visualStyle?.mode === 'animated' && visualStyle?.effect === e.id}
                aria-pressed={visualStyle?.mode === 'animated' && visualStyle?.effect === e.id}
                aria-disabled={!canEdit || !page || !reportName}
                data-tip={e.label} aria-label={e.label}
                onclick={() => applyAnimated({ effect: visualStyle?.effect === e.id ? null : e.id })}
              >
                {e.label}
              </button>
            {/each}
          </div>
        </section>
        {/if}
        {#if shownUtilities.length > 0}
        <section class="utility" aria-label="Utility">
          <div class="utility-head">
            <h4>Utility</h4>
            <span class="utility-count">{activeUtilities.length}/{ANIMATED_UTILITIES.length} on</span>
            <button class="utility-all" disabled={!canEdit || !page || !reportName} onclick={() => applyAnimated({ utilities: ANIMATED_UTILITIES.map((u) => u.id) })}>All</button>
            <button class="utility-all" disabled={!canEdit || !page || !reportName || activeUtilities.length === 0} onclick={() => applyAnimated({ utilities: [] })}>Clear</button>
          </div>
          <p class="hint">Pick any number. They stack in view and edit.</p>
          <div class="utility-grid" role="group" aria-label="Utility layers">
            {#each shownUtilities as u (u.id)}
              <button
                type="button"
                class="utility-chip"
                class:on={activeUtilities.includes(u.id)}
                aria-pressed={activeUtilities.includes(u.id)}
                aria-disabled={!canEdit || !page || !reportName}
                data-tip={u.label} aria-label={u.label}
                onclick={() => toggleUtility(u.id)}
              >
                {u.label}
              </button>
            {/each}
          </div>
        </section>
        {/if}
      {/if}
    </div>
  {/if}
  {#if tileTip}
    <div class="tile-tip" aria-hidden="true" use:portal style:left={`${tileTip.x}px`} style:top={`${tileTip.y}px`} style:transform={tileTip.side === 'left' ? 'translate(-100%, -50%)' : 'translate(0, -50%)'}>{tileTip.text}</div>
  {/if}
</div>

<style>
  .viz {
    padding: 0 0 16px;
  }

  .tabs {
    padding: 0 12px;
    border-bottom: 1px solid var(--color-border);
  }

  .tabs-label {
    display: block;
    font-size: 13px;
    font-weight: 600;
  }

  .icons {
    display: flex;
    gap: 8px;
    padding: 4px 0 0;
  }

  .icons button {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 36px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }

  .icons button:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .icons button.active {
    background: var(--color-selected);
  }

  .icons button.active::after {
    content: '';
    position: absolute;
    right: 8px;
    bottom: -1px;
    left: 8px;
    height: 3px;
    border-radius: 2px;
    background: var(--color-brand);
  }

  .icons button:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  .gallery {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-auto-rows: 32px;
    gap: 2px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--color-border);
  }

  .animated {
    padding: 8px 10px;
    border-bottom: 1px solid var(--color-border);
  }
  .animated h4 {
    margin: 6px 0 4px;
    font-size: 12px;
  }
  /* One uniform grid for every chart/effect tile: fixed row height,
     tiles stretch to their cell. Five columns (the gallery above
     keeps six): at six, a tile is ~33px and the geo captions
     truncated to "Chor..." / "Pow..."; at five a tile is ~42px and
     "Choropleth" fits whole. The old flex-wrap flow let the wide
     geo tiles (88x54) push every following tile out of line. */
  .animated-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-auto-rows: 44px;
    gap: 4px;
  }
  .animated-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    width: 100%;
    height: 100%;
    min-width: 0;
    padding: 2px 1px;
    overflow: hidden;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }
  /* Geo tiles carry a short visible caption (PowerBA / Bklit /
     Choropleth) inside the same uniform tile: the caption is
     contained and ellipsised, so it can never widen the tile or
     shift its neighbours. Full name stays in title/aria-label. */
  .geo-tile-label {
    max-width: 100%;
    overflow: hidden;
    font-size: 6.8px;
    letter-spacing: -0.01em;
    line-height: 1.1;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .animated-tile svg {
    flex: none;
  }
  .animated-tile:hover:not(:disabled):not([aria-disabled='true']) {
    border-color: #f97316;
    color: #f97316;
  }
  /* Selected chart: soft tint + orange border/icon, like the
     fidelity gallery's .tile.current. A solid orange fill turned
     the wide geo tiles (88x54) into a giant orange block that
     hid the icon and label (round-nine audit). */
  .animated-tile.current {
    background: #fff1e6;
    border-color: #f97316;
    box-shadow: inset 0 0 0 1px #f97316;
    color: #c2410c;
    font-weight: 700;
  }
  .animated-tile.fidelity-btn {
    width: auto;
    height: 30px;
    margin-top: 8px;
    padding: 0 12px;
    font-size: 12px;
    font-weight: 600;
    color: var(--color-text);
  }
  .animated-tile:disabled,
  .animated-tile[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }
  .tile[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }
  /* Chart name only; portalled to <body>, fixed to the viewport. */
  .tile-tip {
    position: fixed;
    z-index: 120;
    max-width: 200px;
    padding: 3px 8px;
    border-radius: 6px;
    background: rgb(15 23 42 / 0.94);
    color: #f8fafc;
    font-size: 11.5px;
    line-height: 1.35;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: 0 8px 24px rgb(15 23 42 / 0.3);
  }
  .gauge-variant {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 8px;
    font-size: 12px;
  }

  .build-mode {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 10px 0;
  }

  .mode-hint {
    color: var(--color-text-muted);
    font-size: 11px;
  }

  .mode-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border: 1px solid var(--color-border);
    border-radius: 3px;
    background: var(--color-chrome);
    color: var(--color-text);
    font-size: 11px;
    cursor: pointer;
    transition: border-color 150ms ease-out, background-color 150ms ease-out;
  }

  .mode-btn:hover:not(:disabled) {
    border-color: var(--color-brand);
  }

  .mode-btn.active {
    background: var(--color-brand-soft);
    border-color: var(--color-brand);
    color: var(--color-brand);
  }

  .mode-btn.danger:hover:not(:disabled) {
    border-color: var(--color-danger);
    color: var(--color-danger);
  }

  .mode-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .tile {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    min-width: 0;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
    transition: background-color 150ms ease-out, color 150ms ease-out;
  }

  span.tile {
    cursor: default;
  }

  button.tile:hover:not(:disabled) {
    background: var(--color-hover);
    color: var(--color-text);
  }

  .tile.current {
    background: var(--color-brand-soft);
    box-shadow: inset 0 0 0 1px var(--color-brand);
    color: var(--color-brand);
  }

  .well-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin: 10px 0 4px;
  }

  .well-head h4 {
    margin: 0;
  }

  .bind-btn {
    max-width: 120px;
    overflow: hidden;
    padding: 1px 6px;
    border: 1px solid var(--color-border-strong);
    border-radius: 3px;
    background: transparent;
    color: var(--color-text);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .bind-btn:hover:not(:disabled) {
    border-color: var(--color-brand);
    color: var(--color-brand);
  }

  .bind-btn:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  .well.empty {
    border-style: dashed;
  }

  .well-empty {
    padding: 3px 6px;
    color: var(--color-text-subtle);
    font-size: 11px;
  }

  .chip-row {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .chip-row .chip {
    flex: 1;
    min-width: 0;
  }

  .chip-act {
    display: grid;
    flex: none;
    place-items: center;
    width: 20px;
    height: 22px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 3px;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 11px;
    cursor: pointer;
  }

  .chip-act:hover:not(:disabled) {
    border-color: var(--color-border-strong);
    background: var(--color-hover);
    color: var(--color-text);
  }

  .chip-act.move-to {
    width: auto;
    padding: 0 4px;
    font-size: 10px;
    white-space: nowrap;
  }

  .chip-act.remove:hover:not(:disabled) {
    color: var(--color-danger);
  }

  .chip-act:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .other {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 6px 12px 0;
    color: var(--color-text-muted);
    font-size: 12px;
  }

  .wells {
    padding: 4px 12px;
  }

  h4 {
    margin: 10px 0 4px;
    font-size: 12px;
    font-weight: 600;
  }

  .well {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 4px;
    border: 1px solid var(--color-border);
    border-radius: 4px;
  }

  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border: 1px solid var(--color-border);
    border-radius: 3px;
    background: var(--color-chrome);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
  }

  .chip:hover {
    border-color: var(--color-brand);
  }

  .chip.measure {
    border-left: 3px solid var(--color-accent);
  }

  .chip-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .renamed {
    text-decoration: underline dotted var(--color-text-subtle);
  }

  .agg {
    color: var(--color-text-subtle);
    font-size: 11px;
  }

  .drill {
    margin-top: 16px;
  }

  .hint {
    margin: 10px 0;
    color: var(--color-text-subtle);
    font-size: 12px;
    font-style: italic;
  }

  .format {
    padding: 8px 12px;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    color: var(--color-text-muted);
  }

  .search:focus-within {
    outline: 2px solid var(--color-focus, var(--color-brand));
    outline-offset: 1px;
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
  }

  .subtabs {
    display: flex;
    gap: 4px;
    margin: 8px 0 4px;
  }

  .subtabs button {
    position: relative;
    padding: 4px 10px;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .subtabs button.active {
    font-weight: 600;
  }

  .subtabs button.active::after {
    content: '';
    position: absolute;
    right: 8px;
    bottom: 0;
    left: 8px;
    height: 2px;
    background: var(--color-brand);
  }

  .utility {
    padding: 4px 0 10px;
    border-bottom: 1px solid var(--color-border);
  }
  .utility-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .utility-head h4 {
    margin: 6px 0;
  }
  .utility-count {
    color: var(--color-text-subtle);
    font-size: 11px;
  }
  .utility-all {
    padding: 2px 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 999px;
    background: transparent;
    color: var(--color-text);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
  }
  .utility-all:hover:not(:disabled) {
    border-color: #f97316;
    color: #f97316;
  }
  .utility-all:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .utility .hint {
    margin: 0 0 8px;
  }
  .utility-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .utility-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 999px;
    background: var(--color-chrome);
    color: var(--color-text);
    font-size: 12px;
    cursor: pointer;
  }
  .utility-chip:hover:not(:disabled):not([aria-disabled='true']) {
    border-color: #f97316;
  }
  .utility-chip.on {
    background: #f97316;
    border-color: #f97316;
    color: #fff;
    font-weight: 700;
  }
  .utility-chip[aria-disabled='true'] {
    opacity: 0.45;
    cursor: default;
  }

  .card {
    border-bottom: 1px solid var(--color-border);
  }

  summary {
    padding: 8px 2px;
    font-weight: 600;
    cursor: pointer;
  }

  .selector {
    margin: 2px 0 2px 8px;
    color: var(--color-text-muted);
    font-size: 11px;
    font-style: italic;
    overflow-wrap: anywhere;
  }

  .props {
    display: grid;
    grid-template-columns: minmax(70px, max-content) 1fr;
    gap: 4px 10px;
    margin: 0;
    padding: 2px 4px 10px 8px;
    font-size: 12px;
  }

  dt {
    color: var(--color-text-muted);
  }

  dd {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .swatch {
    flex: none;
    width: 12px;
    height: 12px;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
  }

  .page-head {
    margin-top: 12px;
  }

  .other-head {
    margin: 14px 0 2px;
    color: var(--color-text-muted);
    font-size: 12px;
  }

  .error {
    color: var(--color-danger);
    font-size: 12px;
  }
</style>
