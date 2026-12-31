// Range ("Between") and relative date slicer controls of the report canvas (no DOM, so `npm run
// check` tests them in Node). Date values are OADate day numbers, as `canvas.render` returns them.

import type { RangeBound, RangeOut, RelativeAnchorArg, RelativePeriodArg } from './ops.gen.ts'

const DAY_MS = 86_400_000
/** 1899-12-30 (OADate day 0) in Unix milliseconds. */
const OA_EPOCH_MS = Date.UTC(1899, 11, 30)

/** `YYYY-MM-DD` of an OADate day number (the fraction, a time of day, is dropped). */
export function oaDateToIso(days: number): string {
  return new Date(OA_EPOCH_MS + Math.floor(days) * DAY_MS).toISOString().slice(0, 10)
}

/** The OADate day number of a `YYYY-MM-DD` date. */
export function isoToOaDate(iso: string): number {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - OA_EPOCH_MS) / DAY_MS)
}

const pad = (n: number) => String(n).padStart(2, '0')

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
}

/**
 * A typed or engine-formatted date as `YYYY-MM-DD`: ISO (`2025-03-01`,
 * also with a time part or `dt"…" ` wrapper), month/day/year
 * (`3/1/2025`), `2025/03/01`, and month-name forms (`01-Mar-2025`,
 * `Mar 1, 2025`) that column format strings produce; `null` if invalid.
 * One parser for every surface, so a date never shows as ISO in one
 * control, `m/d/yyyy` in the next and a serial in a third.
 */
export function parseDate(text: string): string | null {
  let t = text.trim()
  const dt = /^dt"(.*)"$/.exec(t)
  if (dt) t = dt[1].trim()
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t)
  let [y, mo, d] = m ? [+m[1], +m[2], +m[3]] : [0, 0, 0]
  if (!m) {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t)
    if (m) [y, mo, d] = [+m[3], +m[1], +m[2]]
  }
  if (!m) {
    const named = /^(\d{1,2})[- ]([A-Za-z]{3,9})[- ](\d{4})$/.exec(t)
    const month = named ? MONTHS[named[2].slice(0, 3).toLowerCase()] : undefined
    if (named && month) [y, mo, d] = [+named[3], month, +named[1]]
    else {
      const named2 = /^([A-Za-z]{3,9}) (\d{1,2}),? (\d{4})$/.exec(t)
      const month2 = named2 ? MONTHS[named2[1].slice(0, 3).toLowerCase()] : undefined
      if (!named2 || !month2) return null
      ;[y, mo, d] = [+named2[3], month2, +named2[2]]
    }
  }
  const date = new Date(Date.UTC(y, mo - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null
  return `${y}-${pad(mo)}-${pad(d)}`
}

/**
 * The one date label of the filter/slicer UI: `YYYY-MM-DD`. Engine text
 * in any other shape (`dt"2025-03-01T00:00:00"`, `3/1/2025`,
 * `01-Mar-2025`) becomes ISO; non-date text is returned unchanged, and
 * a bare number is never guessed into a serial date here (a year or an
 * amount must stay itself).
 */
export function canonicalDateLabel(text: string): string {
  return parseDate(text) ?? text
}

/** The `canvas.setRange` bound typed into a range slicer's box; `null` if it is not a value. */
export function parseRangeInput(range: Pick<RangeOut, 'isDate'>, text: string): RangeBound | null {
  if (range.isDate) return parseDate(text)
  const n = Number(text.trim().replace(/[,\s]/g, ''))
  return text.trim() !== '' && Number.isFinite(n) ? n : null
}

/** A slider value as a `canvas.setRange` bound (dates as `YYYY-MM-DD`). */
export function rangeBound(range: Pick<RangeOut, 'isDate'>, value: number): RangeBound {
  return range.isDate ? oaDateToIso(value) : value
}

/** A slider value as box text while dragging. */
export function rangeText(range: Pick<RangeOut, 'isDate'>, value: number): string {
  return range.isDate ? oaDateToIso(value) : String(value)
}

type Slider = Pick<RangeOut, 'track' | 'min' | 'max' | 'integer' | 'isDate'> & Partial<Pick<RangeOut, 'step'>>

/** `value` on the slider's grid of values (`min` plus whole steps; what-if parameters), else unchanged. */
export function snap(range: Slider, value: number): number {
  const { min, max, step: gap } = range
  if (gap == null || !(gap > 0) || min == null || max == null) return value
  const last = Math.max(0, Math.floor((max - min) / gap + 1e-9))
  const k = Math.min(last, Math.max(0, Math.round((value - min) / gap)))
  const places = Math.max(decimals(min), decimals(gap))
  const v = min + k * gap
  return places === 0 ? Math.round(v) : Number(v.toFixed(Math.min(places, 100)))
}

/** The fractional digits of `x` as written (`0.05` → 2, `1e-7` → 7). */
function decimals(x: number): number {
  const m = /^\d+(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(Math.abs(x)))
  if (!m) return 0
  return Math.max(0, (m[1]?.length ?? 0) - (m[2] ? Number(m[2]) : 0))
}

/** Page x of a handle at `value` on the track. */
export function handleX(range: Slider, value: number): number {
  const { track, min, max } = range
  if (!track || min == null || max == null || max <= min) return track?.x ?? 0
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)))
  return track.x + t * track.width
}

