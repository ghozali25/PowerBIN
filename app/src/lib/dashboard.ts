// Pure helpers of the published viewer (DashboardView) and the reading-view
// page tabs. No backend calls, so they are unit-tested with `node --test`.
import { compactValue } from './displayValue.ts'
import { canonicalDateLabel } from './slicerRange.ts'

/** Visual types the SVG renderer draws with a full legend / target marks.
 * Pie/donut/funnel are NOT here: their bklit island takes the full real
 * data (rows + realData) with the catalog counting centre / slice hover,
 * and only falls back to SVG when bklitFits rejects the data (negative
 * or multi-series share data). */
const SVG_ALWAYS = new Set([
  'tableEx',
  'pivotTable',
  'kpi',
  'scorecard',
  'cardVisual',
  'card',
  'multiRowCard',
  'treemap',
  'scatterChart',
  // A gauge's target / stretch fields are marks, not series: the bklit
  // island drew the value arc only and dropped the target (Stores page).
  'gauge',
])

/** Cartesian types whose extra fields are series (legend) or a target line.
 * Bar/column types are NOT here: the bar island draws every series from
 * the full rows payload (data labels + hover included), small cards too. */
const SVG_MULTI_FIELD = new Set([
  'lineChart',
  'areaChart',
  'stackedAreaChart',
  'hundredPercentStackedAreaChart',
  'lineClusteredColumnComboChart',
  'lineStackedColumnComboChart',
  'ribbonChart',
  'waterfallChart',
])

/**
 * Whether the viewer must use the SVG renderer for a visual. Pie/donut/
 * funnel and bar/column (any size, any series count) run as bklit
 * islands on the full data; multi-series line/area/combo still get
 * every series in the SVG legend there.
 */
export function svgOnlyForVisual(visualType: string, fieldCount: number): boolean {
  return SVG_ALWAYS.has(visualType) || (fieldCount >= 3 && SVG_MULTI_FIELD.has(visualType))
}

/**
 * The canvas hit-region ids a datum click may have, most likely first.
 * Deterministic per visual/index, so a click never waits for a full page
 * render just to learn the id (the old cross-filter delay). No fuzzy
 * suffix match: `|1` also ends `|11`, which selected the wrong bar.
 */
export function hitIdCandidates(visual: string, index: number, known?: string | null): string[] {
  const all = [`${visual}|dataPoint|0|${index}`, `${visual}|dataPoint|${index}|0`]
  return known && all.includes(known) ? [known, ...all.filter((id) => id !== known)] : all
}

/** The hit-id pattern (`0|i` or `i|0`) a successful click proved, for reuse. */
export function hitPatternOf(hitId: string, visual: string, index: number): string | null {
  if (hitId === `${visual}|dataPoint|0|${index}`) return 'series-first'
  if (hitId === `${visual}|dataPoint|${index}|0`) return 'index-first'
  return null
}

export function hitIdForPattern(visual: string, index: number, pattern: string | null): string | null {
  if (pattern === 'series-first') return `${visual}|dataPoint|0|${index}`
  if (pattern === 'index-first') return `${visual}|dataPoint|${index}|0`
  return null
}

/**
 * Merge a hydrated slicer selection into the local one without clobbering
 * slicers the user changed after the hydrate request started (a Year
 * checkbox flipped back when the stale response landed). `changed` holds
 * the visual names touched locally since the request began.
 */
/**
 * Multi-select toggle for shadcn filter pills: checking adds the value to
 * the selection (never replaces it), unchecking removes only that value.
 * An empty selection means All. Duplicates are impossible.
 */
export function toggleMultiValue(selected: readonly string[], value: string, checked: boolean): string[] {
  if (checked) return selected.includes(value) ? [...selected] : [...selected, value]
  return selected.filter((v) => v !== value)
}

export function mergeSlicerValues(
  local: Record<string, string[]>,
  hydrated: Record<string, string[]>,
  changed: ReadonlySet<string>,
): Record<string, string[]> {
  const next: Record<string, string[]> = { ...hydrated }
  for (const name of changed) {
    if (local[name]?.length) next[name] = [...local[name]]
    else delete next[name]
  }
  return next
}

