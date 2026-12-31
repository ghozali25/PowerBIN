<script lang="ts">
  import AnimatedVisual from '../AnimatedVisual.svelte'
  import { parseCsv } from '../../lib/animated'
  import { DEFAULT_RELATIVE_DURATION, clampThumb, draftThumbValue, effectiveIsDate, normalizeRangeText, parseDate, periodFor, rangeBoxText, rangeEnds, rangeText, relativePeriods, shouldAdoptHydratedDraft, shouldAdoptRelativeDraft, slicerKind, step as rangeStep, thumbPercent } from '../../lib/slicerRange'
  import type { RangeOut } from '../../lib/ops.gen'
  import { crossAfterUnchanged, crossFilterFromSelections, crossFilterIndices, crossLabelWantedAfterClick, crossWantedAfterClick, dashboardBoardScale, dashboardStacked, isDropdownMode, pointClickVerdict, mergeSlicerStates, slicerAllChecked, slicerCheckedValues, slicerDropdownSummary, slicerControlScale, slicerCardHeight, slicerFitScale, slicerOptionChecked, slicerOptionLabel, slicerOptionsFromRows, slicerSelectedCount, slicerStateKey, slicerStatesFromSelections, slicerWireValue, svgOnlyForVisual, toggleMultiValue, type CrossFilterState, type SlicerSelectionState } from '../../lib/dashboard'
  import { visualFieldsKey } from '../../lib/canvasEdit'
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
    docId = null,
    report,
    page,
    title,
    generation,
    oninteract,
    zoomMode = 'actual',
    zoomPercent = 100,
    onzoom,
    mobile = false,
    defaultFidelity = false,
  }: {
    /** Document identity: slicer state never crosses documents. */
    docId?: string | null
    report: ReportDto
    page: PageDto
    title: string
    generation: number
    oninteract?: () => void
    zoomMode?: ZoomMode
    zoomPercent?: number
    onzoom?: (percent: number) => void
    mobile?: boolean
    defaultFidelity?: boolean
  } = $props()

  const DECORATIVE = ['shape', 'basicShape', 'image', 'actionButton', 'pageNavigator', 'bookmarkNavigator', 'group']
  const isSlicer = (v: VisualDto) => v.visualType.toLowerCase().includes('slicer')
  const isText = (v: VisualDto) => v.visualType === 'textbox'
  const visuals = $derived(
    page.visuals
      .filter((v) => !v.hidden && !v.isGroup)
      // Decorative shapes/buttons with no text are not empty white cards.
      // A shape's default name ("Horizontal Shape") is not content
      // either: Regional Sales drew it as a labelled white card over
      // the header band, four times.
      .filter((v) => !(DECORATIVE.includes(v.visualType) && (!v.title?.trim() || /^(horizontal|vertical|rectangle|rounded rectangle|oval|circle|triangle|line|arrow|shape)\b/i.test(v.title.trim()))))
      .filter((v) => !(isText(v) && !v.title?.trim()))
      .slice()
      .sort((a, b) => a.position.z - b.position.z),
  )
  const pct = (v: number, total: number) => `${(v / Math.max(total, 1)) * 100}%`

  // Fit-to-page / zoom: measure the surface, scale the board to fit both
  // dimensions (never wider than the surface at fit), report the
  // effective percent so the status bar label is the real zoom.
  // Seeded from the viewport, not 0: the first frame on a phone must
  // already stack (bind:clientWidth corrects it to the real surface
  // on mount). Starting at 0 drew a desktop board at scale 1 and
  // mounted every card at desktop size, then restacked/refetched.
  let surfaceW = $state(typeof window !== 'undefined' ? window.innerWidth : 0)
  let surfaceH = $state(typeof window !== 'undefined' ? window.innerHeight : 0)
  let headerH = $state(0)
  const stacked = $derived(
    dashboardStacked(mobile, surfaceW, typeof window !== 'undefined' ? window.innerWidth : 0),
  )
  // Fit measures the real header (it wraps with a long title): the old
  // fixed 118px allowance left the board's bottom card clipped below
  // the fold at fit-to-page whenever the header wrapped.
  const scale = $derived(dashboardBoardScale({
    mode: zoomMode, percent: zoomPercent, surfaceW, surfaceH, headerH,
    pageW: page.width, pageH: page.height, stacked,
  }))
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

  const clickableEarly = (v: VisualDto) =>
    ['clusteredColumnChart', 'columnChart', 'clusteredBarChart', 'barChart', 'stackedBarChart', 'stackedColumnChart',
     'pieChart', 'donutChart', 'treemap', 'funnel', 'lineChart', 'areaChart', 'stackedAreaChart',
     'lineClusteredColumnComboChart', 'lineStackedColumnComboChart', 'waterfallChart', 'scatterChart', 'ribbonChart', 'pivotTable', 'tableEx', 'matrix', 'table',
    ].includes(v.visualType)
  const isCardLike = (v: VisualDto) => ['kpi', 'scorecard', 'cardVisual', 'card'].includes(v.visualType)
  const isHeaderText = (v: VisualDto) => isText(v) && v.position.y < 20 && v.position.width > 300
  // Pie/donut/funnel/bar run as bklit islands on the full data (catalog
  // counting centre, slice/bar hover, data labels); AnimatedVisual
  // measures the real card body, so the width/height props below are
  // only the pre-measure guess. Treemap/scatter/multi-measure line-area
  // stay SVG (see svgOnlyForVisual).
  const svgOnlyFor = (v: VisualDto) => svgOnlyForVisual(v.visualType, v.fields.length)
  const textFont = $derived(stacked ? 13 : Math.max(8, Math.min(14, 13 * scale)))
  // Slicer controls scale with the board like the charts do (fixed-px
  // chips overflowed a fit-shrunken card and stayed tiny at 200%).
  const slicerScale = $derived(slicerControlScale(scale, stacked))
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
  /** Category labels of clickable charts, for data-point buttons. */
  let pointOptions = $state<Record<string, string[]>>({})
  const pointFetched = new Set<string>()
  // Seeded from each slicer's saved selection (VisualDto) so a reload shows
  // the restored values immediately, never an unselected/All flash while
  // the page hydrates; the hydrate merge then confirms the live state.
  // Inverted ("select all" minus …) selections seed their excluded
  // values plus the inverted flag: checked is every option NOT listed,
  // so no option list is needed to draw them right.
  const seedSlicerStates = (): Record<string, SlicerSelectionState> => {
    const seed: Record<string, SlicerSelectionState> = {}
    for (const v of page.visuals) {
      if (v.slicerSelection?.length || v.slicerSelectionInverted) {
        seed[v.name] = { values: [...(v.slicerSelection ?? [])], inverted: !!v.slicerSelectionInverted }
      }
    }
    return seed
  }
  const seedSlicerValues = () =>
    Object.fromEntries(Object.entries(seedSlicerStates()).map(([n, st]) => [n, st.values]))
  let slicerValue = $state<Record<string, string[]>>(seedSlicerValues())
  /** Slicers in inverted ("Select all" minus …) mode: slicerValue holds
   *  the excluded values, every other option is checked. */
  let slicerInverted = $state<Record<string, boolean>>(
    Object.fromEntries(Object.entries(seedSlicerStates()).map(([n, st]) => [n, st.inverted])),
  )
  const slicerStateOf = (name: string): SlicerSelectionState => ({
    values: slicerValue[name] ?? [],
    inverted: !!slicerInverted[name],
  })
  let busySlicer = $state<string | null>(null)
  /** The dropdown slicer whose popover is open (one at a time). */
  let openDropdown = $state<string | null>(null)
  let slicerError = $state<string | null>(null)
  /** Slicers with an applied range/relative filter (Clear stays enabled). */
  let appliedSlicer = $state<Record<string, boolean>>({})
  /** Range slicer field is a date (date inputs, ISO bounds). */
  let rangeIsDate = $state<Record<string, boolean>>({})
  /** Hydrated range bounds/geometry per slicer: the slider's data ends.
   *  Discarding min/max here is why the viewer range slicer could only
   *  ever show text boxes, never the Power BI dual-thumb slider. */
  let rangeInfo = $state<Record<string, RangeOut>>({})
  /** Slicers the engine resolved as relative-date (mode-less fallback). */
  let relativeKnown = $state<Record<string, boolean>>({})
  const kindOf = (v: VisualDto) => slicerKind(v.slicerMode, !!rangeInfo[v.name], !!relativeKnown[v.name])
  /** Date slicer by engine type or by the field's date format (Excel serials). */
  const isDateSlicer = (v: VisualDto) =>
    effectiveIsDate(rangeInfo[v.name] ?? { isDate: rangeIsDate[v.name] ?? false }, v.fields[0]?.formatString)
  /** Unscaled control height each kind needs; short cards fit-scale to it. */
  const slicerNeeded = (v: VisualDto) => (kindOf(v) === 'range' ? 84 : kindOf(v) === 'relative' ? 96 : 62)
  const cardScale = (v: VisualDto) =>
    slicerFitScale(scale, stacked, v.position.height * scale, slicerNeeded(v))
  const slicerShort = (v: VisualDto) => !stacked && v.position.height * scale < slicerNeeded(v) * slicerScale
  let rangeDraft = $state<Record<string, { low: string; high: string }>>({})
  type RelativeDraft = { anchor: 'last' | 'next' | 'this'; duration: number; period: string; includeToday: boolean; time: boolean }
  let relativeDraft = $state<Record<string, RelativeDraft>>({})
  const relOf = (v: VisualDto): RelativeDraft =>
    relativeDraft[v.name] ?? { anchor: 'last', duration: DEFAULT_RELATIVE_DURATION, period: 'months', includeToday: true, time: false }
  let hydrateSeq = 0
  let dirtyDraft = $state<Record<string, boolean>>({})
  /** List slicers whose options arrived (else still loading, not "No values"). */
  let optionsLoaded = $state<Record<string, boolean>>({})
  let optionsError = $state<Record<string, string>>({})
  /** Slicers changed locally; a hydrate started before the change must not
   *  overwrite them when its (stale) response lands. */
  const locallyChanged = new Set<string>()
  let hydrating = $state(true)
  /** The header carries the board's single Loading indicator: it stays
   * up while the page hydrates or any list slicer's options are still
   * in flight, so slicer cards themselves show no duplicate text. */
  const slicerOptionsPending = $derived(
    visuals.some((v) => isSlicer(v) && kindOf(v) === 'list' && !optionsLoaded[v.name]),
  )
  // Progressive: cards draw as their data lands; the header reads
  // Loading only while slicer options are still missing. Selections
  // hydrating behind a full page render is Updating, not a board
  // still loading past 10s with every card already drawn.
  const boardLoading = $derived(slicerOptionsPending)
  /** Serializes engine mutations: two slicers / a cross-filter clicked in
   *  quick succession used to race and clear each other's busy state. */
  let mutationChain: Promise<unknown> = Promise.resolve()
  /** Engine mutations queued or in flight. While one runs, every
   * non-slicer card still shows the previous filter context; with
   * no board-level sign, stale KPI/donut values read as current
   * until the generation refetch lands visual by visual. */
  let mutating = $state(0)
  const boardUpdating = $derived(mutating > 0 || busySlicer !== null || hydrating)
  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    mutating += 1
    const next = mutationChain.then(run, run)
    mutationChain = next.catch(() => undefined)
    return next.finally(() => { mutating -= 1 })
  }

  $effect(() => {
    // Only generation/page/report/visuals trigger a hydrate. A stale response must
    // not revert the value the reader just picked (see
    // shouldAdoptHydratedDraft below).
    const gen = generation
    const mine = ++hydrateSeq
    const reportId = report.id
    const pageId = page.id
    for (const v of visuals.filter((x) => !isSlicer(x) && !isText(x) && clickableEarly(x))) {
      const key = `${reportId}|${pageId}|${v.name}|${gen}`
      if (pointFetched.has(key)) continue
      pointFetched.add(key)
      void backend.visualDataCsv(reportId, pageId, v.name, gen, `${visualFieldsKey(v.fields)}|`).then((r) => {
        if (mine !== hydrateSeq) return
        if (!r.ok) { pointFetched.delete(key); return }
        // Pie/donut/funnel hit indices follow the backend's
        // value-descending category order, not the CSV row order.
        const rows = parseCsv(r.value).slice(1)
        const ordered = ['pieChart', 'donutChart', 'funnel'].includes(v.visualType)
          ? rows.slice().sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0))
          : rows
        const options = slicerOptionsFromRows(ordered)
        pointOptions = { ...pointOptions, [v.name]: options }
        // A cross-filter that predates this mount (editor, other page)
        // highlights its datum again once the labels are known.
        if (engineCross?.visual === v.name && !(selected[v.name]?.length)) {
          const idx = crossFilterIndices(engineCross.values, options)
          if (idx.length) selected = { [v.name]: idx }
        }
      })
    }
    for (const v of visuals.filter(isSlicer)) {
      // Mode only here: reading kindOf's hydrated bounds inside this
      // effect would track them and re-run the hydrate on every land.
      if (slicerKind(v.slicerMode) !== 'list') continue
      void backend.visualDataCsv(reportId, pageId, v.name, gen, `${visualFieldsKey(v.fields)}|`).then((r) => {
        if (mine !== hydrateSeq) return
        optionsLoaded = { ...optionsLoaded, [v.name]: true }
        if (r.ok) {
          slicerOptions = { ...slicerOptions, [v.name]: slicerOptionsFromRows(parseCsv(r.value).slice(1)) }
          const { [v.name]: _gone, ...rest } = optionsError
          optionsError = rest
        } else optionsError = { ...optionsError, [v.name]: r.error }
      })
    }
    // Our own click/slicer mutation already returned the selections
    // and bumped the generation: re-rendering the whole page here
    // just to hydrate them queued a second full render behind every
    // cross-filter (view felt stuck, propagation waited on it).
    if (gen === ownGeneration) { hydrating = false; return }
    // Defer the full page render behind the visuals' own data
    // fetches: canvas.render re-queries every visual on the serial
    // ops queue, so launching it first held every KPI/donut on its
    // skeleton while the fidelity page rendered, then each visual
    // queried again. Selections hydrate a beat later; cards first.
    const hydrateTimer = setTimeout(() => {
    void backend.renderPage(reportId, pageId).then((r) => {
      if (mine !== hydrateSeq) return
      hydrating = false
      if (!r.ok) { slicerError = r.error; return }
      // Inverted selections hydrate as excluded values + flag, never as
      // checked values. Locally changed slicers keep their state until
      // a hydrate confirms it: a hydrate reading the pre-apply applied
      // selection overwrote a fresh multi-select with the old single
      // value (checkboxes unchecked though selected, lost on reload).
      const localStates: Record<string, SlicerSelectionState> = {}
      for (const name of new Set([...Object.keys(slicerValue), ...Object.keys(slicerInverted)])) {
        localStates[name] = slicerStateOf(name)
      }
      const merged = mergeSlicerStates(localStates, slicerStatesFromSelections(r.value.selections), locallyChanged)
      for (const name of merged.confirmed) locallyChanged.delete(name)
      slicerValue = Object.fromEntries(Object.entries(merged.state).map(([n, st]) => [n, st.values]))
      slicerInverted = Object.fromEntries(Object.entries(merged.state).map(([n, st]) => [n, st.inverted]))
      // Adopt the engine cross-filter (set in the editor, or before a
      // page switch): Clear shows and the datum highlights instead of
      // the page staying filtered with no way to clear it here.
      engineCross = crossFilterFromSelections(r.value.selections)
      if (engineCross) {
        const idx = crossFilterIndices(engineCross.values, pointOptions[engineCross.visual] ?? [])
        if (idx.length) selected = { [engineCross.visual]: idx }
      } else if (!Object.values(selected).some((idx) => idx.length)) {
        selected = {}
      }
      const nextApplied: Record<string, boolean> = {}
      const nextRangeInfo: Record<string, RangeOut> = { ...rangeInfo }
      const nextRelativeKnown: Record<string, boolean> = { ...relativeKnown }
      const nextIsDate: Record<string, boolean> = { ...rangeIsDate }
      const nextRange: Record<string, { low: string; high: string }> = { ...rangeDraft }
      const nextRel: Record<string, RelativeDraft> = { ...relativeDraft }
      for (const it of r.value.interactions) {
        if (it.range) {
          nextRangeInfo[it.visual] = it.range
          const visual = visuals.find((x) => x.name === it.visual)
          const isDate = effectiveIsDate(it.range, visual?.fields[0]?.formatString)
          nextIsDate[it.visual] = isDate
          const applied = it.hasSelection
          nextApplied[it.visual] = applied
          const hydrated = applied
            ? { low: rangeBoxText(isDate, it.range.low), high: rangeBoxText(isDate, it.range.high) }
            : { low: '', high: '' }
          if (busySlicer !== it.visual && shouldAdoptHydratedDraft(!!dirtyDraft[it.visual], rangeDraft[it.visual], hydrated, { isDate, min: it.range.min, max: it.range.max })) {
            nextRange[it.visual] = hydrated
            if (dirtyDraft[it.visual]) dirtyDraft = { ...dirtyDraft, [it.visual]: false }
          }
        }
        if (it.relative) {
          nextRelativeKnown[it.visual] = true
          nextApplied[it.visual] = it.relative.active
          const hydratedRel = {
            anchor: it.relative.anchor,
            duration: it.relative.duration ?? DEFAULT_RELATIVE_DURATION,
            period: periodFor(it.relative.anchor, it.relative.time, it.relative.period),
            includeToday: it.relative.includeToday,
            time: it.relative.time,
          }
          // Same dirty rule as the range draft: a dirty relative draft
          // is adopted only once the engine confirms it, and then the
          // flag clears. It never cleared before, so Clear left the
          // old setting on screen and no hydrate could replace it.
          if (busySlicer !== it.visual && shouldAdoptRelativeDraft(!!dirtyDraft[it.visual], relativeDraft[it.visual], hydratedRel)) {
            nextRel[it.visual] = hydratedRel
            if (dirtyDraft[it.visual]) dirtyDraft = { ...dirtyDraft, [it.visual]: false }
          }
        }
      }
      appliedSlicer = nextApplied
      rangeInfo = nextRangeInfo
      relativeKnown = nextRelativeKnown
      rangeIsDate = nextIsDate
      rangeDraft = nextRange
      relativeDraft = nextRel
    })
    }, 60)
    return () => clearTimeout(hydrateTimer)
  })

  async function runSlicer(
    v: VisualDto,
    run: (reportId: number, pageId: number) => Promise<{ ok: boolean; error?: string; value?: { interactions?: Array<{ visual: string; pending?: boolean }>; selections?: Array<{ kind: string; visual: string; values?: string[] }> } }>,
  ): Promise<boolean> {
    // Capture the page this mutation belongs to: the queued closure
    // used to read the page prop at execution time, so a page switch
    // while it waited sent the slicer change to the new page, and its
    // error/rollback landed there too.
    const key = pageKeyOf()
    const reportId = report.id
    const pageId = page.id
    const stale = () => pageKeyOf() !== key
    // In-flight visual-data fetches carry the old filter context; left
    // running, one slow visual query blocks the serial ops queue and
    // this mutation (and every chart refetch) waits behind it, so the
    // page looks unfiltered. Cancel them; generation refetches after.
    backend.cancelVisualDataFetches()
    locallyChanged.add(v.name)
    busySlicer = v.name
    slicerError = null
    try {
      const r = await enqueue(() => run(reportId, pageId))
      if (stale()) return true
      if (!r.ok) {
        slicerError = r.error ?? 'The filter could not be applied.'
        return false
      }
      // A report with an Apply button (query reduction) stages the
      // dashboard's selection as pending. The dashboard has no Apply
      // button of its own, so a staged multi-select was never applied,
      // never persisted, and the next hydrate reverted it to the old
      // applied value. Apply this slicer's pending selection at once;
      // the editor canvas keeps Power BI's Apply-button behaviour.
      if (r.value?.interactions?.some((i) => i.visual === v.name && i.pending)) {
        const applied = await enqueue(() => backend.applySlicers(reportId, pageId, v.name))
        if (stale()) return true
        if (!applied.ok) {
          slicerError = applied.error ?? 'The filter could not be applied.'
          return false
        }
        if (applied.value?.selections) engineCross = crossFilterFromSelections(applied.value.selections)
      }
      if (r.value?.selections) engineCross = crossFilterFromSelections(r.value.selections)
      // Keep the draft dirty until a hydrate confirms the same bounds:
      // clearing it here let the post-apply hydrate (old/empty selection)
      // overwrite the date the reader just picked.
      interact()
      return true
    } finally {
      if (busySlicer === v.name) busySlicer = null
    }
  }

  // List slicers are real multi-select: every checked value is sent to
  // the engine together (setSlicer replaces the selection), unchecking
  // the last value clears the slicer.
  const slicerChecked = (v: VisualDto, opt: string) => slicerOptionChecked(slicerStateOf(v.name), opt)
  const slicerChoices = (v: VisualDto) => {
    const opts = [...new Set(slicerOptions[v.name] ?? [])]
    // Explicit selections missing from the option list stay visible;
    // excluded values of an inverted slicer are not extra options.
    if (!slicerInverted[v.name]) {
      for (const val of slicerValue[v.name] ?? []) if (!opts.includes(val)) opts.push(val)
    }
    return opts
  }
  const slicerCount = (v: VisualDto) => slicerSelectedCount(slicerChoices(v), slicerStateOf(v.name))
  const dropdownLabel = (v: VisualDto) =>
    slicerOptionLabel(slicerDropdownSummary(slicerChoices(v), slicerStateOf(v.name)))
  async function toggleSlicer(v: VisualDto, opt: string, checked: boolean) {
    const beforeValues = slicerValue[v.name] ?? []
    const beforeInverted = !!slicerInverted[v.name]
    // Convert through the checked list: toggling an inverted slicer
    // sends the explicit checked set, never the excluded set flipped.
    const before = slicerCheckedValues(slicerChoices(v), slicerStateOf(v.name))
    const next = toggleMultiValue(before, opt, checked)
    slicerValue = { ...slicerValue, [v.name]: next }
    slicerInverted = { ...slicerInverted, [v.name]: false }
    const ok = await runSlicer(v, (rid, pid) =>
      !next.length
        ? backend.clearSelections(rid, pid, v.name)
        : backend.setSlicer(rid, pid, v.name, next.map(slicerWireValue)),
    )
    if (!ok) {
      slicerValue = { ...slicerValue, [v.name]: beforeValues }
      slicerInverted = { ...slicerInverted, [v.name]: beforeInverted }
    }
  }
  async function clearSlicer(v: VisualDto) {
    const before = slicerValue[v.name] ?? []
    const beforeInverted = !!slicerInverted[v.name]
    slicerValue = { ...slicerValue, [v.name]: [] }
    slicerInverted = { ...slicerInverted, [v.name]: false }
    const ok = await runSlicer(v, (rid, pid) => backend.clearSelections(rid, pid, v.name))
    if (!ok) {
      slicerValue = { ...slicerValue, [v.name]: before }
      slicerInverted = { ...slicerInverted, [v.name]: beforeInverted }
    }
  }

  /** Select all row (same row the editor popup shows when the slicer
   * enables it): checks every option as an explicit inverted
   * selection; clicking it again clears back to All/nothing-checked. */
  async function toggleSelectAll(v: VisualDto) {
    const beforeValues = slicerValue[v.name] ?? []
    const beforeInverted = !!slicerInverted[v.name]
    const all = slicerAllChecked(slicerChoices(v), slicerStateOf(v.name))
    slicerValue = { ...slicerValue, [v.name]: [] }
    slicerInverted = { ...slicerInverted, [v.name]: !all }
    const ok = await runSlicer(v, (rid, pid) =>
      all
        ? backend.clearSelections(rid, pid, v.name)
        : backend.setSlicer(rid, pid, v.name, [], true),
    )
    if (!ok) {
      slicerValue = { ...slicerValue, [v.name]: beforeValues }
      slicerInverted = { ...slicerInverted, [v.name]: beforeInverted }
    }
  }

  // Range slicers (Between/Before/After/Single): dual-thumb slider plus
  // min/max boxes, wired to canvas.setRange like the editor. Dragging a
  // thumb updates the boxes live; releasing it (change) applies through
  // the same path as the Apply button, so selection state, hydrate and
  // persistence see one filter shape.
  const endsOf = (v: VisualDto) => rangeEnds(v.slicerMode, rangeInfo[v.name]?.single ?? false)
  const thumbVal = (v: VisualDto, which: 'low' | 'high'): number | null => {
    const info = rangeInfo[v.name]
    if (!info) return null
    const fallback = which === 'low' ? (info.low ?? info.min) : (info.high ?? info.max)
    return draftThumbValue(info, rangeDraft[v.name]?.[which] ?? '', fallback)
  }
  function sliderInput(v: VisualDto, which: 'low' | 'high', e: Event) {
    const info = rangeInfo[v.name]
    if (!info || info.min == null || info.max == null) return
    const raw = Number((e.target as HTMLInputElement).value)
    if (!Number.isFinite(raw)) return
    const other = endsOf(v).showLow && endsOf(v).showHigh ? thumbVal(v, which === 'low' ? 'high' : 'low') : null
    const value = clampThumb(info, which, raw, other)
    dirtyDraft = { ...dirtyDraft, [v.name]: true }
    const draft = rangeDraft[v.name] ?? { low: '', high: '' }
    rangeDraft = { ...rangeDraft, [v.name]: { ...draft, [which]: rangeBoxText(isDateSlicer(v), value) } }
  }
  async function applyRange(v: VisualDto, override?: { low: string; high: string }) {
    const draft = override ?? rangeDraft[v.name] ?? { low: '', high: '' }
    const isDate = isDateSlicer(v)
    const ends = endsOf(v)
    const bound = (text: string) => (text.trim() === '' ? null : isDate ? parseDate(text) : Number(text))
    const low = ends.showLow ? bound(draft.low) : null
    const high = ends.showHigh ? bound(draft.high) : null
    if ((ends.showLow && draft.low.trim() !== '' && (low === null || (typeof low === 'number' && !Number.isFinite(low)))) ||
        (ends.showHigh && draft.high.trim() !== '' && (high === null || (typeof high === 'number' && !Number.isFinite(high))))) {
      slicerError = isDate ? 'Enter dates as YYYY-MM-DD.' : 'Enter numbers for the range.'
      return
    }
    if (low !== null && high !== null && low > high) {
      slicerError = 'The range start is after its end.'
      return
    }
    if (await runSlicer(v, (rid, pid) => backend.setRange(rid, pid, v.name, low, high)))
      appliedSlicer = { ...appliedSlicer, [v.name]: low !== null || high !== null }
  }
  async function clearRange(v: VisualDto) {
    if (await runSlicer(v, (rid, pid) => backend.setRange(rid, pid, v.name, null, null))) {
      rangeDraft = { ...rangeDraft, [v.name]: { low: '', high: '' } }
      dirtyDraft = { ...dirtyDraft, [v.name]: false }
      appliedSlicer = { ...appliedSlicer, [v.name]: false }
    }
  }

  // Relative-date slicers: anchor + duration + period (canvas.setRelativeDate).
  async function applyRelative(v: VisualDto) {
    const d = relOf(v)
    const period = periodFor(d.anchor, d.time, d.period as never)
    if (await runSlicer(v, (rid, pid) =>
      backend.setRelativeDate(rid, pid, v.name, {
        anchor: d.anchor,
        duration: Math.max(1, Math.round(d.duration) || 1),
        period,
        includeToday: d.includeToday,
      }),
    )) appliedSlicer = { ...appliedSlicer, [v.name]: true }
  }
  async function clearRelative(v: VisualDto) {
    if (await runSlicer(v, (rid, pid) => backend.setRelativeDate(rid, pid, v.name, null))) {
      // Back to the unset default and clean, so the next hydrate (the
      // saved props, inactive) can adopt instead of the cleared
      // setting sticking on screen.
      const { [v.name]: _gone, ...rest } = relativeDraft
      relativeDraft = rest
      dirtyDraft = { ...dirtyDraft, [v.name]: false }
      appliedSlicer = { ...appliedSlicer, [v.name]: false }
    }
  }

  // Cross-highlight: click a bar/slice, the engine cross-filters the page
  // (KPIs included) via the fidelity hit region of that data point.
  // Ctrl/shift-click toggles points in/out of a multi-select; a plain
  // click replaces the selection (re-clicking the only point clears it).
  let selected = $state<Record<string, number[]>>({})
  /** The engine's cross-filter on this page, from hydrate/click
   * results. It survives view/editor/page switches while the local
   * highlight resets, so Clear must key on it too: a leaked
   * cross-filter with no Clear button filtered the page invisibly,
   * and a legend cross-filter (no local index) never showed Clear. */
  let engineCross = $state<CrossFilterState | null>(null)
  const hasCross = $derived(engineCross !== null || Object.values(selected).some((idx) => idx.length > 0))
  /** Identity of the page an async interaction started on. A click
   * still in flight when the reader switches page must not land on
   * the new page: its error, highlight restore and clearSelections
   * (read from the then-current page prop) leaked onto Product
   * Detail after a Camping click on Executive Summary. */
  const pageKeyOf = () => slicerStateKey(docId, report.id, page.id)
  /** Generation bump our own interaction is about to cause: the
   * hydrate for it would re-render the whole page just to read
   * selections the mutation result already returned. */
  let ownGeneration = -1
  function interact() {
    ownGeneration = generation + 1
    oninteract?.()
  }
  // A different page/report starts without a cross-filter: the old page's
  // indices dimmed unrelated bars and left a stale "Clear cross-filter".
  let crossPageKey = ''
  $effect(() => {
    // Document id included: report/page ids repeat across documents,
    // and every map below is keyed by visual name alone. Reset ALL of
    // them: options/drafts/errors left behind showed the previous
    // document's Sales/Date labels in the next document.
    const key = slicerStateKey(docId, report.id, page.id)
    if (key !== crossPageKey) {
      crossPageKey = key
      selected = {}
      engineCross = null
      slicerValue = seedSlicerValues()
      slicerInverted = Object.fromEntries(
        Object.entries(seedSlicerStates()).map(([n, st]) => [n, st.inverted]),
      )
      slicerOptions = {}
      pointOptions = {}
      pointFetched.clear()
      rangeInfo = {}
      rangeIsDate = {}
      relativeKnown = {}
      rangeDraft = {}
      relativeDraft = {}
      dirtyDraft = {}
      appliedSlicer = {}
      locallyChanged.clear()
      optionsLoaded = {}
      optionsError = {}
      slicerError = null
      busySlicer = null
      openDropdown = null
      hydrating = true
    }
  })
  async function pointClick(v: VisualDto, index: number, mods = { ctrl: false, shift: false }, label?: string) {
    backend.cancelVisualDataFetches()
    const key = pageKeyOf()
    const reportId = report.id
    const pageId = page.id
    const stale = () => pageKeyOf() !== key
    const before = selected
    const beforeCross = engineCross
    const clickedLabel = label ?? pointOptions[v.name]?.[index]
    const additive = mods.ctrl || mods.shift
    // Judge the click against the engine's cross-filter, not only the
    // local highlight: after a view/editor/page switch the engine
    // selection survives with no local index, and re-clicking that
    // datum toggles it off instead of failing to apply.
    const wantCross = crossWantedAfterClick(beforeCross, v.name, clickedLabel, additive)
    // Seed the local highlight from the engine when it has values the
    // local indices never learned (set in the editor): Ctrl-adding a
    // second category otherwise un-lit the first.
    const mine = before[v.name]?.length
      ? before[v.name]
      : beforeCross?.visual === v.name
        ? crossFilterIndices(beforeCross.values, pointOptions[v.name] ?? [])
        : []
    if (additive) {
      const next = mine.includes(index) ? mine.filter((i) => i !== index) : [...mine, index]
      selected = { ...before, [v.name]: next }
    } else if (!wantCross) {
      selected = {}
    } else {
      selected = { [v.name]: [index] }
    }
    // One canonical hit id (series 0, category index). Trying the
    // transposed id selected category 0 and cleared a switch. No
    // renderPage prefetch: the hit id is deterministic, so the click
    // reaches the engine at once.
    const hitId = `${v.name}|dataPoint|0|${index}`
    const r = await enqueue(() => backend.canvasClick(reportId, pageId, hitId, mods))
    // Page switched while the click was in flight: its result belongs
    // to the old page. Landing it here showed the old page's error on
    // the new page and restored its highlight over unrelated bars.
    if (stale()) return
    if (!r.ok) {
      slicerError = r.error
      selected = before
      return
    }
    const sel = crossFilterFromSelections(r.value.page?.selections ?? [])
    const verdict = pointClickVerdict({
      pageReturned: r.value.page != null, wantCross, sel, visual: v.name, label: clickedLabel,
      expectLabel: crossLabelWantedAfterClick(beforeCross, v.name, clickedLabel, additive),
    })
    if (verdict === 'mismatch') {
      await enqueue(() => backend.clearSelections(reportId, pageId, v.name))
      if (stale()) return
      slicerError = 'The cross-filter could not be applied to that data point.'
      selected = before
      engineCross = beforeCross
      interact()
      return
    }
    // 'unchanged' (no page returned) means the engine already held
    // exactly this selection: keep the highlight, no error.
    engineCross = verdict === 'unchanged'
      ? crossAfterUnchanged(beforeCross, v.name, clickedLabel, additive, wantCross)
      : sel
    if (!wantCross) selected = {}
    else if (sel) {
      // The engine's values are the truth for the highlight: a
      // multi-select built across surfaces lights every selected datum.
      const idx = crossFilterIndices(sel.values, pointOptions[v.name] ?? [])
      if (idx.length) selected = { [v.name]: idx }
    }
    slicerError = null
    interact()
  }
  async function legendClick(v: VisualDto, series: number, mods = { ctrl: false, shift: false }, label?: string) {
    backend.cancelVisualDataFetches()
    const key = pageKeyOf()
    const reportId = report.id
    const pageId = page.id
    const stale = () => pageKeyOf() !== key
    const before = selected
    const beforeCross = engineCross
    const additive = mods.ctrl || mods.shift
    const wantCross = crossWantedAfterClick(beforeCross, v.name, label, additive)
    const r = await enqueue(() => backend.canvasClick(reportId, pageId, `${v.name}|legend|${series}`, mods))
    if (stale()) return
    if (!r.ok) { slicerError = r.error; return }
    const sel = crossFilterFromSelections(r.value.page?.selections ?? [])
    const verdict = pointClickVerdict({
      pageReturned: r.value.page != null, wantCross, sel, visual: v.name, label,
      expectLabel: crossLabelWantedAfterClick(beforeCross, v.name, label, additive),
    })
    if (verdict === 'mismatch' && !additive) {
      await enqueue(() => backend.clearSelections(reportId, pageId, v.name))
      if (stale()) return
      slicerError = 'The cross-filter could not be applied to that legend value.'
      selected = before
      engineCross = beforeCross
      interact()
      return
    }
    // Legend-value selection has no category index to isolate locally;
    // engineCross carries it, so Clear cross-filter still shows.
    selected = {}
    engineCross = verdict === 'unchanged'
      ? crossAfterUnchanged(beforeCross, v.name, label, additive, wantCross)
      : sel
    slicerError = null
    interact()
  }
  async function clearCross() {
    backend.cancelVisualDataFetches()
    const key = pageKeyOf()
    const reportId = report.id
    const pageId = page.id
    const r = await enqueue(() => backend.clearSelections(reportId, pageId, null))
    if (pageKeyOf() !== key) return
    if (!r.ok) { slicerError = r.error; return }
    selected = {}
    engineCross = null
    slicerError = null
    interact()
  }
  // Hover (tooltip/crosshair/dim) works on every chart via
  // AnimatedVisual; these types also cross-filter on datum click.
  const clickable = (v: VisualDto) =>
    ['clusteredColumnChart', 'columnChart', 'clusteredBarChart', 'barChart', 'stackedBarChart', 'stackedColumnChart',
     'pieChart', 'donutChart', 'treemap', 'funnel', 'lineChart', 'areaChart', 'stackedAreaChart',
     'lineClusteredColumnComboChart', 'lineStackedColumnComboChart', 'waterfallChart', 'scatterChart', 'ribbonChart', 'pivotTable', 'tableEx', 'matrix', 'table',
    ].includes(v.visualType)