/** The value under page x on the track: values of a stepped slider, whole days and integers snap; decimals keep 4 significant digits. */
export function valueAt(range: Slider, x: number): number | null {
  const { track, min, max } = range
  if (!track || min == null || max == null) return null
  if (max <= min || track.width <= 0) return min
  const t = Math.min(1, Math.max(0, (x - track.x) / track.width))
  const v = min + t * (max - min)
  if (range.step != null && range.step > 0) return snap(range, v)
  if (range.integer || range.isDate) return Math.min(max, Math.max(min, Math.round(v)))
  return Number(v.toPrecision(4))
}

/** Arrow key step of a handle: the slider's step, a day, 1, or a hundredth of the range. */
export function step(range: Slider): number {
  if (range.step != null && range.step > 0) return range.step
  if (range.integer || range.isDate || range.min == null || range.max == null) return 1
  return Number(((range.max - range.min) / 100).toPrecision(2)) || 1
}

export interface PeriodOption {
  value: RelativePeriodArg
  label: string
}

/** The period choices of a relative date (or time) slicer, as Power BI Desktop lists them. */
export function relativePeriods(anchor: RelativeAnchorArg, time: boolean): PeriodOption[] {
  if (time) {
    return anchor === 'this'
      ? [
          { value: 'minutes', label: 'Minute' },
          { value: 'hours', label: 'Hour' },
        ]
      : [
          { value: 'minutes', label: 'Minutes' },
          { value: 'hours', label: 'Hours' },
        ]
  }
  if (anchor === 'this') {
    return [
      { value: 'days', label: 'Day' },
      { value: 'weeks', label: 'Week' },
      { value: 'months', label: 'Month' },
      { value: 'years', label: 'Year' },
    ]
  }
  return [
    { value: 'days', label: 'Days' },
    { value: 'weeks', label: 'Weeks' },
    { value: 'calendarWeeks', label: 'Weeks (Calendar)' },
    { value: 'months', label: 'Months' },
    { value: 'calendarMonths', label: 'Months (Calendar)' },
    { value: 'years', label: 'Years' },
    { value: 'calendarYears', label: 'Years (Calendar)' },
  ]
}

/** The period after switching the anchor: "This" has no calendar periods, and an unknown period falls back to the first. */
export function periodFor(anchor: RelativeAnchorArg, time: boolean, period: RelativePeriodArg): RelativePeriodArg {
  const plain = (period.startsWith('calendar') ? period.slice(8).toLowerCase() : period) as RelativePeriodArg
  const options = relativePeriods(anchor, time).map((o) => o.value)
  if (options.includes(period)) return period
  if (options.includes(plain)) return plain
  return options[0]
}

/** How a slicer presents in the viewer: value pills, a range slider, or relative-date controls. */
export type SlicerKind = 'list' | 'range' | 'relative'

/**
 * The viewer's slicer kind from the saved mode literal. Power BI range
 * modes are Between/Before/After/Single (and a relative date picker with
 * no relative condition renders as a range, as in the fidelity
 * renderer); the viewer used to recognise only the exact `Between`, so
 * Before/After/Single and mode-less numeric/date slicers fell through
 * to the pill list and never showed a slider. A mode-less slicer takes
 * its kind from the hydrated interaction (`hasRange`/`hasRelative`).
 */
export function slicerKind(
  mode: string | null | undefined,
  hasRange = false,
  hasRelative = false,
): SlicerKind {
  switch ((mode ?? '').trim().toLowerCase()) {
    case 'between':
    case 'before':
    case 'after':
    case 'single':
      return 'range'
    case 'relative':
    case 'relativetime':
      return 'relative'
    case 'relativedatepicker':
      return hasRelative ? 'relative' : 'range'
    case 'dropdown':
    case 'basic':
    case 'list':
    case 'tile':
      return 'list'
    default:
      return hasRange ? 'range' : hasRelative ? 'relative' : 'list'
  }
}