/** One slicer's selection as the viewer must draw it. `inverted` is the
 * Power BI "Select all" shape: `values` are the EXCLUDED values, so
 * every other option is checked. Drawing `values` as checked (the old
 * hydrate, which had no inverted flag to read) flipped every checkbox
 * of an inverted slicer. */
export interface SlicerSelectionState {
  values: string[]
  inverted: boolean
}

/** Hydrated slicer states from a rendered page's selections. An
 * inverted selection with nothing excluded (everything checked) is a
 * real state and must survive, not collapse to "no selection". */
export function slicerStatesFromSelections(
  selections: Array<{ kind: string; visual: string; values?: string[]; inverted?: boolean }>,
): Record<string, SlicerSelectionState> {
  const out: Record<string, SlicerSelectionState> = {}
  for (const sel of selections) {
    if (sel.kind !== 'slicer') continue
    if (sel.values?.length || sel.inverted) {
      out[sel.visual] = { values: [...(sel.values ?? [])], inverted: !!sel.inverted }
    }
  }
  return out
}

/** Whether `option` is checked under `state` (inverted: checked unless excluded). */
export function slicerOptionChecked(state: SlicerSelectionState | undefined, option: string): boolean {
  if (!state) return false
  return state.inverted ? !state.values.includes(option) : state.values.includes(option)
}

/** The checked values among `options`, in option order. Toggling an
 * inverted slicer converts through this list, so the explicit
 * selection sent to the engine is exactly what was checked. */
export function slicerCheckedValues(
  options: readonly string[],
  state: SlicerSelectionState | undefined,
): string[] {
  return options.filter((opt) => slicerOptionChecked(state, opt))
}

/** Every option checked (explicit select-all, or an explicit selection
 * covering all options): the Select all row's checked state. No
 * selection ("All", nothing checked) is not all-checked — editor and
 * published viewer draw that state the same way. */
export function slicerAllChecked(
  options: readonly string[],
  state: SlicerSelectionState | undefined,
): boolean {
  return options.length > 0 && slicerCheckedValues(options, state).length === options.length
}

/** Checked count for the slicer title; inverted counts the options not excluded. */
export function slicerSelectedCount(
  options: readonly string[],
  state: SlicerSelectionState | undefined,
): number {
  if (!state) return 0
  return state.inverted ? slicerCheckedValues(options, state).length : state.values.length
}

const sameSlicerState = (
  a: SlicerSelectionState | undefined,
  b: SlicerSelectionState | undefined,
): boolean => {
  const norm = (s: SlicerSelectionState | undefined) =>
    !s || (!s.inverted && s.values.length === 0)
      ? null
      : `${s.inverted ? 'not:' : ''}${[...s.values].sort().join('\0')}`
  return norm(a) === norm(b)
}

/**
 * Merge hydrated slicer states without clobbering slicers changed
 * locally and not yet confirmed by a hydrate. A hydrate that started
 * after the local change but read the pre-apply (pending/old) applied
 * selection used to overwrite a multi-select with the old single
 * value; protection now lasts until a hydrate actually confirms the
 * local state, and those names come back in `confirmed` so the caller
 * can stop protecting them (later syncs/resets then flow through).
 */
export function mergeSlicerStates(
  local: Record<string, SlicerSelectionState>,
  hydrated: Record<string, SlicerSelectionState>,
  changed: ReadonlySet<string>,
): { state: Record<string, SlicerSelectionState>; confirmed: string[] } {
  const state: Record<string, SlicerSelectionState> = {}
  for (const [name, s] of Object.entries(hydrated)) state[name] = { values: [...s.values], inverted: s.inverted }
  const confirmed: string[] = []
  for (const name of changed) {
    if (sameSlicerState(local[name], hydrated[name])) {
      confirmed.push(name)
      continue
    }
    if (local[name] && (local[name].values.length || local[name].inverted)) {
      state[name] = { values: [...local[name].values], inverted: local[name].inverted }
    } else delete state[name]
  }
  return { state, confirmed }
}

/**
 * Slicer option labels from summarized CSV rows: duplicates collapse, a
 * blank category stays visible as `(Blank)` instead of vanishing, and the
 * order is the engine's (Years stay chronological, not re-sorted here).
 */
