/**
 * The one display-unit formatter for every visual surface (card, axis,
 * data label, tooltip, legend, donut centre): large magnitudes read as
 * a compact display unit (5,483,383 -> "5.5M", 457,432 -> "457.4K"),
 * smaller values keep their digits. Before this module each bklit
 * group carried its own copy (5.48M in the island, 5.5M in the SVG
 * renderer, 5,483,383 in the legend), so one visual showed three
 * formats for the same number.
 */
export function compactValue(v0: number): string {
  const v = v0 === 0 ? 0 : v0
  if (!Number.isFinite(v)) return '—'
  const out = Math.abs(v) >= 1e12 ? `${(v / 1e12).toFixed(2)}T`
    : Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(1)}B`
    : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
    : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K`
    : Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)
  return out === '-0' || out === '-0.0K' || out === '-0.0M' ? out.slice(1) : out
}

/** Full value with thousands separators (table cells, exact formats). */
export function separatedValue(v: number, decimals = 0): string {
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })
}