/** Which ends a range mode shows: Before has no low box/thumb, After no high, Single one thumb. */
export function rangeEnds(
  mode: string | null | undefined,
  single = false,
): { showLow: boolean; showHigh: boolean } {
  const m = (mode ?? '').trim().toLowerCase()
  if (single || m === 'single') return { showLow: true, showHigh: false }
  if (m === 'before') return { showLow: false, showHigh: true }
  if (m === 'after') return { showLow: true, showHigh: false }
  return { showLow: true, showHigh: true }
}

type Bounds = Pick<RangeOut, 'min' | 'max' | 'integer' | 'isDate'> & Partial<Pick<RangeOut, 'step'>>

/** A thumb value kept inside the data range and on its side of the other thumb. */
export function clampThumb(range: Bounds, which: 'low' | 'high', value: number, other: number | null): number {
  const { min, max } = range
  if (min == null || max == null || !Number.isFinite(value)) return value
  let v = Math.min(max, Math.max(min, value))
  if (other != null && Number.isFinite(other)) {
    v = which === 'low' ? Math.min(v, other) : Math.max(v, other)
  }
  if (range.step != null && range.step > 0) {
    v = snap({ ...range, track: null }, v)
    // Snapping must not cross the other thumb.
    if (other != null && Number.isFinite(other)) {
      v = which === 'low' ? Math.min(v, other) : Math.max(v, other)
    }
  } else if (range.integer || range.isDate) {
    v = Math.round(v)
  }
  return Math.min(max, Math.max(min, v))
}

/** Thumb position along the track, 0–100 (for the filled span). */
export function thumbPercent(range: Pick<RangeOut, 'min' | 'max'>, value: number): number {
  const { min, max } = range
  if (min == null || max == null || max <= min || !Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))
}

/**
 * The numeric thumb value behind a draft box text (ISO date or number),
 * clamped to the data range; `fallback` (the applied bound, else the
 * data end) when the box is empty or unparseable, so the slider always
 * has a position even before the first Apply.
 */
export function draftThumbValue(
  range: Bounds,
  text: string,
  fallback: number | null,
): number | null {
  const { min, max } = range
  if (min == null || max == null) return null
  const parsed = parseRangeInput(range, text)
  const raw =
    typeof parsed === 'number'
      ? parsed
      : typeof parsed === 'string'
        ? isoToOaDate(parsed)
        : fallback
  if (raw == null || !Number.isFinite(raw)) return null
  return Math.min(max, Math.max(min, raw))
}

/**
 * `true` when a column format string is a date/time format (`yyyy-mm-dd`,
 * `m/d/yyyy`, `dd mmm yyyy`, `Short Date`, …). Excel-imported date columns
 * often keep a numeric data type with a date format: their values are
 * OADate serials (43981), and trusting the data type alone rendered the
 * serial in the range box and a number input instead of a date picker.
 * Quoted literals and `[...]` sections are ignored; plain numeric formats
 * (`#,##0`, `0.00%`, currency) never match.
 */
export function isDateFormatString(format: string | null | undefined): boolean {
  if (!format) return false
  const f = format
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .trim()
    .toLowerCase()
  if (!f) return false
  if (/\b(short|long|general) date\b/.test(f) || /\b(short|long) time\b/.test(f)) return true
  if (/y{2,4}/.test(f) || /d{1,4}/.test(f)) return true
  if (/m{3,4}/.test(f)) return true
  // m/d, mm-dd, m.yyyy style: an m next to a date separator.
  return /(^|[^a-z])m{1,2}\s*[/.\-]\s*(d|m|y)/.test(f) || /(d|y)\s*[/.\-]\s*m{1,2}([^a-z]|$)/.test(f)
}

/** A range slicer is a date slicer when the engine says so or its field format is a date format. */
export function effectiveIsDate(
  range: Pick<RangeOut, 'isDate'> | null | undefined,
  formatString?: string | null,
): boolean {
  return !!range?.isDate || isDateFormatString(formatString)
}

/**
 * Box text for a bound value: an OADate serial becomes `YYYY-MM-DD` for a
 * date slicer (never the raw serial, 43981), numbers stay plain.
 */
export function rangeBoxText(isDate: boolean, value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return ''
  return isDate ? oaDateToIso(value) : String(value)
}

/**
 * Normalise box text coming from the engine: a date slicer's serial text
 * (`43981`) or `m/d/yyyy` text becomes the ISO value a native date input
 * accepts; anything else is returned trimmed, unchanged.
 */
export function normalizeRangeText(isDate: boolean, text: string | null | undefined): string {
  const t = (text ?? '').trim()
  if (!isDate || t === '') return t
  const parsed = parseDate(t)
  if (parsed) return parsed
  const n = Number(t.replace(/[,\\s]/g, ''))
  // OADate serials for plausible report dates (1900–2200).
  if (Number.isFinite(n) && n >= 1 && n <= 110_000) return oaDateToIso(n)
  return t
}