export function slicerOptionsFromRows(rows: string[][]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const row of rows) {
    const label = (row[0] ?? '').trim() === '' ? '(Blank)' : row[0]
    if (!seen.has(label)) {
      seen.add(label)
      out.push(label)
    }
  }
  return out
}

/**
 * The value sent to the engine for a slicer option. Only a plain integer /
 * decimal spelling becomes a number (Year 2025); leading-zero codes, dates
 * and `(Blank)` stay text so they match the column's real values.
 */
/**
 * Display label for a slicer option. A measure-valued option arrives as
 * a raw float ("2129759.3219999894", Corporate Spend # / % slicer);
 * show it compact. The option string itself is unchanged, so the wire
 * value sent to the engine stays exact.
 */
export function slicerOptionLabel(label: string): string {
  const t = label.trim()
  if (!/^-?\d+\.\d{4,}$/.test(t)) return label
  const v = Number(t)
  if (!Number.isFinite(v)) return label
  return compactValue(v)
}

export function slicerWireValue(label: string): string | number {
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(label.trim()) ? Number(label) : label
}

/**
 * Identity of one visual-data fetch. The generation is part of it: a
 * fetch started before a slicer/cross-filter change carries the old
 * filter context, so a refetch after the change must never dedupe
 * onto it (Corporate Spend: the column chart kept its pre-Canada bars
 * because the slow decomposition fetch was still in flight and every
 * refetch shared stale promises while the mutation queued behind
 * them). Same-generation duplicates (mount + scroll-replay + resize)
 * still share one request.
 */
export function visualDataKey(
  reportId: number,
  pageId: number,
  visual: string,
  generation: number,
  identity = '',
): string {
  // `identity` carries the bound-fields/sort identity: a bind, clear or
  // sort changes the data before (or without) a generation bump the
  // caller can see, and deduping onto the pre-action fetch painted the
  // previous step until the next action forced a refetch.
  return `${reportId}\0${pageId}\0${visual}\0${generation}\0${identity}`
}

/** Cancellation lane of a visual's data fetches, across generations:
 *  starting a newer fetch (or a filter mutation) cancels the stale
 *  in-flight one instead of letting it hog the serial ops queue. */
export function visualDataLatestKey(reportId: number, pageId: number, visual: string): string {
  return `visual-data:${reportId}\0${pageId}\0${visual}`
}

/**
 * A cancelled visual-data fetch retries only when it is still the
 * lane's latest fetch and no filter mutation cancelled it on purpose.
 * Initial page load races itself (mount fetch, refresh-generation
 * refetch, header-only retry, slicer-options hydration all share one
 * lane per visual): the loser used to surface as a permanent
 * "No data — Cancelled" card until a slicer was clicked. A fetch a
 * slicer mutation cancelled stays cancelled — retrying it would
 * re-queue stale work ahead of the mutation.
 */
export function shouldRetryVisualData(error: string, attempt: number, isLaneLatest: boolean, explicitlyCancelled: boolean): boolean {
  return attempt < 3 && isLaneLatest && !explicitlyCancelled && /cancel/i.test(error)
}

/** Pages the reading view may list: hidden pages are drillthrough-only. */
export function readingPages<T extends { hidden: boolean }>(pages: T[]): T[] {
  const visible = pages.filter((p) => !p.hidden)
  return visible.length ? visible : pages
}

/**
 * The page the reading view opens: an explicitly navigated page (even a
 * hidden drillthrough target) wins, then the start page when visible,
 * then the first visible page. A hidden start page never opens the viewer.
 */
export function readingPage<T extends { id: number; name: string; hidden: boolean }>(
  pages: T[],
  selectedId: number | null,
  startPage: string | null | undefined,
): T | null {
  return (
    pages.find((p) => p.id === selectedId) ??
    pages.find((p) => p.name === startPage && !p.hidden) ??
    pages.find((p) => !p.hidden) ??
    pages[0] ??
    null
  )
}

/** Next/previous reading page, skipping hidden ones. */
export function readingNeighbour<T extends { id: number; hidden: boolean }>(
  pages: T[],
  currentId: number,
  delta: 1 | -1,
): T | null {
  const visible = readingPages(pages)
  const i = visible.findIndex((p) => p.id === currentId)
  if (i < 0) return delta > 0 ? (visible[0] ?? null) : (visible[visible.length - 1] ?? null)
  return visible[i + delta] ?? null
}

