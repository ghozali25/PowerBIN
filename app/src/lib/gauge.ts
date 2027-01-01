// One gauge reading, shared by the bklit island, the SVG renderer and
// the hover/a11y model. Each surface used to pick its own value: the
// island summed every category (56.1K centre) while hoverPoints read
// the first row (25K in the data-point button) and the SVG fallback
// drew that first row too — the same visual named two readings.
//
// Wells shape (several series, at most two rows): Value / Minimum /
// Maximum / Target, matched by series name first so a Value+Target or
// Target-first export is not misread positionally; unnamed series at
// the bound slots are the defaults orderValueSeries inserted. Generic
// names fall back to positional order. `Goal` is a target (KPI well).
//
// Category shape (one series, or many rows): the reading is the total
// — the engine grand total when the caller has it (distinct-count and
// ratio measures do not sum), else the grouped-row sum — against the
// largest category as the scale top.

export interface GaugeSeries {
  name: string
  values: number[]
}

export interface GaugeReading {
  value: number
  min: number
  max: number
  target: number | null
  /** Series index of the value / target, for formatting and labels. */
  valueSi: number
  targetSi: number
  /** Bound series indices, -1 when the bound is a derived default. */
  minSi: number
  maxSi: number
  label: string
  /** Category shape only: largest category row and its value. */
  topIndex: number
  topValue: number
  /** True for the wells shape (explicit Value/Min/Max/Target series). */
  wells: boolean
}

export function gaugeReading(
  series: GaugeSeries[],
  rowCount: number,
  totals?: readonly (number | null)[] | null,
): GaugeReading | null {
  if (!series.length || rowCount < 1) return null
  const names = series.map((sr) => sr.name ?? '')
  if (series.length > 1 && rowCount <= 2) {
    const find = (re: RegExp) => names.findIndex((n) => re.test(n))
    let targetSi = find(/target|goal/i)
    let minSi = find(/\bmin|minimum/i)
    let maxSi = find(/\bmax|maximum/i)
    if (targetSi < 0 && minSi < 0 && maxSi < 0) {
      // Generic names: positional Value, Minimum, Maximum, Target.
      minSi = series.length > 1 ? 1 : -1
      maxSi = series.length > 2 ? 2 : -1
      targetSi = series.length > 3 ? 3 : -1
    } else {
      // Unnamed bound slots are orderValueSeries' inserted defaults.
      if (minSi < 0 && names[1] === '') minSi = 1
      if (maxSi < 0 && names[2] === '') maxSi = 2
    }
    const role = new Set([targetSi, minSi, maxSi].filter((i) => i >= 0))
    let valueSi = series.findIndex((_, i) => !role.has(i))
    if (valueSi < 0) valueSi = 0
    const at = (si: number) => series[si]?.values[0] ?? 0
    const value = at(valueSi)
    const min = minSi >= 0 ? at(minSi) : Math.min(0, value)
    let max = maxSi >= 0 ? at(maxSi) : Math.max(value * 2, 1)
    if (max <= min) max = min + (Math.abs(min) || 1)
    return {
      value, min, max,
      target: targetSi >= 0 ? at(targetSi) : null,
      valueSi, targetSi, minSi, maxSi,
      label: names[valueSi] || 'Value',
      topIndex: 0, topValue: value, wells: true,
    }
  }
  const values = series[0].values.slice(0, rowCount)
  const engineTotal = totals?.[0]
  const value = engineTotal !== null && engineTotal !== undefined && Number.isFinite(engineTotal)
    ? engineTotal
    : values.reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0)
  let topIndex = 0
  values.forEach((v, i) => { if (v > (values[topIndex] ?? 0)) topIndex = i })
  const topValue = values[topIndex] ?? 0
  const min = Math.min(0, value)
  const max = Math.max(value, topValue, min + 1)
  return {
    value, min, max, target: null,
    valueSi: 0, targetSi: -1, minSi: -1, maxSi: -1,
    label: names[0] || 'Total',
    topIndex, topValue, wells: false,
  }
}
