// Bar/column corner geometry shared by the SVG renderer and the bklit
// islands. A column is not a pill: only its value end is rounded, the
// baseline end stays square so the mark sits on the axis. Stacked
// segments are square where they meet the next segment; only the outer
// segment rounds. Floating range bars (waterfall, box plot) round both
// ends because neither end is a baseline.

export type BarEnd = 'top' | 'bottom' | 'left' | 'right' | 'both' | 'none'

const n = (v: number) => Math.round(v * 100) / 100

/** Radius that fits the bar: never wider than half the bar, never taller
 * than the bar itself (a 3px minimum-height mark stays a mark). */
export function barRadius(radius: number, width: number, height: number, horizontal = false): number {
  if (!(radius > 0) || width <= 0 || height <= 0) return 0
  const across = horizontal ? height : width
  const along = horizontal ? width : height
  return Math.max(0, Math.min(radius, across / 2, along))
}

/**
 * Path of one bar box with only `end` rounded. The command structure is
 * identical for every end/radius so Motion can tween `d` between data
 * states (grow, morph) without a shape snap.
 */
export function barPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  end: BarEnd,
  horizontal = false,
): string {
  const w = Math.max(0, width)
  const h = Math.max(0, height)
  horizontal = horizontal || end === 'left' || end === 'right'
  const r = end === 'none' ? 0 : barRadius(radius, w, h, horizontal)
  const tl = end === 'top' || end === 'left' || end === 'both' ? r : 0
  const tr = end === 'top' || end === 'right' || end === 'both' ? r : 0
  const br = end === 'bottom' || end === 'right' || end === 'both' ? r : 0
  const bl = end === 'bottom' || end === 'left' || end === 'both' ? r : 0
  const x1 = x + w
  const y1 = y + h
  return [
    `M${n(x + tl)},${n(y)}`,
    `L${n(x1 - tr)},${n(y)}`,
    `Q${n(x1)},${n(y)} ${n(x1)},${n(y + tr)}`,
    `L${n(x1)},${n(y1 - br)}`,
    `Q${n(x1)},${n(y1)} ${n(x1 - br)},${n(y1)}`,
    `L${n(x + bl)},${n(y1)}`,
    `Q${n(x)},${n(y1)} ${n(x)},${n(y1 - bl)}`,
    `L${n(x)},${n(y + tl)}`,
    `Q${n(x)},${n(y)} ${n(x + tl)},${n(y)}`,
    'Z',
  ].join(' ')
}

/** The rounded end of a bar growing from a baseline (or a stack segment). */
export function barEnd(value: number, horizontal: boolean, outer = true): BarEnd {
  if (!outer || value === 0) return 'none'
  if (horizontal) return value > 0 ? 'right' : 'left'
  return value > 0 ? 'top' : 'bottom'
}