/**
 * Pan that keeps the diagram point under the cursor fixed while zooming
 * (Model view Ctrl+wheel used to zoom around the origin, so the diagram
 * jumped away from the pointer).
 */
export function zoomPanAt(
  pan: { x: number; y: number },
  cursor: { x: number; y: number },
  fromPercent: number,
  toPercent: number,
): { x: number; y: number } {
  const from = Math.max(fromPercent, 1) / 100
  const to = Math.max(toPercent, 1) / 100
  const worldX = (cursor.x - pan.x) / from
  const worldY = (cursor.y - pan.y) / from
  return { x: cursor.x - worldX * to, y: cursor.y - worldY * to }
}

/**
 * Slicer control scale in the published viewer. The board scales the
 * slicer card with the page (fit / custom zoom) and charts re-measure
 * their card, but slicer chips/inputs were fixed px: at fit-to-page
 * they overflowed their shrunken card, at 200% zoom they stayed tiny
 * in a doubled card. Clamped so text stays readable at both ends.
 */
export function slicerControlScale(boardScale: number, stacked = false): number {
  if (stacked || !Number.isFinite(boardScale) || boardScale <= 0) return 1
  return Math.max(0.72, Math.min(1.8, boardScale))
}

/**
 * Per-card slicer control scale: the round-12 board scale, fitted down
 * when the card's scaled height cannot hold the controls at that scale.
 * The 0.72 floor in `slicerControlScale` decoupled controls from a
 * fit-shrunken card (board 0.6: a 64px Year/Region card is 38px tall,
 * its controls still sized for 46px), so the pill row was half-clipped
 * at the card's bottom edge. Tall cards keep the board scale exactly;
 * short cards shrink controls to fit instead of clipping them.
 */
/**
 * Card height (px) for a dropdown slicer on the board. The visual's
 * rectangle is often a tall list rect the user switched to Dropdown:
 * keeping its full height drew a huge empty card under the trigger.
 * The card hugs head + trigger (62px of controls at the card scale,
 * plus card padding); a genuinely short rect keeps its height.
 */
export function slicerCardHeight(rectHeightPx: number, neededPx: number, controlScale: number): number {
  if (!(rectHeightPx > 0) || !(neededPx > 0)) return rectHeightPx
  const hug = neededPx * Math.max(0.1, controlScale) + 4
  return Math.min(rectHeightPx, Math.max(hug, 40))
}

export function slicerFitScale(
  boardScale: number,
  stacked: boolean,
  cardHeightPx: number,
  neededPx: number,
): number {
  const base = slicerControlScale(boardScale, stacked)
  if (stacked || !(cardHeightPx > 0) || !(neededPx > 0)) return base
  // No floor: a 0.45 floor still sized controls taller than a very
  // short card, and the card's overflow hidden clipped the pill row.
  return Math.min(base, cardHeightPx / neededPx)
}

/** A list slicer saved with Style = Dropdown renders as a real
 * dropdown (shadcn trigger + popover), not as filter pills. */
export function isDropdownSlicer(mode: string | null | undefined): boolean {
  return (mode ?? '').trim().toLowerCase() === 'dropdown'
}

/** Dropdown trigger text: All, the single checked value, or a count. */
export function slicerDropdownSummary(
  options: readonly string[],
  state: SlicerSelectionState | undefined,
): string {
  const checked = slicerCheckedValues(options, state)
  // No selection and explicit select-all both read "All", as the
  // editor dropdown summary does.
  if (!state || state.values.length === 0) return 'All'
  if (checked.length === 1) return checked[0]
  if (checked.length > 1) return `${checked.length} selected`
  // Explicit selection whose values are not in the option list yet.
  return state.values.length === 1 ? state.values[0] : `${state.values.length} selected`
}

/**
 * Identity of the viewer's slicer state. Report/page object ids are
 * small integers reused by every document, and slicer state is keyed
 * by visual name alone: keying the reset on `report.id|page.id` meant
 * opening a second document with the same ids kept the first one's
 * options, drafts and selections (Sales/Date labels in a document
 * that has neither). The document id is part of the key.
 */
