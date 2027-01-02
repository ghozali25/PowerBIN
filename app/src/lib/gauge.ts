// One gauge reading, shared by the bklit island, the SVG renderer and
// the hover/a11y model. Each surface used to pick its own value: the
// island summed every category (56.1K centre) while hoverPoints read
// the first row (25K in the data-point button) and the SVG fallback
// drew that first row too — the same visual named two readings.
//
// Wells shape (Value / Minimum / Maximum / Target series): the bound
// field roles decide which series is which, never the series order
// and never the measure name. Name matching was the fallback and it
// undid the role ordering: a Value measure called "Target Sales"
// beside a Target measure called "Goal" read the goal as the value
// (and the value as the target). Roles ride in `opts.roles`, aligned
// with `series` (orderValueSeries annotates them, inserted bound
// defaults included). Only when no role is known at all (a bare CSV
// conversion) do names, then positional order, decide.
//
// Category shape (one value series over categories): the reading is
// the total — the engine grand total when the caller has it, else
// the grouped-row sum for an additive measure. A non-additive
// measure (average / ratio / distinct count, `opts.nonAdditive`)
// with no engine total has no reading: summing its grouped rows
// invents one (average margins .1+.2+.3 read a 60% gauge), so the
// value is NaN and every surface reads — over an empty arc, with
// the largest category still named in the hover/info line.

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

export interface GaugeOptions {
  /** Bound field role per series (`Y`, `MinValue`, `MaxValue`,
   * `TargetValue`, `Goal`, …), aligned with `series`. */
  roles?: readonly (string | null | undefined)[] | null
  /** The value measure must not sum across categories: one flag,
   * or per-series flags aligned with `series`. */
  nonAdditive?: boolean | readonly boolean[]
}

const VALUE_ROLES = ['Y', 'Values', 'Value', 'Indicator']

export function gaugeReading(
  series: GaugeSeries[],
  rowCount: number,
  totals?: readonly (number | null)[] | null,
  opts: GaugeOptions = {},
): GaugeReading | null {
  if (!series.length || rowCount < 1) return null
  const names = series.map((sr) => sr.name ?? '')
  const roles = opts.roles ?? []
  const byRole = (...want: string[]) =>
    series.findIndex((_, i) => want.includes(roles[i] ?? ''))
  const roleValue = byRole(...VALUE_ROLES)
  const roleMin = byRole('MinValue')
  const roleMax = byRole('MaxValue')
  const roleTarget = byRole('TargetValue', 'Goal')
  const hasRoles = roles.some((r) => !!r)
  // Wells when a bound role is present, or (no roles known) the
  // classic several-series / few-rows export shape. A value role
  // beside plain measure series over many categories stays the
  // category shape: the other measures are not bounds.
  const wells = series.length > 1
    && (roleMin >= 0 || roleMax >= 0 || roleTarget >= 0
      || (!hasRoles && rowCount <= 2))
  if (wells) {
    let valueSi = roleValue
    let minSi = roleMin
    let maxSi = roleMax
    let targetSi = roleTarget
    if (!hasRoles) {
      const find = (re: RegExp) => names.findIndex((n) => re.test(n))
      targetSi = find(/target|goal/i)
      minSi = find(/\bmin|minimum/i)
      maxSi = find(/\bmax|maximum/i)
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
    }
    const bound = new Set([targetSi, minSi, maxSi].filter((i) => i >= 0))
    if (valueSi < 0) valueSi = series.findIndex((_, i) => !bound.has(i))
    if (valueSi < 0) valueSi = 0
    // One summarized row is the reading. Role wells over category
    // rows (a trend-axis export) read the latest row, like the KPI
    // card — summing the value series over months and dropping the
    // target series was the old category-shape misread.
    const row = hasRoles && rowCount > 2 ? rowCount - 1 : 0
    const at = (si: number) => series[si]?.values[row] ?? series[si]?.values[0] ?? 0
    const value = at(valueSi)
    const min = minSi >= 0 ? at(minSi) : Math.min(0, value)
    let max = maxSi >= 0 ? at(maxSi) : Math.max(value * 2, 1)
    if (max <= min) max = min + (Math.abs(min) || 1)
    return {
      value, min, max,
      target: targetSi >= 0 ? at(targetSi) : null,
      valueSi, targetSi, minSi, maxSi,
      label: names[valueSi] || 'Value',
      topIndex: row, topValue: value, wells: true,
    }
  }
  const valueSi = roleValue >= 0 ? roleValue : 0
  const values = series[valueSi].values.slice(0, rowCount)
  const engineTotal = totals?.[valueSi]
  const value = engineTotal !== null && engineTotal !== undefined && Number.isFinite(engineTotal)
    ? engineTotal
    : (Array.isArray(opts.nonAdditive) ? opts.nonAdditive[valueSi] : opts.nonAdditive)
        && values.length > 1
      ? Number.NaN
      : values.reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0)
  let topIndex = 0
  values.forEach((v, i) => { if (v > (values[topIndex] ?? 0)) topIndex = i })
  const topValue = values[topIndex] ?? 0
  const min = Number.isFinite(value)
    ? Math.min(0, value)
    : Math.min(0, ...values.filter(Number.isFinite))
  // No reading: the scale top is the largest category, not an
  // invented min+1 (an average margin read a +100% scale top).
  const max = Number.isFinite(value)
    ? Math.max(value, topValue, min + 1)
    : topValue > min ? topValue : min + 1
  return {
    value, min, max, target: null,
    valueSi, targetSi: -1, minSi: -1, maxSi: -1,
    label: names[valueSi] || 'Total',
    topIndex, topValue, wells: false,
  }
}