/**
 * Whether a hydrate response may overwrite the local range draft. A dirty
 * draft (the reader just picked a date) is only replaced once the engine
 * confirms the same bounds; a stale hydrate that still shows the old or
 * empty selection must not revert the picker — that revert is why the
 * Date Picker appeared to not change the value.
 */
export function shouldAdoptHydratedDraft(
  dirty: boolean,
  draft: { low: string; high: string } | undefined,
  hydrated: { low: string; high: string },
  range?: { isDate: boolean; min: number | null; max: number | null },
): boolean {
  if (!dirty) return true
  if (!draft) return false
  // Semantic, not textual, confirmation. Exact string equality
  // never confirmed a one-sided Apply (the empty end hydrates as
  // the data min/max, not ""), a typed "100.0" (hydrates "100") or
  // a date serial, so the dirty flag stuck forever and every later
  // hydrate — an external Clear, Reset to default, another page's
  // saved range — was refused: the boxes kept showing the stale
  // range while the engine filtered by something else.
  const endMatches = (draftText: string, hydratedText: string, dataEnd: number | null | undefined) => {
    const d = draftText.trim()
    const h = hydratedText.trim()
    if (d === h) return true
    const parse = (t: string): number | null => {
      if (t === '') return null
      if (range?.isDate) {
        const iso = parseDate(t) ?? normalizeRangeText(true, t)
        return parseDate(iso) ? isoToOaDate(iso) : null
      }
      const n = Number(t.replace(/[,\s]/g, ''))
      return Number.isFinite(n) ? n : null
    }
    const dv = parse(d)
    const hv = parse(h)
    if (dv !== null && hv !== null) return Math.abs(dv - hv) < 1e-9
    // An empty draft end is confirmed by the unset bound: empty,
    // or the data end the engine reports for an unset side.
    if (d === '') return h === '' || (hv !== null && dataEnd != null && Math.abs(hv - dataEnd) < 1e-9)
    return false
  }
  return endMatches(draft.low, hydrated.low, range?.min) && endMatches(draft.high, hydrated.high, range?.max)
}

/** The count a relative slicer shows before anything is set. One
 * default everywhere: the viewer draft said 3, the hydrate said 1 and
 * the editor box was blank for the same unset slicer. */
export const DEFAULT_RELATIVE_DURATION = 1

export interface RelativeDraftLike {
  anchor: string
  duration: number
  period: string
  includeToday: boolean
  time: boolean
}

/**
 * Whether a hydrate response may overwrite the local relative draft.
 * The relative controls set the same dirty flag as the range boxes but
 * nothing ever cleared it, so after the first edit the hydrate could
 * never adopt again: Clear left the old anchor/count/period on screen
 * (the filter looked stuck) and a saved setting never showed. Adopt
 * when clean, or when the engine confirms the draft exactly (the
 * caller then clears the dirty flag, like the range path).
 */
export function shouldAdoptRelativeDraft(
  dirty: boolean,
  draft: RelativeDraftLike | undefined,
  hydrated: RelativeDraftLike,
): boolean {
  if (!dirty) return true
  return (
    !!draft &&
    draft.anchor === hydrated.anchor &&
    draft.duration === hydrated.duration &&
    draft.period === hydrated.period &&
    draft.includeToday === hydrated.includeToday &&
    draft.time === hydrated.time
  )
}

/** Slicer Style choices of the Format pane, as Power BI lists them (values are `data.mode`). */
export const SLICER_STYLE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'Basic', label: 'List' },
  { value: 'Tile', label: 'Tile' },
  { value: 'Dropdown', label: 'Dropdown' },
  { value: 'Between', label: 'Between' },
  { value: 'Before', label: 'Before' },
  { value: 'After', label: 'After' },
  { value: 'Single', label: 'Single value' },
  { value: 'Relative', label: 'Relative date' },
  { value: 'RelativeTime', label: 'Relative time' },
]

/**
 * Popup top for a dropdown box: below the box, flipped above it when the
 * popup would run past the page bottom (and above fits better), clamped
 * inside the page. A popup always drawn below clipped at the page edge
 * and read as stuck to the wrong place.
 */
export function popupTop(
  box: { y: number; height: number },
  popupHeight: number,
  pageHeight: number,
): number {
  const below = box.y + box.height + 2
  if (below + popupHeight <= pageHeight) return below
  const above = box.y - popupHeight - 2
  if (above >= 0) return above
  return Math.max(0, pageHeight - popupHeight)
}