export function slicerStateKey(
  docId: string | null | undefined,
  reportId: number,
  pageId: number,
): string {
  return `${docId ?? ''}|${reportId}|${pageId}`
}

/**
 * The values of a filter card's `IN {…}` / `NOT IN {…}` summary, as
 * editable text (quotes stripped, `dt"…"` dates as `YYYY-MM-DD`), or
 * `null` when the summary is not a value list (a range/advanced
 * condition, or "(All)"). The Filters pane edits these values and
 * sends them back through `report.filter.set`.
 */
export function filterCardValues(summary: string): { values: string[]; inverted: boolean } | null {
  const m = /^.+?\s(NOT IN|IN)\s\{(.*)\}$/s.exec(summary.trim())
  if (!m) return null
  const values = m[2]
    .split(/,\s*(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((v) => v.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
    .filter((v) => v !== '' && !v.startsWith('…'))
    .map((v) => canonicalDateLabel(v))
  return { values, inverted: m[1] === 'NOT IN' }
}

/** A filter card's condition as one friendly line, dates canonical. */
export function friendlyFilterSummary(summary: string, filterType: string): string {
  const parsed = filterCardValues(summary)
  if (!parsed) return summary || `${filterType} filter`
  const { values, inverted } = parsed
  if (values.length === 0) return 'is (All)'
  const list =
    values.length > 3
      ? `${values.slice(0, 3).join(', ')} and ${values.length - 3} more`
      : values.join(values.length === 2 ? ' or ' : ', ')
  return `${inverted ? 'is not' : 'is'} ${list}`
}

/** Values typed into a filter card editor: comma or newline separated. */
export function parseFilterCardInput(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(/[,\n]/)) {
    const value = canonicalDateLabel(part.trim().replace(/^"(.*)"$/, '$1'))
    if (value && !seen.has(value)) {
      seen.add(value)
      out.push(value)
    }
  }
  return out
}

/** Date tokens inside a selection summary (`is 3/1/2025 or 01-Mar-2025`)
 * as ISO, so the card matches every other date in the UI. */
export function canonicalSummaryDates(summary: string): string {
  return summary
    .replace(/dt"(\d{4}-\d{2}-\d{2})[^"]*"/g, '$1')
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m) => canonicalDateLabel(m))
    .replace(/\b(\d{1,2})-([A-Za-z]{3})-(\d{4})\b/g, (m) => canonicalDateLabel(m))
}

/** A slicer saved as Dropdown style: the viewer must draw a real
 * dropdown (button + chevron + popover), not the pill list. */
export function isDropdownMode(mode: string | null | undefined): boolean {
  return (mode ?? '').trim().toLowerCase() === 'dropdown'
}

/** The closed dropdown button's label: All, the value(s), or a count. */
export function dropdownSummary(values: readonly string[]): string {
  if (values.length === 0) return 'All'
  if (values.length <= 2) return values.join(', ')
  return `${values.length} selected`
}

/**
 * Board scale for the published viewer. Fit modes measure the real
 * chrome around the board (surface padding 18/22/28, the header's
 * measured height, its 14px margin) instead of a fixed 118px allowance:
 * a wrapped header (long title + page name + Clear cross-filter) is
 * taller than that allowance, so fit-to-page still pushed the board's
 * bottom row — the matrix card — below the fold, clipped. Actual/custom
 * zoom keep their percent; the surface scrolls to the board's right and
 * bottom edges (the board is centred only while it fits).
 */
/**
 * Whether the board stacks its cards (mobile). Before the surface is
 * measured (`surfaceW` 0 on the first frame) the viewport width
 * decides: deriving stacked from the measured width alone drew the
 * first frame as a desktop board at scale 1 on a phone, mounted every
 * card at desktop size, then restacked and refetched — the initial
 * mobile cards were stale desktop cards.
 */
export function dashboardStacked(mobile: boolean, surfaceW: number, viewportW: number): boolean {
  if (mobile) return true
  const w = surfaceW > 0 ? surfaceW : viewportW
  return w > 0 && w < 640
}