</script>

<svelte:window
  onclick={(e) => {
    if (openDropdown && !(e.target as HTMLElement).closest('[data-slicer-dropdown]')) openDropdown = null
  }}
  onkeydown={(e) => { if (e.key === 'Escape') { if (openDropdown) openDropdown = null; else if (hasCross) void clearCross() } }}
/>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- empty-area click clears the cross-filter; Esc and the Clear button are the keyboard paths -->
<div class="dashboard" onclick={(e) => { if (hasCross && (e.target as HTMLElement).closest('.board') && !(e.target as HTMLElement).closest('.card')) void clearCross() }} bind:this={dashboardEl} bind:clientWidth={surfaceW} bind:clientHeight={surfaceH} aria-busy={hydrating || boardUpdating}>
  <header bind:clientHeight={headerH}>
    <h1>{title}</h1>
    <span class="page-name">{page.displayName}</span>
    {#if hasCross}
      <button type="button" class="clear-cross" onclick={() => void clearCross()}>
        Clear cross-filter ✕
      </button>
    {/if}
    <span class="page-name loading-slot" role="status" aria-hidden={!boardLoading && !boardUpdating}>{boardLoading ? 'Loading…' : boardUpdating ? 'Updating…' : ''}</span>
    {#if slicerError}<span class="slicer-error" role="alert">{slicerError}</span>{/if}
  </header>
  <div
    class="board"
    class:stacked
    class:board-updating={boardUpdating}
    style={stacked ? `--slicer-scale:${slicerScale};--board-scale:1` : `width:${page.width * scale}px;height:${page.height * scale}px;--slicer-scale:${slicerScale};--board-scale:${scale}`}
  >
    <!-- Keyed by page too: visual ids repeat across reports/documents,
         and a reused card kept the previous page's chart until its
         refetch landed. -->
    {#each displayVisuals as v, i (`${report.id}|${page.id}|${v.id}`)}
      <section
        class="card"
        class:slicer-card={isSlicer(v)}
        class:dropdown-open={openDropdown === v.name}
        class:slicer-short={isSlicer(v) && slicerShort(v)}
        class:slicer-narrow={isSlicer(v) && !stacked && v.position.width * scale < 250}
        class:slicer-dropdown-open={openDropdown === v.name}
        class:header-card={isHeaderText(v)}
        class:stacked-card={stacked}
        style={stacked
          ? `animation-delay:${Math.min(i * 70, 560)}ms${isSlicer(v) ? `;--slicer-scale:${cardScale(v)}` : ''}`
          : isHeaderText(v)
            ? `left:0;top:${pct(v.position.y, page.height)};width:100%;height:${pct(v.position.height, page.height)};animation-delay:${Math.min(i * 70, 560)}ms`
            : isSlicer(v)
              ? /* Exact rectangle: growing past it overlapped the
                   neighbouring slicer and covered its Clear all
                   (FMCG). Chips scroll inside the card instead. */
                `left:${pct(v.position.x, page.width)};top:${pct(v.position.y, page.height)};width:${pct(v.position.width, page.width)};height:${kindOf(v) === 'list' && !isDropdownMode(v.slicerMode) ? pct(v.position.height, page.height) : `${slicerCardHeight(v.position.height * scale, slicerNeeded(v), cardScale(v))}px`};animation-delay:${Math.min(i * 70, 560)}ms;--slicer-scale:${cardScale(v)}`
              : `left:${pct(v.position.x, page.width)};top:${pct(v.position.y, page.height)};width:${pct(v.position.width, page.width)};height:${pct(v.position.height, page.height)};animation-delay:${Math.min(i * 70, 560)}ms`}
      >
        {#if v.title && !isText(v) && !isSlicer(v) && !isCardLike(v)}<h2 style="font-size:{textFont}px">{v.title}</h2>{/if}
        <div class="card-body" style={stacked && !isSlicer(v) && !isText(v) ? `height:${stackedHeight(v)}px` : ''}>
          {#if isSlicer(v)}
            {#if kindOf(v) === 'range'}
              {@const info = rangeInfo[v.name]}
              {@const ends = endsOf(v)}
              {@const isDate = isDateSlicer(v)}
              {@const loThumb = thumbVal(v, 'low')}
              {@const hiThumb = thumbVal(v, 'high')}
              <div class="slicer range-slicer">
                <div class="slicer-head">
                  <span class="slicer-title" title={v.title ?? v.fields[0]?.displayName ?? 'Filter'}>{v.title ?? v.fields[0]?.displayName ?? 'Filter'}</span>
                  <div class="slicer-actions">
                    <button type="button" class="apply-btn" onclick={() => void applyRange(v)}>Apply</button>
                    <button type="button" class="ghost" disabled={(!appliedSlicer[v.name] && !(rangeDraft[v.name]?.low || rangeDraft[v.name]?.high))} onclick={() => void clearRange(v)}>Clear</button>
                  </div>
                </div>
                <div class="range-row">
                  {#if ends.showLow}
                    <input type={isDate ? 'date' : 'number'} inputmode="decimal" placeholder="Min" aria-label="Minimum"
                      value={normalizeRangeText(isDate, rangeDraft[v.name]?.low ?? '')}
                      oninput={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; rangeDraft = { ...rangeDraft, [v.name]: { low: (e.target as HTMLInputElement).value, high: rangeDraft[v.name]?.high ?? '' } } }}
                      onchange={(e) => void applyRange(v, { low: (e.target as HTMLInputElement).value, high: rangeDraft[v.name]?.high ?? '' })} />
                  {/if}
                  {#if ends.showLow && ends.showHigh}<span aria-hidden="true">–</span>{/if}
                  {#if ends.showHigh}
                    <input type={isDate ? 'date' : 'number'} inputmode="decimal" placeholder="Max" aria-label="Maximum"
                      value={normalizeRangeText(isDate, rangeDraft[v.name]?.high ?? '')}
                      oninput={(e) => { dirtyDraft = { ...dirtyDraft, [v.name]: true }; rangeDraft = { ...rangeDraft, [v.name]: { low: rangeDraft[v.name]?.low ?? '', high: (e.target as HTMLInputElement).value } } }}
                      onchange={(e) => void applyRange(v, { low: rangeDraft[v.name]?.low ?? '', high: (e.target as HTMLInputElement).value })} />
                  {/if}
                </div>
                {#if info && info.min != null && info.max != null && info.max > info.min}
                  <!-- Power BI dual-thumb slider: two native range inputs
                       over one track; the filled span sits between the
                       thumbs. Pointer events land on the thumbs only, so
                       the nearer thumb wins where they overlap. -->
                  <div class="range-slider" style="--lo:{thumbPercent(info, loThumb ?? info.min)}%;--hi:{thumbPercent(info, hiThumb ?? info.max)}%">
                    <span class="range-track" aria-hidden="true"></span>
                    {#if ends.showLow && loThumb != null}
                      <input type="range" class="range-thumb" aria-label="Range start"
                        min={info.min} max={info.max} step={rangeStep(info)} value={loThumb}
                        aria-valuetext={rangeText(info, loThumb)}
                        style="z-index:{thumbPercent(info, loThumb) > 50 ? 3 : 2}"
                        oninput={(e) => sliderInput(v, 'low', e)}
                        onchange={() => void applyRange(v)} />
                    {/if}
                    {#if ends.showHigh && hiThumb != null}
                      <input type="range" class="range-thumb" aria-label="Range end"
                        min={info.min} max={info.max} step={rangeStep(info)} value={hiThumb}
                        aria-valuetext={rangeText(info, hiThumb)}
                        style="z-index:{thumbPercent(info, hiThumb) > 50 ? 2 : 3}"
                        oninput={(e) => sliderInput(v, 'high', e)}
                        onchange={() => void applyRange(v)} />
                    {/if}
                  </div>
                {:else}
                  <!-- Bounds still hydrating (or no data): keep the slider
                       row reserved so the card does not jump when it lands. -->
                  <div class="range-slider range-slider-empty" aria-hidden="true"><span class="range-track"></span></div>
                {/if}
              </div>
            {:else if kindOf(v) === 'relative'}
              {@const d = relOf(v)}
              <!-- Compact two-row layout: fits the visual's own rectangle
                   instead of growing over the KPI row below it. -->
              <div class="slicer range-slicer relative-slicer">
                <div class="slicer-head">
                  <span class="slicer-title">{v.title ?? v.fields[0]?.displayName ?? 'Date'} (relative){appliedSlicer[v.name] ? '' : ' · not applied'}</span>
                </div>
                <div class="relative-controls">
                  <select aria-label="Relative anchor" value={d.anchor}
                    onchange={(e) => { const anchor = (e.target as HTMLSelectElement).value as RelativeDraft['anchor']; dirtyDraft = { ...dirtyDraft, [v.name]: true }; relativeDraft = { ...relativeDraft, [v.name]: { ...d, anchor, period: periodFor(anchor, d.time, d.period as never) } } }}>
                    <option value="last">Last</option>
                    <option value="next">Next</option>
                    <option value="this">This</option>
                  </select>
                  <input type="number" min="1" aria-label="Duration" value={d.duration > 0 ? d.duration : ''} placeholder={String(DEFAULT_RELATIVE_DURATION)}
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
                    <button type="button" onclick={() => void applyRelative(v)}>Apply</button>
                    <button type="button" class="ghost" disabled={!appliedSlicer[v.name]} onclick={() => void clearRelative(v)}>Clear</button>
                  </div>
                </div>
              </div>
            {:else}
              <div class="slicer">
                <div class="slicer-head">
                  <!-- Dropdown slicer: the title is part of the trigger
                       (editor header rule), Clear stays its own button. -->
                  <span
                    class="slicer-title"
                    class:dropdown-title={isDropdownMode(v.slicerMode)}
                    title={`${v.title ?? v.fields[0]?.displayName ?? 'Filter'}${slicerCount(v) > 0 ? ` (${slicerCount(v)} selected)` : ''}`}
                    onclick={isDropdownMode(v.slicerMode)
                      ? (e) => { e.stopPropagation(); openDropdown = openDropdown === v.name ? null : v.name }
                      : undefined}
                  >{v.title ?? v.fields[0]?.displayName ?? 'Filter'}{slicerCount(v) > 0 ? ` (${slicerCount(v)} selected)` : ''}</span>
                  <button type="button" class="slicer-clear" disabled={slicerCount(v) === 0 && !slicerInverted[v.name]} title="Remove every selection in this slicer" onclick={() => void clearSlicer(v)} aria-label="Clear all"><span class="clear-long">Clear all</span><span class="clear-short">Clear</span></button>
                </div>
                {#if isDropdownMode(v.slicerMode)}
                  <!-- Style = Dropdown: a real shadcn dropdown — bordered
                       trigger with chevron, popover panel, multi-select
                       checkbox rows. Not filter pills. -->
                  <div class="slicer-dropdown" data-slicer-dropdown>
                    <button
                      type="button"
                      class="dropdown-trigger dropdown-btn"
                      aria-haspopup="listbox"
                      aria-expanded={openDropdown === v.name}
                      aria-label={v.title ?? v.fields[0]?.displayName ?? 'Filter'}
                      onclick={() => (openDropdown = openDropdown === v.name ? null : v.name)}
                    >
                      <span class="dropdown-value" class:is-all={dropdownLabel(v) === 'All'} title={dropdownLabel(v)}>{dropdownLabel(v)}</span>
                      <svg class="dropdown-chevron" class:open={openDropdown === v.name} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                    </button>
                    {#if openDropdown === v.name}
                      <div class="dropdown-popover" role="listbox" aria-multiselectable="true" aria-label={v.title ?? v.fields[0]?.displayName ?? 'Filter'}>
                        {#if v.slicerSelectAll && slicerChoices(v).length > 0}
                          <label class="dropdown-item dropdown-select-all" class:checked={slicerAllChecked(slicerChoices(v), slicerStateOf(v.name))}>
                            <input
                              type="checkbox"
                              checked={slicerAllChecked(slicerChoices(v), slicerStateOf(v.name))}
                              onchange={() => void toggleSelectAll(v)}
                            />
                            <span class="dropdown-checkbox" aria-hidden="true">
                              {#if slicerAllChecked(slicerChoices(v), slicerStateOf(v.name))}
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                              {/if}
                            </span>
                            <span class="dropdown-item-label">Select all</span>
                          </label>
                        {/if}
                        {#each slicerChoices(v) as opt (opt)}
                          <label class="dropdown-item" class:checked={slicerChecked(v, opt)}>
                            <input
                              type="checkbox"
                              checked={slicerChecked(v, opt)}
                              onchange={(e) => void toggleSlicer(v, opt, (e.target as HTMLInputElement).checked)}
                            />
                            <span class="dropdown-checkbox" aria-hidden="true">
                              {#if slicerChecked(v, opt)}
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                              {/if}
                            </span>
                            <span class="dropdown-item-label" title={opt}>{slicerOptionLabel(opt)}</span>
                          </label>
                        {:else}
                          {#if !boardLoading && (optionsError[v.name] || optionsLoaded[v.name])}
                            <span class="slicer-empty dropdown-empty">{optionsError[v.name] ? `Values could not load: ${optionsError[v.name]}` : 'No values'}</span>
                          {/if}
                        {/each}
                        <div class="dropdown-footer">
                          <span>{slicerCount(v) === 0 ? 'All' : `${slicerCount(v)} selected`}</span>
                          <button type="button" class="dropdown-clear" disabled={slicerCount(v) === 0 && !slicerInverted[v.name]} onclick={() => void clearSlicer(v)}>Clear all</button>
                        </div>
                      </div>
                    {/if}
                  </div>
                {:else}
                <div class="slicer-options" class:tile-options={(v.slicerMode ?? '').trim().toLowerCase() === 'tile'} role="group" aria-label={v.title ?? v.fields[0]?.displayName ?? 'Filter'}>
                  {#each slicerChoices(v) as opt (opt)}
                    <label class="slicer-option" class:checked={slicerChecked(v, opt)}>
                      <input
                        type="checkbox"
                        checked={slicerChecked(v, opt)}
                        onchange={(e) => void toggleSlicer(v, opt, (e.target as HTMLInputElement).checked)}
                      />
                      <span class="pill-check" aria-hidden="true">{slicerChecked(v, opt) ? '✓' : ''}</span>
                      <span title={opt}>{slicerOptionLabel(opt)}</span>
                    </label>
                  {:else}
                    <!-- No per-slicer "Loading…": the header indicator covers
                         it, and "No values" must not flash before data lands. -->
                    {#if !boardLoading && (optionsError[v.name] || optionsLoaded[v.name])}
                      <span class="slicer-empty">{optionsError[v.name] ? `Values could not load: ${optionsError[v.name]}` : 'No values'}</span>
                    {/if}
                  {/each}
                </div>
                {/if}
              </div>
            {/if}
          {:else if isText(v)}
            <p class="text-visual" style="font-size:{isHeaderText(v) ? Math.max(13, textFont + 3) : textFont}px">{v.title ?? ''}</p>
          {:else}
            <!-- View mode has no fidelity SVG underlayer (the editor
                 canvas does), so every chart auto-converts to its
                 bklit Animated counterpart here — including PBIX
                 visuals whose editor default is Fidelity and pages
                 with no stored style pick (FMCG Test2). Tying this
                 to !defaultFidelity left those cards blank. Stored
                 chart/design/theme picks still apply. The width/height guess mirrors the card chrome (scaled padding, title, border): the old fixed 24/48px subtraction rendered the first frame taller than the body at zoom >100% (matrix bottom clipped by the card) and shorter at fit. -->
            <AnimatedVisual
              reportId={report.id}
              pageId={page.id}
              reportName={report.name}
              pageName={page.name}
              visualName={v.name}
              visualType={v.visualType}
              title={isCardLike(v) ? v.title : null}
              width={stacked ? Math.max(280, Math.min(536, surfaceW - 68)) : Math.max(v.position.width * scale - 24 * scale - 2, 80)}
              height={stacked ? stackedHeight(v) : Math.max(v.position.height * scale - 20 * scale - 2 - (v.title && !isCardLike(v) ? textFont * 1.2 + 6 * scale : 0), 40)}
              {generation}
              fields={v.fields.map((f) => (f.formatString?.includes('%') || /%|percent/i.test(f.displayName ?? '') ? { ...f, formatString: f.formatString?.includes('%') ? f.formatString : '0.0%' } : f))}
              forceAnimated
              {defaultFidelity}
              svgOnly={svgOnlyFor(v)}
              onpointclick={clickable(v) ? (index, mods, label) => void pointClick(v, index, mods, label) : undefined}
              onlegendclick={clickable(v) ? (series, mods, label) => void legendClick(v, series, mods, label) : undefined}
              selectedPoints={selected[v.name] ?? []}
            />
            {#if clickable(v) && (pointOptions[v.name]?.length ?? 0) > 0}
              <div class="point-buttons" role="group" aria-label={`Data points of ${v.title ?? 'chart'}`}>
                {#each pointOptions[v.name] as label, pi (label)}
                  <button type="button" class="point-btn" aria-pressed={(selected[v.name] ?? []).includes(pi)}
                    onclick={(e) => void pointClick(v, pi, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })}>
                    Filter by {label}
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      </section>
    {/each}
  </div>
</div>

<style>
  /* overflow-x auto, not hidden: zoomed past fit, the board is wider
     than the surface and its right side must be scrollable to. */
  .dashboard {
    /* shadcn pattern, implemented locally (no shadcn/bits-ui in this
       Svelte app): neutral tokens, border-input, ring on focus,
       rounded-md controls, badge/toggle pills. */
    --background: #ffffff; --foreground: #09090b; --muted-foreground: #71717a;
    --border: #e4e4e7; --input: #e4e4e7; --ring: #a1a1aa;
    --primary: #18181b; --primary-foreground: #fafafa;
    --accent: #f4f4f5; --accent-foreground: #18181b;
    padding: 18px 22px 28px; background: linear-gradient(180deg, #eef3f9, #f7fafc); height: 100%; min-height: 0; overflow-y: auto; overflow-x: auto; scrollbar-gutter: stable; scrollbar-color: #8fa9c2 #eef3f9; box-sizing: border-box; }
  /* Visible thumb at 100%: the board overflows a typical surface and
     must read as scrollable, not clipped. */
  .dashboard::-webkit-scrollbar { width: 10px; height: 10px; }
  .dashboard::-webkit-scrollbar-track { background: #eef3f9; }
  .dashboard::-webkit-scrollbar-thumb { background: #8fa9c2; border-radius: 5px; }
  header { display: flex; align-items: baseline; gap: 14px; margin-bottom: 14px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 28px; color: #0f3556; letter-spacing: -0.02em; }
  .page-name { color: #5b7186; font-size: 13px; }
  /* Reserved slot: Loading… appearing/vanishing shifted the header
     (and the clear-cross button beside it) on every hydrate. */
  .loading-slot { min-width: 64px; }
  .slicer-error { color: #b42318; font-size: 12px; font-weight: 600; }
  .clear-cross { border: 1px solid #f0b27a; background: #fff4e8; color: #9a4a00; border-radius: 999px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
  .board { position: relative; margin: 0 auto; }
  .board.stacked { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 560px; }
  @keyframes card-in { from { opacity: 0; transform: translateY(14px) scale(.985); } to { opacity: 1; transform: none; } }
  .card {
    position: absolute; box-sizing: border-box;
    /* Chrome scales with the board: fixed padding/title ate 48px of
       a fit-shrunken card body, so matrix rows and donut legend
       entries dropped behind footers the editor (uniform scale)
       never needed. */
    padding: calc(10px * var(--board-scale, 1)) calc(12px * var(--board-scale, 1));
    background: var(--background); color: var(--foreground); border: 1px solid var(--border); border-radius: 12px; box-shadow: 0 1px 2px rgba(0,0,0,.05);
    overflow: hidden; display: flex; flex-direction: column;
    animation: card-in .65s cubic-bezier(.22,1,.36,1) both;
  }
  .card.stacked-card { position: static; width: 100%; height: auto; }
  /* Slicer controls (dropdown / range / relative) must never clip inside
     the visual's page rectangle: the card grows past it instead, but the
     controls themselves are compact so growth stays within the gap to
     the next row instead of covering the KPI cards below. */
  /* Dropdown slicers carry a narrow page rectangle (Corporate Spend
     Sales Region ~150px): at that width the title truncates and chips
     scroll clipped over the header band. Grow to a readable width;
     the board is centred with surface margin, so the card stays on
     screen, and z-index keeps it above the band it overlaps. */
  .card.slicer-card { overflow: visible; z-index: 3; padding: calc(6px * var(--slicer-scale, 1)) calc(8px * var(--slicer-scale, 1)); min-width: 0; }
  .card.slicer-card.stacked-card { height: auto; }
  /* Page header textbox sits on the report's dark header shape in
     fidelity; render the band dark with white text, not white-on-white. */
  .card.header-card { background: #0f3556; box-shadow: none; }
  .card.header-card .text-visual { color: #fff; display: flex; align-items: center; height: 100%; }
  .card.slicer-card .card-body { flex: 1; min-height: 0; display: flex; overflow: visible; }
  .card.slicer-card.stacked-card .card-body { flex: none; }
  .card.stacked-card .card-body { flex: none; }
  .card.stacked-card .slicer-options { max-height: 180px; flex: none; }
  @media (prefers-reduced-motion: reduce) { .card { animation: none; } }
  .card h2 { margin: 0 0 calc(6px * var(--board-scale, 1)); font-size: 13px; font-weight: 600; color: #173a5e; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .card-body { position: relative; flex: 1; min-height: 0; transition: opacity 0.2s ease; }
  /* Mutation in flight: non-slicer cards show the previous filter
     context until the generation refetch lands. Dim them (the
     slicer being used stays full strength) and the header carries
     Updating…; each card then shows its own Updating badge while
     its refetch is queued. */
  .board.board-updating .card:not(.slicer-card) .card-body { opacity: 0.55; }
  .slicer { display: flex; flex-direction: column; gap: calc(2px * var(--slicer-scale, 1)); flex: 1; min-height: 0; min-width: 0; font-size: calc(11px * var(--slicer-scale, 1)); font-weight: 600; letter-spacing: .02em; color: var(--muted-foreground); }
  /* Chips wrap fully inside the (grown) card; only a genuinely long
     value list scrolls, capped at two chip rows so the grown card
     stays in the gap above the next row, with a visible track/thumb
     and right padding so no chip hides under it. */
  .slicer-options { display: flex; flex-direction: row; flex-wrap: wrap; align-content: flex-start; align-items: flex-start; gap: calc(4px * var(--slicer-scale, 1)); flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: calc(2px * var(--slicer-scale, 1)) calc(6px * var(--slicer-scale, 1)) calc(4px * var(--slicer-scale, 1)) calc(2px * var(--slicer-scale, 1)); scrollbar-gutter: stable; text-transform: none; letter-spacing: 0; scrollbar-width: thin; scrollbar-color: #8fa9c2 #eef3f9; }
  .slicer-options::-webkit-scrollbar { width: 8px; }
  .slicer-options::-webkit-scrollbar-track { background: #eef3f9; border-radius: 4px; }
  .slicer-options::-webkit-scrollbar-thumb { background: #8fa9c2; border-radius: 4px; }
  .slicer-option { box-sizing: border-box; position: relative; display: inline-flex; align-items: center; gap: calc(4px * var(--slicer-scale, 1)); flex: none; min-height: calc(24px * var(--slicer-scale, 1)); font-size: calc(12px * var(--slicer-scale, 1)); line-height: 1.2; font-weight: 500; color: var(--foreground); padding: calc(3px * var(--slicer-scale, 1)) calc(10px * var(--slicer-scale, 1)); border: 1px solid var(--input); border-radius: 999px; background: var(--background); cursor: pointer; max-width: 100%; transition: background .15s, color .15s; }
  .slicer-option:hover { background: var(--accent); color: var(--accent-foreground); }
  .slicer-option.checked, .slicer-option:has(input:checked) { background: var(--primary); border-color: var(--primary); color: var(--primary-foreground); }
  .pill-check { width: calc(12px * var(--slicer-scale, 1)); flex: none; text-align: center; font-size: calc(11px * var(--slicer-scale, 1)); line-height: 1; }
  .slicer-option input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .slicer-option:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px; }
  .slicer-option span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slicer-head { line-height: 1.15; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; flex-wrap: nowrap; }
  .slicer-title { flex: 1; min-width: 0; white-space: normal; overflow-wrap: anywhere; font-size: calc(9.5px * var(--slicer-scale, 1)); letter-spacing: 0; }
  .slicer-title.dropdown-title { cursor: pointer; }
  .slicer-clear { box-sizing: border-box; white-space: nowrap; border: 1px solid var(--input); background: var(--background); color: var(--foreground); border-radius: 6px; padding: calc(2px * var(--slicer-scale, 1)) calc(8px * var(--slicer-scale, 1)); font-size: calc(11px * var(--slicer-scale, 1)); font-weight: 600; cursor: pointer; flex: none; }
  .slicer-clear:disabled { opacity: .55; cursor: default; }
  /* Dropdown slicer (shadcn): trigger, chevron, popover, checkbox rows. */
  .card.slicer-dropdown-open { z-index: 40; }
  .slicer-dropdown { position: relative; flex: none; min-width: 0; }
  .dropdown-trigger { box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; height: calc(32px * var(--slicer-scale, 1)); padding: calc(4px * var(--slicer-scale, 1)) calc(10px * var(--slicer-scale, 1)); border: 1px solid var(--input); border-radius: 6px; background: var(--background); color: var(--foreground); font-size: calc(12.5px * var(--slicer-scale, 1)); font-weight: 500; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,.05); text-transform: none; letter-spacing: 0; }
  .dropdown-trigger:hover { background: var(--accent); color: var(--accent-foreground); }
  .dropdown-trigger:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .dropdown-value { flex: 1; min-width: 0; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dropdown-value.is-all { color: var(--muted-foreground); }
  .dropdown-chevron { flex: none; opacity: .55; transition: transform .15s; }
  .dropdown-chevron.open { transform: rotate(180deg); }
  .dropdown-popover { position: absolute; top: calc(100% + 4px); left: 0; z-index: 50; box-sizing: border-box; min-width: 100%; width: max-content; max-width: min(280px, 90vw); max-height: 240px; overflow-y: auto; padding: 4px; border: 1px solid var(--border); border-radius: 8px; background: var(--background); color: var(--foreground); box-shadow: 0 10px 15px -3px rgba(0,0,0,.12), 0 4px 6px -4px rgba(0,0,0,.12); text-transform: none; letter-spacing: 0; }
  .dropdown-item { position: relative; display: flex; align-items: center; gap: 8px; padding: calc(5px * var(--slicer-scale, 1)) calc(8px * var(--slicer-scale, 1)); border-radius: 6px; font-size: calc(12.5px * var(--slicer-scale, 1)); font-weight: 500; cursor: pointer; white-space: nowrap; }
  .dropdown-item:hover { background: var(--accent); color: var(--accent-foreground); }
  .dropdown-item input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .dropdown-item:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: -2px; }
  .dropdown-checkbox { box-sizing: border-box; flex: none; display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; border: 1px solid var(--primary); border-radius: 4px; background: var(--background); color: var(--primary-foreground); }
  .dropdown-item.checked .dropdown-checkbox { background: var(--primary); }
  .dropdown-item-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .dropdown-empty { display: block; padding: 6px 8px; }
  .dropdown-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 4px; padding: 6px 8px 2px; border-top: 1px solid var(--border); font-size: 11.5px; font-weight: 500; color: var(--muted-foreground); }
  .dropdown-clear { border: 0; background: none; padding: 0; font-size: 11.5px; font-weight: 600; color: var(--foreground); cursor: pointer; }
  .dropdown-clear:disabled { opacity: .45; cursor: default; }
  /* Data-point buttons: available to keyboard/AT, visible on focus. */
  .point-buttons { position: absolute; left: 4px; bottom: 4px; display: flex; flex-wrap: wrap; gap: 4px; max-width: calc(100% - 8px); }
  .point-btn { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 1px solid #f0b27a; background: #fff4e8; color: #9a4a00; border-radius: 999px; padding: 2px 10px; font-size: 11px; cursor: pointer; }
  .point-btn:focus-visible { position: static; width: auto; height: auto; clip-path: none; }
  .card.dropdown-open { overflow: visible; z-index: 30; }
  .dropdown-wrap { position: relative; }
  .dropdown-btn {
    box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    width: 100%; height: calc(32px * var(--slicer-scale, 1)); padding: 0 calc(10px * var(--slicer-scale, 1));
    border: 1px solid var(--input); border-radius: 6px; background: var(--background);
    color: var(--foreground); font-size: calc(12.5px * var(--slicer-scale, 1)); font-weight: 500;
    box-shadow: 0 1px 2px rgba(0,0,0,.05); cursor: pointer; text-align: left;
  }
  .dropdown-btn:hover { background: var(--accent); }
  .dropdown-btn:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .dropdown-value { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dropdown-chevron { flex: none; color: var(--muted-foreground); transition: transform .15s; }
  .dropdown-chevron.open { transform: rotate(180deg); }
  .dropdown-popover {
    position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 40;
    max-height: 240px; overflow-y: auto; padding: 4px;
    border: 1px solid var(--border); border-radius: 8px; background: var(--background);
    box-shadow: 0 10px 24px rgba(0,0,0,.16), 0 2px 6px rgba(0,0,0,.08);
  }
  .dropdown-item {
    display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px;
    font-size: calc(12.5px * var(--slicer-scale, 1)); font-weight: 500; color: var(--foreground);
    cursor: pointer; text-transform: none; letter-spacing: 0;
  }
  .dropdown-item:hover { background: var(--accent); }
  .dropdown-item input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .dropdown-check {
    box-sizing: border-box; display: grid; place-items: center; flex: none;
    width: 16px; height: 16px; border: 1px solid var(--input); border-radius: 4px;
    background: var(--background); color: var(--primary-foreground); font-size: 11px; line-height: 1;
  }
  .dropdown-item.checked .dropdown-check { background: var(--primary); border-color: var(--primary); }
  .dropdown-item:has(input:focus-visible) { outline: 2px solid var(--ring); outline-offset: -1px; }
  .dropdown-item span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* Tile style: equal-width tiles in a grid, not filter pills. */
  .slicer-options.tile-options { display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(72px * var(--slicer-scale, 1)), 1fr)); align-content: start; }
  .tile-options .slicer-option { justify-content: center; border-radius: 6px; min-height: calc(34px * var(--slicer-scale, 1)); text-align: center; }
  .tile-options .pill-check { display: none; }
  .slicer-empty { font-size: calc(12px * var(--slicer-scale, 1)); font-weight: 500; text-transform: none; letter-spacing: 0; }
  .slicer select, .range-row input, .range-row select, .relative-controls select, .relative-controls input { box-sizing: border-box; height: calc(32px * var(--slicer-scale, 1)); padding: calc(4px * var(--slicer-scale, 1)) calc(8px * var(--slicer-scale, 1)); border: 1px solid var(--input); border-radius: 6px; background: var(--background); font-size: calc(12.5px * var(--slicer-scale, 1)); color: var(--foreground); min-width: 0; box-shadow: 0 1px 2px rgba(0,0,0,.05); }
  .slicer select:focus-visible, .range-row input:focus-visible, .relative-controls select:focus-visible, .relative-controls input:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
  .range-row { display: flex; align-items: center; gap: calc(6px * var(--slicer-scale, 1)); flex-wrap: nowrap; min-width: 0; }
  .range-row input, .range-row select { flex: 1 1 0; width: auto; min-width: 0; }
  .relative-slicer { gap: calc(6px * var(--slicer-scale, 1)); }
  .relative-controls { display: grid; grid-template-columns: minmax(0,1fr) calc(56px * var(--slicer-scale, 1)) minmax(0,1.2fr); gap: calc(6px * var(--slicer-scale, 1)); align-items: center; min-width: 0; }
  .relative-controls select, .relative-controls input { width: 100%; }
  
  .slicer-actions { display: flex; gap: 6px; margin-left: auto; flex: none; }
  .slicer-actions button { box-sizing: border-box; white-space: nowrap; height: calc(30px * var(--slicer-scale, 1)); padding: calc(3px * var(--slicer-scale, 1)) calc(12px * var(--slicer-scale, 1)); border: 1px solid var(--primary); border-radius: 6px; background: var(--primary); color: var(--primary-foreground); font-size: calc(12px * var(--slicer-scale, 1)); font-weight: 600; cursor: pointer; }
  .slicer-actions button.ghost { background: var(--background); color: var(--foreground); border-color: var(--input); }
  .slicer-actions button:disabled { opacity: .55; cursor: default; }
  .include-today { display: flex; align-items: center; gap: calc(6px * var(--slicer-scale, 1)); font-size: calc(12px * var(--slicer-scale, 1)); text-transform: none; letter-spacing: 0; }
  .text-visual { margin: 0; font-size: 13px; line-height: 1.35; font-weight: 600; color: #173a5e; white-space: pre-wrap; overflow: hidden; max-height: 100%; }
  /* The island measures its real host and fits the card itself; the old
     padding-bottom + rotated-label hacks shrank/offset every chart. */
  /* Dual-thumb range slider (viewer): track + filled span + two native
     thumbs. Height is reserved even while bounds hydrate. */
  .range-slicer { gap: calc(3px * var(--slicer-scale, 1)); }
  .range-slider { position: relative; flex: none; height: calc(18px * var(--slicer-scale, 1)); margin: 0 calc(7px * var(--slicer-scale, 1)); }
  .range-track { position: absolute; left: 0; right: 0; top: 50%; height: calc(3px * var(--slicer-scale, 1)); transform: translateY(-50%); border-radius: 999px; background: linear-gradient(to right, #d7e2ee var(--lo, 0%), var(--primary) var(--lo, 0%), var(--primary) var(--hi, 100%), #d7e2ee var(--hi, 100%)); }
  .range-slider-empty .range-track { background: #e3ebf3; }
  .range-thumb { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; appearance: none; -webkit-appearance: none; background: transparent; pointer-events: none; }
  .range-thumb::-webkit-slider-runnable-track { background: transparent; }
  .range-thumb::-moz-range-track { background: transparent; }
  .range-thumb::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; pointer-events: auto; width: calc(14px * var(--slicer-scale, 1)); height: calc(14px * var(--slicer-scale, 1)); border-radius: 50%; background: #fff; border: calc(2px * var(--slicer-scale, 1)) solid var(--primary); cursor: grab; box-shadow: 0 1px 4px rgba(15, 53, 86, .25); }
  .range-thumb::-moz-range-thumb { pointer-events: auto; width: calc(11px * var(--slicer-scale, 1)); height: calc(11px * var(--slicer-scale, 1)); border-radius: 50%; background: #fff; border: calc(2px * var(--slicer-scale, 1)) solid var(--primary); cursor: grab; }
  .range-thumb:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: 999px; }
  /* Short card (Acme Year/Region, 64px at fit scale): one whole pill
     row, the rest scrolls — a half-visible second row read as clipped
     pills. The title keeps its room: Clear all shortens to Clear. */
  .clear-short { display: none; }
  .card.slicer-short .clear-long, .card.slicer-narrow .clear-long { display: none; }
  .card.slicer-short .clear-short, .card.slicer-narrow .clear-short { display: inline; }
  .card.slicer-short { padding: calc(4px * var(--slicer-scale, 1)) calc(7px * var(--slicer-scale, 1)); }
  .card.slicer-short .slicer-options { flex: 1; min-height: 0; }
  .card.slicer-short .slicer-head { gap: calc(5px * var(--slicer-scale, 1)); }
  .card.slicer-short .apply-btn { display: none; }
  .card.slicer-short .range-row input { padding-top: calc(2px * var(--slicer-scale, 1)); padding-bottom: calc(2px * var(--slicer-scale, 1)); }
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
    .range-row { flex-wrap: nowrap; min-width: 0; }
    .relative-controls { grid-template-columns: minmax(0,1fr) 56px minmax(0,1.2fr); }
    .text-visual { overflow-wrap: anywhere; }
  }
</style>
