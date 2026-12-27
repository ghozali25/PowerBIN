/**
 * The one display-unit formatter for every visual surface (card, axis,
 * data label, tooltip, legend, donut centre): large magnitudes read as
 * a compact display unit (5,483,383 -> "5.5M", 457,432 -> "457.4K",
 * 2,500,000,000 -> "2.5bn"), smaller values keep their digits. Units
 * match the fidelity renderer's Power BI set (K/M/bn/T — never Intl's
 * "B"), one decimal everywhere, thousands separators in the scaled
 * part. Before this module each bklit group carried its own copy
 * (5.48M in the island, 5.5M in the SVG renderer, 5,483,383 in the
 * legend, 2.5B in the donut centre beside a 2.5bn axis), so one page
 * showed several formats for the same number.
 */
export interface DisplayUnit {
  divisor: number
  suffix: string
}

const UNITS: DisplayUnit[] = [
  { divisor: 1e12, suffix: 'T' },
  { divisor: 1e9, suffix: 'bn' },
  { divisor: 1e6, suffix: 'M' },
  { divisor: 1e3, suffix: 'K' },
  { divisor: 1, suffix: '' },
]

/** The display unit Power BI's Auto picks for magnitudes up to `maxAbs`.
 * A value that would round up to 1000.0 of its unit (999,950 -> 1000.0K)
 * promotes to the next unit instead. */
export function displayUnitFor(maxAbs: number): DisplayUnit {
  const m = Number.isFinite(maxAbs) ? Math.abs(maxAbs) : 0
  const i = UNITS.findIndex((u) => m >= u.divisor)
  const unit = UNITS[i < 0 ? UNITS.length - 1 : i]
  if (i > 0 && unit.divisor > 1 && Math.round((m / unit.divisor) * 10) >= 10000)
    return UNITS[i - 1]
  return unit
}

/** `v` in a fixed display unit (one unit for a whole axis: ticks read
 * 0.0bn / 0.6bn / 1.3bn / 1.9bn / 2.5bn, never 625.0M beside 1.3bn). */
export function compactInUnit(v0: number, unit: DisplayUnit): string {
  const v = v0 === 0 ? 0 : v0
  if (!Number.isFinite(v)) return '—'
  if (unit.divisor === 1)
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)
  const scaled = v / unit.divisor
  const out = scaled.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }) + unit.suffix
  return out.startsWith('-0.0') && Number(scaled.toFixed(1)) === 0 ? out.slice(1) : out
}

export function compactValue(v0: number): string {
  const v = v0 === 0 ? 0 : v0
  if (!Number.isFinite(v)) return '—'
  return compactInUnit(v, displayUnitFor(v))
}

/** Axis tick formatter bound to the axis domain: every tick shares the
 * unit of the largest tick, exactly like the fidelity axis. */
export function axisCompactFormatter(maxAbs: number): (v: number) => string {
  const unit = displayUnitFor(maxAbs)
  return (v) => compactInUnit(v, unit)
}

/** NumberFlow centre display: the scaled value + unit suffix the
 * counting centre animates, so the donut centre reads the same
 * "2.5bn" as the axis/legend instead of Intl compact's "2.5B" (and
 * "1.0M", never Intl's bare "1M" beside a "1.0M" legend). */
export function compactStatDisplay(v0: number): {
  value: number
  suffix: string
  decimals: number
} {
  const v = Number.isFinite(v0) ? v0 : 0
  const unit = displayUnitFor(v)
  return {
    value: v / unit.divisor,
    suffix: unit.suffix,
    decimals: unit.divisor === 1 ? (Number.isInteger(v) ? 0 : 2) : 1,
  }
}

/** Full value with thousands separators (table cells, exact formats). */
export function separatedValue(v: number, decimals = 0): string {
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}

/**
 * Island axis binding: call sites pass the shared `compactValue` as
 * the tick formatter; bind it to the tick set's unit so one axis
 * never mixes 625.0M with 1.3bn. Any other formatter passes through.
 */
export function axisFormatterFor(
  formatValue: ((v: number) => string) | undefined,
  tickValues: number[],
): ((v: number) => string) | undefined {
  if (formatValue !== compactValue || !tickValues.length) return formatValue
  return axisCompactFormatter(Math.max(...tickValues.map(Math.abs)))
}