export function dashboardBoardScale(opts: {
  mode: 'fitPage' | 'fitWidth' | 'actual' | 'custom'
  percent: number
  surfaceW: number
  surfaceH: number
  headerH: number
  pageW: number
  pageH: number
  stacked?: boolean
}): number {
  const { mode, percent, surfaceW, surfaceH, headerH, pageW, pageH, stacked } = opts
  if (stacked || surfaceW <= 0 || pageW <= 0 || pageH <= 0) return 1
  const availW = Math.max(200, surfaceW - 44)
  const availH = Math.max(80, surfaceH - 18 - Math.max(0, headerH) - 14 - 28)
  switch (mode) {
    case 'fitPage':
      return Math.min(1, availW / pageW, availH / pageH)
    case 'fitWidth':
      return Math.min(1, availW / pageW)
    case 'actual':
      return 1
    case 'custom':
      return Math.max(0.1, percent / 100)
  }
}

/**
 * "Page 2 of 5" for the status bar, counted over the same list the page
 * tabs show, in tab order, 1-based. The status bar used to count every
 * page including hidden ones while the reading-view tabs list only the
 * visible pages, so the second tab could read "Page 3 of 5". A page
 * that is not in the tab list (a hidden drillthrough target opened in
 * the reading view) has no position: `null`, and the caller names the
 * page instead of inventing a number.
 */
export function pagePositionLabel<T extends { id: number }>(pages: T[], activeId: number | null): string | null {
  const index = pages.findIndex((p) => p.id === activeId)
  return index < 0 ? null : `Page ${index + 1} of ${pages.length}`
}

/** The engine's cross-filter on a page, as selections report it. */
export interface CrossFilterState {
  visual: string
  values: string[]
}

/**
 * The cross-filter among a rendered page's selections. Only
 * `kind: 'crossFilter'` counts: the old `kind !== 'slicer'` search
 * also matched a drillthrough selection, so a click on a
 * drillthrough page compared itself against the drillthrough values
 * and reported a cross-filter failure that never happened.
 */
export function crossFilterFromSelections(
  selections: Array<{ kind: string; visual: string; values?: string[] }>,
): CrossFilterState | null {
  const sel = selections.find((s) => s.kind === 'crossFilter')
  return sel ? { visual: sel.visual, values: [...(sel.values ?? [])] } : null
}

/**
 * Whether a selection's reported values include `label`. A point over
 * several fields reports one joined text per point ("Camping,
 * Online"), dates report ISO while the chart label may be
 * "3/1/2025", and numbers report raw while the label is grouped —
 * exact string equality called all of those a mismatch, cleared a
 * cross-filter that had applied correctly, and showed "could not be
 * applied" (Acme Camping). Components, canonical dates and numeric
 * equality are the same value.
 */
export function selectionValuesInclude(values: readonly string[], label: string): boolean {
  const norm = (s: string) => canonicalDateLabel(s.trim()).toLowerCase()
  const want = norm(label)
  const wantNum = Number(label.replace(/,/g, ''))
  for (const value of values) {
    for (const part of value.split(', ')) {
      if (norm(part) === want) return true
      const partNum = Number(part.replace(/,/g, ''))
      if (label.trim() !== '' && Number.isFinite(wantNum) && Number.isFinite(partNum) && partNum === wantNum) return true
    }
  }
  return false
}

/** Indices of `options` the cross-filter values select (highlight restore).
 * An option that is itself a selected value wins over component
 * matches: a category literally named "North, West" highlighted the
 * North and West bars instead of its own. Component matching (joined
 * multi-field values) only applies when no option matches a value
 * whole. */
export function crossFilterIndices(values: readonly string[], options: readonly string[]): number[] {
  const norm = (s: string) => canonicalDateLabel(s.trim()).toLowerCase()
  const sameWhole = (a: string, b: string) =>
    norm(a) === norm(b) || (selectionValuesInclude([a], b) && selectionValuesInclude([b], a))
  // Per value: a whole match wins for that value, other values
  // still match by component (a joined point beside a plain one
  // used to lose its highlight to the plain value's exact match).
  const picked = new Set<number>()
  for (const value of values) {
    const exact = options.flatMap((opt, i) => (sameWhole(value, opt) ? [i] : []))
    const hits = exact.length
      ? exact
      : options.flatMap((opt, i) => (selectionValuesInclude([value], opt) ? [i] : []))
    for (const i of hits) picked.add(i)
  }
  return [...picked].sort((a, b) => a - b)
}

