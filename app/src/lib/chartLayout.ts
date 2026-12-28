// Shared chart layout decisions for the bklit islands and the SVG
// fallback, so both surfaces make the same call: when a second value
// axis is needed, which data labels survive a collision, how treemap
// tiles are packed, and how matrix columns share the card width.
// Pure functions only — no rendering, no state.

export interface LabelBox {
  x: number
  y: number
  width: number
  height: number
}

/** Estimated text width in px (system-ui average glyph ~0.58em). */
export const textWidth = (text: string, fontSize: number): number =>
  text.length * fontSize * 0.58

/**
 * Axis assignment per series for a grouped bar chart: 0 = primary,
 * 1 = secondary. A count measure (max 42) beside revenue (max
 * 480,000) on one axis draws the count bars as invisible slivers and
 * piles their labels on the baseline. When the largest and smallest
 * series scales differ by more than 10x, split at the widest
 * magnitude gap so each axis holds series of comparable scale.
 * Similar scales stay on one axis (Power BI parity); stacked and
 * percent charts must not call this — their segments share a total.
 */
export function axisAssignment(seriesValues: readonly (readonly number[])[]): number[] {
  const scales = seriesValues.map((values) =>
    Math.max(...values.map((v) => (Number.isFinite(v) ? Math.abs(v) : 0)), 0))
  const nonzero = scales.filter((s) => s > 0)
  if (seriesValues.length < 2 || nonzero.length < 2) return scales.map(() => 0)
  const largest = Math.max(...nonzero)
  const smallest = Math.min(...nonzero)
  if (largest / smallest <= 10) return scales.map(() => 0)
  // Widest log gap between neighbouring scales is the split point:
  // revenue 480k + profit 60k stay together, count 42 goes secondary.
  const sorted = [...nonzero].sort((a, b) => b - a)
  let splitAt = sorted[0]
  let widestGap = 0
  for (let i = 0; i + 1 < sorted.length; i++) {
    const gap = Math.log10(sorted[i] / sorted[i + 1])
    if (gap > widestGap) {
      widestGap = gap
      splitAt = sorted[i + 1]
    }
  }
  // The larger-scale group keeps the primary axis; a zero series has
  // no scale of its own and stays primary (it draws nothing anyway).
  return scales.map((s) => (s > 0 && s <= splitAt ? 1 : 0))
}

export const usesSecondaryAxis = (assignment: readonly number[]): boolean =>
  assignment.some((axis) => axis === 1)

/**
 * Greedy label declutter: keep labels in priority order (largest
 * value first at the call site), hide any whose box collides with a
 * kept label. Boxes are top-left + size in plot coordinates.
 * Returns a keep flag per input box.
 */
export function declutterLabels(boxes: readonly LabelBox[], padding = 2): boolean[] {
  const kept: LabelBox[] = []
  return boxes.map((box) => {
    const collides = kept.some((other) =>
      box.x - padding < other.x + other.width &&
      box.x + box.width + padding > other.x &&
      box.y - padding < other.y + other.height &&
      box.y + box.height + padding > other.y)
    if (!collides) kept.push(box)
    return !collides
  })
}

/** Clamp a label centre so its box stays inside [min, max]. */
export function clampLabelCentre(centre: number, size: number, min: number, max: number): number {
  if (max - min <= size) return (min + max) / 2
  return Math.min(max - size / 2, Math.max(min + size / 2, centre))
}

export interface TreemapTile {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Squarified treemap tiles for weights in drawn order (largest
 * first), packed into width x height at the origin. The old two-row
 * strip layout turned every small category into a narrow sliver
 * whose label never fit; squarified tiles keep each tile as square
 * as the weights allow, so small tiles still hold a short label.
 * Tile area stays proportional to weight.
 */
export function treemapTiles(weights: readonly number[], width: number, height: number): TreemapTile[] {
  const tiles: TreemapTile[] = weights.map(() => ({ x: 0, y: 0, width: 0, height: 0 }))
  const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0)
  if (!weights.length || total <= 0 || width <= 0 || height <= 0) return tiles
  const areas = weights.map((w) => (Math.max(0, w) / total) * width * height)
  let rect = { x: 0, y: 0, width, height }
  let row: number[] = []

  const worstAspect = (indices: number[], side: number): number => {
    const rowArea = indices.reduce((sum, i) => sum + areas[i], 0)
    if (rowArea <= 0 || side <= 0) return Infinity
    const thickness = rowArea / side
    return Math.max(...indices.map((i) => {
      const along = areas[i] / thickness
      return Math.max(thickness / along, along / thickness)
    }))
  }
  const layoutRow = (indices: number[]) => {
    const rowArea = indices.reduce((sum, i) => sum + areas[i], 0)
    if (rect.width >= rect.height) {
      // Vertical strip on the left, tiles stacked top to bottom.
      const stripWidth = rowArea / rect.height
      let y = rect.y
      for (const i of indices) {
        const tileHeight = stripWidth > 0 ? areas[i] / stripWidth : 0
        tiles[i] = { x: rect.x, y, width: stripWidth, height: tileHeight }
        y += tileHeight
      }
      rect = { x: rect.x + stripWidth, y: rect.y, width: rect.width - stripWidth, height: rect.height }
    } else {
      // Horizontal strip on top, tiles left to right.
      const stripHeight = rowArea / rect.width
      let x = rect.x
      for (const i of indices) {
        const tileWidth = stripHeight > 0 ? areas[i] / stripHeight : 0
        tiles[i] = { x, y: rect.y, width: tileWidth, height: stripHeight }
        x += tileWidth
      }
      rect = { x: rect.x, y: rect.y + stripHeight, width: rect.width, height: rect.height - stripHeight }
    }
  }

  for (let i = 0; i < areas.length; i++) {
    if (areas[i] <= 0) continue
    const side = Math.min(rect.width, rect.height)
    if (row.length && worstAspect([...row, i], side) > worstAspect(row, side)) {
      layoutRow(row)
      row = []
    }
    row.push(i)
  }
  if (row.length) layoutRow(row)
  return tiles
}

/**
 * Matrix/table column widths that always sum to the available width.
 * Columns ask for the width their longest header/cell needs (capped,
 * so one long text column cannot starve the measures); when the
 * asks overflow the card every column shrinks proportionally instead
 * of the old fixed minimum pushing the last columns off the card.
 */
export function columnWidths(needs: readonly number[], available: number): number[] {
  if (!needs.length) return []
  const capped = needs.map((need) => Math.max(24, Math.min(need, available * 0.45)))
  const total = capped.reduce((sum, w) => sum + w, 0)
  if (total <= available) {
    // Spare width goes to the columns that asked for most.
    const spare = available - total
    return capped.map((w) => w + (spare * w) / total)
  }
  return capped.map((w) => (w * available) / total)
}
