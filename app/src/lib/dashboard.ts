// Pure helpers of the published viewer (DashboardView) and the reading-view
// page tabs. No backend calls, so they are unit-tested with `node --test`.
import { compactValue } from './displayValue.ts'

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