/**
 * Engine cross-filter values mapped onto a visual's drawn points:
 * the data indices + labels to highlight when the local selection
 * never learned them (cross-filter set in view mode, then Edit:
 * the page stayed filtered with no datum lit in the editor).
 * Points without a data index (aggregates) never highlight.
 */
export function crossSelectionForPoints(
  values: readonly string[],
  points: ReadonlyArray<{ index: number | null; label: string }>,
): { indices: number[]; labels: string[] } {
  const positions = crossFilterIndices(values, points.map((p) => p.label))
  const indices: number[] = []
  const labels: string[] = []
  for (const pos of positions) {
    const pt = points[pos]
    if (!pt || pt.index === null || indices.includes(pt.index)) continue
    indices.push(pt.index)
    labels.push(pt.label)
  }
  return { indices, labels }
}

/**
 * Whether a datum click should leave a cross-filter on `visual`,
 * judged from the ENGINE's current cross-filter, not the local
 * highlight. After a view/editor/page switch the engine selection
 * survives while the local highlight resets: clicking the already
 * selected datum toggles it OFF in the engine, and judging by the
 * local state called that toggle-off a failure.
 */
export function crossWantedAfterClick(
  engine: CrossFilterState | null,
  visual: string,
  label: string | undefined,
  additive: boolean,
): boolean {
  if (!engine || engine.visual !== visual) return true
  if (label === undefined) return true
  const already = selectionValuesInclude(engine.values, label)
  if (additive) return !already || engine.values.length > 1
  // Plain click on the only selected datum clears; on one of several
  // it isolates that datum (still a cross-filter).
  return !(already && engine.values.length === 1)
}

/**
 * Whether the clicked label itself should be in the cross-filter
 * after the click. Ctrl/Cmd/Shift-clicking one of several selected
 * categories removes only that one: the cross-filter stays (the
 * others remain) but the clicked label must be GONE. Judging that
 * click by "label included" called a correct removal a mismatch —
 * the viewer then cleared the whole selection and showed "could not
 * be applied", so multi-select could add but never remove.
 */
export function crossLabelWantedAfterClick(
  engine: CrossFilterState | null,
  visual: string,
  label: string | undefined,
  additive: boolean,
): boolean {
  if (!additive || !engine || engine.visual !== visual || label === undefined) return true
  return !selectionValuesInclude(engine.values, label)
}

/**
 * The cross-filter to show when the engine reports "nothing changed"
 * for a click: the selection already was what the click asked for.
 * An additive click keeps the values already selected plus the
 * clicked one — collapsing to the clicked label alone dropped the
 * rest of a multi-select from Clear/highlight state.
 */
export function crossAfterUnchanged(
  before: CrossFilterState | null,
  visual: string,
  label: string | undefined,
  additive: boolean,
  wantCross: boolean,
): CrossFilterState | null {
  if (!wantCross) return null
  const kept = additive && before?.visual === visual ? before.values : []
  const values = label && !selectionValuesInclude(kept, label) ? [...kept, label] : [...kept]
  return { visual, values: values.length ? values : (before?.visual === visual ? before.values : []) }
}

export type PointClickVerdict = 'ok' | 'unchanged' | 'mismatch'

/**
 * Verdict for a cross-filter click result. `pageReturned: false` is
 * the engine's "nothing changed" (renderUnchanged off): the selection
 * already was what the click asked for — never an error. A returned
 * page whose cross-filter presence disagrees with the click, or
 * whose values name a different datum, is the only mismatch.
 */
export function pointClickVerdict(opts: {
  pageReturned: boolean
  wantCross: boolean
  sel: CrossFilterState | null
  visual: string
  label?: string
  /** The clicked label should be selected afterwards (false only for
   * an additive click that removes it from a multi-select). */
  expectLabel?: boolean
}): PointClickVerdict {
  if (!opts.pageReturned) return 'unchanged'
  const sel = opts.sel && opts.sel.visual === opts.visual ? opts.sel : null
  if (!!sel !== opts.wantCross) return 'mismatch'
  if (opts.wantCross && opts.label && sel && sel.values.length) {
    const included = selectionValuesInclude(sel.values, opts.label)
    if (included !== (opts.expectLabel ?? true)) return 'mismatch'
  }
  return 'ok'
}
