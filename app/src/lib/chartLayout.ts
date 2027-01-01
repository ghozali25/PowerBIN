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

/**
 * Category-axis label indices that fit `plotWidth`: every label when
 * its slot clears `needSlot`, otherwise the smallest even step that
 * does. The old SVG axis started at step ceil(count/8) and never
 * stepped back down, so a 12-month bar on a wide card labelled only
 * Jan/Mar/May/… — Apr, Jun, Aug, Oct, Dec vanished although every
 * slot was wide enough. The last category is kept when it clears
 * most of a step from the previous shown label (Dec must not drop
 * off a thinned month axis).
 */
export function axisLabelIndices(count: number, plotWidth: number, needSlot: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [0]
  // How many labels clear needSlot across the plot; spread them
  // evenly from first to last so Dec never drops off a thinned
  // month axis (an even step from 0 ended at 57 of 60).
  const shown = Math.min(count, Math.max(2, Math.floor(plotWidth / Math.max(needSlot, 1)) + 1))
  if (shown >= count) return Array.from({ length: count }, (_, i) => i)
  const indices: number[] = []
  for (let k = 0; k < shown; k++) {
    const i = Math.round((k * (count - 1)) / (shown - 1))
    if (indices[indices.length - 1] !== i) indices.push(i)
  }
  return indices
}

/**
 * Horizontal-bar category rows: every category gets a row (shrinking
 * toward an 11px minimum) before any are dropped behind a "+N more"
 * note. The old fixed 15px+ row height capped a 300px card at 9 of
 * 12 months, so the y axis silently lost Oct–Dec.
 */
export function horizontalBarRows(count: number, availHeight: number): { shown: number; rowHeight: number } {
  if (count <= 0) return { shown: 0, rowHeight: 0 }
  const avail = Math.max(11, availHeight)
  if (count * 11 <= avail) return { shown: count, rowHeight: avail / count }
  const shown = Math.max(1, Math.floor(avail / 15))
  return { shown: Math.min(count, shown), rowHeight: avail / Math.min(count, shown) }
}

/**
 * Table/matrix (and multi-row card, donut side-legend) rows: every row
 * gets a line, shrinking toward a 12px minimum, before any are dropped
 * behind a "+N more" footer. The old cap derived `shown` from a 16px
 * row while the drawn rows then stretched to 17px+, so a dashboard
 * matrix dropped its last category row (OMN) even though compressing
 * to ~15px fit every row — and the footer promised "scroll for all"
 * inside an SVG that cannot scroll. `footerHeight` is reserved only
 * when rows really are dropped, so the footer never overlaps the
 * last drawn row.
 */
export function tableRows(
  count: number,
  availHeight: number,
  footerHeight = 16,
  minRowHeight = 12,
  maxRowHeight = Infinity,
): { shown: number; rowHeight: number } {
  if (count <= 0) return { shown: 0, rowHeight: 0 }
  const avail = Math.max(minRowHeight, availHeight)
  // Rows never stretch past maxRowHeight to fill a tall card: a
  // 3-row matrix in a 420px card drew 122px heat squares and a
  // full-row data bar. Extra height stays empty below the rows,
  // like the fidelity grid.
  if (count * minRowHeight <= avail)
    return { shown: count, rowHeight: Math.min(maxRowHeight, avail / count) }
  const shown = Math.max(1, Math.min(count, Math.floor((avail - footerHeight) / minRowHeight)))
  return { shown, rowHeight: Math.max(Math.min(8, minRowHeight), (avail - footerHeight) / shown) }
}

/**
 * Table/matrix vertical geometry shared by the drawn SVG and its hover
 * points, so both agree on which rows exist. Rows and the header band compress
 * through tiers (10.5px rows under a 26px header down to 7px rows
 * under a 13px header at fit-to-page) before any row drops
 * behind the "+N more rows" footer: at the old 12px floor a 180px
 * visual with a title dropped its last two category rows although
 * every row fit at ~11.5px, and the dropped rows were unreachable
 * (an SVG has no scroll). The roomy header stays when every row
 * already fits under it.
 */
export function tableGeometry(
  count: number,
  height: number,
  top: number,
  diagonalBand?: number,
): { headerHeight: number; rowStart: number; shown: number; rowHeight: number } {
  // Diagonal matrix headers (diagonalHeaderLayout) take a taller
  // band above the rows; the row fit below it is the same tableRows
  // compression, so hover points sharing this geometry stay on the
  // drawn rows. Rows compress to 6px before any drops, exactly like
  // the micro tier.
  if (diagonalBand && diagonalBand > 0) {
    const rowStart = top + 2 + diagonalBand + 4
    const fit = tableRows(count, height - rowStart - 2, 16, 6, 24)
    return { headerHeight: diagonalBand, rowStart, ...fit }
  }
  // Tiers roomy -> compact -> dense -> micro. The dashboard card
  // body is the visual rectangle minus fixed chrome, so at 100% a
  // 180px matrix has a ~132px body and at fit-to-page ~87px: the
  // editor scales the whole visual uniformly and keeps every row,
  // so the view must compress to the same effective row height
  // (~7px at fit) instead of dropping rows behind the footer.
  const tiers = [
    { headerHeight: 20, rowStart: top + 26, bottom: 8, minRow: 10.5 },
    { headerHeight: 14, rowStart: top + 20, bottom: 5, minRow: 10.5 },
    { headerHeight: 12, rowStart: top + 16, bottom: 3, minRow: 8.5 },
    { headerHeight: 10, rowStart: top + 13, bottom: 2, minRow: 7 },
    { headerHeight: 8, rowStart: top + 10, bottom: 1, minRow: 6 },
  ]
  let best: { headerHeight: number; rowStart: number; shown: number; rowHeight: number } | null = null
  let bestOverflow = Infinity
  for (const tier of tiers) {
    const fit = tableRows(count, height - tier.rowStart - tier.bottom, 16, tier.minRow, 24)
    const geo = { headerHeight: tier.headerHeight, rowStart: tier.rowStart, ...fit }
    if (fit.shown >= count) return geo
    // Equal shown: prefer the tier whose rows + footer actually fit
    // the card. Keeping the roomiest tier put the first row's
    // baseline below a 60px card (header + row past the bottom).
    const overflow = Math.max(0, geo.rowStart + geo.shown * geo.rowHeight + 16 - height)
    if (!best || fit.shown > best.shown || (fit.shown === best.shown && overflow < bestOverflow)) {
      best = geo
      bestOverflow = overflow
    }
  }
  return best!
}

export interface TableTotalGeometry {
  headerHeight: number
  rowStart: number
  rowHeight: number
  /** Body rows drawn above the total band / footer. */
  bodyShown: number
  /** Body rows behind the "+N more rows" footer (never the total). */
  hiddenRows: number
  /** Top of the grand-total band, or null when totals are off. */
  totalTop: number | null
  totalHeight: number
  /** Reserved "+N more rows" footer height (0 when nothing hidden). */
  footerHeight: number
  /** Total reserved as a pinned band at the card bottom. */
  pinned: boolean
}

/**
 * Table/matrix geometry with a grand-total row. Counting the total
 * as one more compressible body row (tableGeometry(body + 1)) made
 * a dense matrix squeeze every row to ~6-9px and park the Total
 * baseline 1-2px above the card edge, where the card clipped it —
 * and past the compression floor the Total dropped behind the
 * "+N more rows" footer entirely, grand total gone, behind a fake
 * scrollbar in an SVG that cannot scroll (mobile and desktop).
 * A comfortable matrix (every row at a readable height with bottom
 * margin) is unchanged: the total follows the body. Otherwise the
 * total is a reserved pinned band at the bottom — readable height,
 * clear of the edge, above the footer — and body rows compress or
 * drop behind the footer, never the total. Totals switched off in
 * the Format pane keep the plain body geometry.
 */
export function tableTotalGeometry(
  bodyCount: number,
  hasTotal: boolean,
  height: number,
  top: number,
  diagonalBand?: number,
): TableTotalGeometry {
  const geo = tableGeometry(bodyCount + (hasTotal ? 1 : 0), height, top, diagonalBand)
  const footerFor = (hidden: number) =>
    hidden > 0 ? Math.min(16, Math.max(13, height * 0.07 + 6)) : 0
  if (!hasTotal) {
    const bodyShown = Math.min(geo.shown, bodyCount)
    const hiddenRows = bodyCount - bodyShown
    return {
      ...geo, bodyShown, hiddenRows, totalTop: null,
      totalHeight: geo.rowHeight, footerHeight: footerFor(hiddenRows),
      pinned: false,
    }
  }
  const bottomMargin = height - (geo.rowStart + (bodyCount + 1) * geo.rowHeight)
  if (geo.shown > bodyCount && geo.rowHeight >= 10.5 && bottomMargin >= 6) {
    return {
      ...geo, bodyShown: bodyCount, hiddenRows: 0,
      totalTop: geo.rowStart + bodyCount * geo.rowHeight,
      totalHeight: geo.rowHeight, footerHeight: 0, pinned: false,
    }
  }
  // Pinned band: readable total height and a real bottom reserve
  // (footer when body rows hide, plain margin when they all fit).
  const totalHeight = Math.min(
    height >= 180 ? 16 : height >= 120 ? 14 : 13,
    Math.max(10, height - geo.rowStart - 13),
  )
  const margin = 6
  const bodyAvail = height - margin - totalHeight - geo.rowStart
  if (bodyCount > 0 && bodyAvail / bodyCount >= 5) {
    // Every body row still fits above the band, compressed a touch
    // more than the total-as-body-row fit instead of dropping any
    // (5px floor: a diagonal-header micro card kept all 10 rows at
    // ~6.5px before; dropping 4 for the band lost more than the
    // extra compression costs).
    return {
      headerHeight: geo.headerHeight, rowStart: geo.rowStart,
      rowHeight: Math.min(24, bodyAvail / bodyCount),
      bodyShown: bodyCount, hiddenRows: 0,
      totalTop: height - margin - totalHeight, totalHeight,
      footerHeight: 0, pinned: true,
    }
  }
  const footerHeight = footerFor(1)
  const totalTop = height - footerHeight - totalHeight
  const rowHeight = Math.max(6, geo.rowHeight)
  const bodyShown = Math.max(0, Math.min(bodyCount,
    Math.floor((totalTop - geo.rowStart) / rowHeight)))
  return {
    headerHeight: geo.headerHeight, rowStart: geo.rowStart, rowHeight,
    bodyShown, hiddenRows: bodyCount - bodyShown,
    totalTop, totalHeight, footerHeight, pinned: true,
  }
}

export interface DiagonalHeader {
  /** Rotation in degrees (labels rise to the left of their column). */
  angle: number
  fontSize: number
  /** Header band height the diagonal labels need above the rows. */
  bandHeight: number
}

/**
 * Diagonal (small, rotated) matrix column headers for narrow cards.
 * Horizontal headers on a view-mode matrix shrank to the 3.2px floor
 * and still ellipsised long members ("United Ar…", "Destenati…") —
 * unreadable at any zoom. When a header cannot fit its column at a
 * readable horizontal size, every header rotates diagonal at a small
 * readable font in a taller band instead, like the bar chart's
 * category axis. The band is capped (longest members may still
 * ellipsise, but at 7.5px+ with far more characters shown) and it
 * shrinks before it would drop a row the horizontal header showed.
 * `null` keeps the horizontal header: roomy cards and the editor at
 * full size are unchanged.
 */
export function diagonalHeaderLayout(
  headers: readonly string[],
  colWidths: readonly number[],
  colX: readonly number[],
  height: number,
  top: number,
  rowCount: number,
): DiagonalHeader | null {
  if (headers.length < 3 || height < 110 || rowCount <= 0) return null
  // Horizontal font each header would need to fit its column whole
  // (the renderer's 0.62em header estimate). One header under the
  // readable floor switches the whole row diagonal — mixed
  // orientations read as a rendering bug.
  const horizontalFs = headers.map((hd, c) =>
    (colWidths[c] - 4) / Math.max(1, hd.length * 0.62))
  if (!horizontalFs.some((fs, c) => headers[c].length >= 5 && fs < 6.5)) return null
  const longest = Math.max(...headers.map((hd) => hd.length))
  const minGap = Math.min(...colWidths.slice(1))
  // Angle first at a provisional font: steepen only as far as the
  // first (row-dimension) header needs to stay inside the card's
  // left edge, then size the font to the perpendicular spacing
  // between neighbouring diagonals so labels never collide.
  let fontSize = 8.5
  let angle = 32
  for (let pass = 0; pass < 2; pass++) {
    const firstLen = textWidth(headers[0], fontSize)
    const firstAnchor = (colX[0] ?? 0) + (colWidths[0] ?? 0) - 3
    const cosNeeded = firstLen > 0 ? (firstAnchor - 2) / firstLen : 1
    angle = cosNeeded >= Math.cos((32 * Math.PI) / 180)
      ? 32
      : Math.min(55, Math.max(32, (Math.acos(Math.max(0.2, cosNeeded)) * 180) / Math.PI))
    const spacing = minGap * Math.sin((angle * Math.PI) / 180)
    // Small diagonal: the font also caps with card height, so a
    // fit-shrunken card's headers stay in scale with its ~6px cells
    // and more of each name fits the band.
    fontSize = Math.max(6.5, Math.min(9, Math.max(7, height * 0.045), spacing * 0.92))
  }
  const sin = Math.sin((angle * Math.PI) / 180)
  const needed = textWidth('x'.repeat(longest), fontSize) * sin + 10
  let bandHeight = Math.min(needed, Math.max(34, Math.min(62, height * 0.36)))
  // Never drop a row the horizontal header kept: shrink the band
  // (labels ellipsise a little more) before rows go behind "+N more".
  const horizontalShown = tableGeometry(rowCount, height, top).shown
  while (bandHeight > 24
    && tableGeometry(rowCount, height, top, bandHeight).shown < horizontalShown) {
    bandHeight -= 4
  }
  // Even the smallest useful band would drop rows (dense matrix):
  // keep the horizontal header rather than lose data rows.
  if (bandHeight < 24
    || tableGeometry(rowCount, height, top, bandHeight).shown < horizontalShown) return null
  return { angle: Math.round(angle * 10) / 10, fontSize: Math.round(fontSize * 10) / 10, bandHeight: Math.round(bandHeight) }
}

/**
 * Y-axis (horizontal bar) category label indices. Labels stay for
 * every band down to ~8.5px (the font shrinks instead — see
 * yAxisLabelFont); thinning by an even step halves the labels the
 * moment the count crosses a cap, which is how Apr/May/Jul went
 * missing from a 12-month axis. `showAll` honours the caller's
 * explicit request, which the island used to ignore entirely.
 */
export function yAxisLabelIndices(
  count: number,
  bandHeight: number,
  maxLabels: number,
  showAll = false,
): number[] {
  if (count <= 0) return []
  const all = Array.from({ length: count }, (_, i) => i)
  if (showAll) return all
  if (bandHeight >= 8.5 && count <= maxLabels) return all
  const cap = Math.max(2, Math.min(maxLabels, Math.floor((count * bandHeight) / 8.5)))
  if (count <= cap) return all
  const step = Math.ceil(count / cap)
  return all.filter((i) => i % step === 0)
}

/** Y-axis category font: shrinks with the band, never below 8px. */
export const yAxisLabelFont = (bandHeight: number): number =>
  Math.max(8, Math.min(11, bandHeight - 1))

/**
 * One value-label orientation for the whole grouped bar chart.
 * Deciding per bar rotated only the labels whose text outgrew their
 * slot, so horizontal and vertical labels alternated across the
 * chart. Majority rules: most labels fit horizontally → all stay
 * horizontal (declutter hides the collisions); most do not → all
 * rotate, consistently.
 */
export function uniformLabelOrientation(fitsHorizontal: readonly boolean[]): 'horizontal' | 'vertical' {
  if (!fitsHorizontal.length) return 'horizontal'
  const fits = fitsHorizontal.filter(Boolean).length
  return fits * 2 >= fitsHorizontal.length ? 'horizontal' : 'vertical'
}

/**
 * Bklit square-chart + side-legend sizing. The legend takes the width
 * the square does not use (up to 260px) instead of a fixed 124-156px
 * column: on a wide short card the old cap left dead space beside a
 * height-bound donut while compact legend rows squeezed the category
 * label to a few characters against its value/share. The square
 * keeps at least 136px of width reserved for the legend on narrow
 * cards, so the two never overlap.
 */
export function squareLegendLayout(
  width: number,
  height: number,
  hasLegend: boolean,
  legendReserve = 136,
): { size: number; legendWidth: number } {
  // No 80px floor: on a fit-shrunken card (height 60, or width under
  // the legend reserve) the floored square overflowed its container
  // and the donut cropped top/bottom. The square and the legend
  // column together never exceed the card.
  if (!hasLegend) return { size: Math.max(40, Math.min(width, height)), legendWidth: 0 }
  const size = Math.max(40, Math.min(height, width - legendReserve))
  const legendWidth = Math.min(260, Math.max(Math.min(124, Math.max(72, width - size - 6)), width - size - 6))
  return { size, legendWidth }
}

/**
 * Square + bottom-legend band for a narrow island card. Shared by
 * SquareLegend (draw) and hoverIndexAt (hit test): the hover centre
 * sat at height/2 while the drawn donut centre is a legend band
 * higher, so viewer-card hover picked the wrong slice/centre.
 */
/** Bottom legend columns: two columns squeezed long categories to
 * "Bever… / Snack…" beside value+share on the viewer card; one
 * column keeps label + value + share whole. */
export function bottomLegendCols(labels: readonly string[]): 1 | 2 {
  const longest = Math.max(0, ...labels.map((l) => String(l).length))
  return longest + 13 > 29 ? 1 : 2
}

export function bottomLegendLayout(
  width: number,
  height: number,
  count: number,
  cols = 2,
): { size: number; legendHeight: number } {
  const rows = Math.max(1, Math.ceil(count / Math.max(1, cols)))
  const legendHeight = Math.min(height * 0.46, 132, rows * 16 + 4)
  const size = Math.max(40, Math.min(width, height - legendHeight - 6))
  return { size, legendHeight }
}

/**
 * Bklit bar plot margins for a measured container height. The bottom
 * margin reserves the rotated category labels' drop (58-140px) and
 * the top margin the value labels, but both were fixed: at
 * fit-to-page height (~110-140px) they ate the whole card and the
 * plot collapsed to a strip (negative with long labels). Margins
 * compress so the plot keeps at least ~42% of the height (56px
 * floor); roomy cards keep the full label drop. Height 0 (not yet
 * measured) keeps the roomy margins.
 */
export function barPlotMargins(
  height: number,
  longestLabel: number,
): { top: number; bottom: number; plotHeight: number } {
  const desiredBottom = Math.round(Math.min(140, Math.max(58, 20 + longestLabel * 6.4 * 0.53)))
  if (height <= 0) return { top: 30, bottom: desiredBottom, plotHeight: 0 }
  const top = height < 160 ? 14 : 30
  const bottomCap = Math.max(28, height - top - Math.max(56, height * 0.42))
  const bottom = Math.min(desiredBottom, bottomCap)
  return { top, bottom, plotHeight: height - top - bottom }
}

/**
 * SVG category-axis band (rotated labels) for a card height: the
 * band compresses on short fit-to-page cards instead of its 46px
 * floor leaving a ~28px plot strip under the title.
 */
export function axisBandHeight(desired: number, height: number, top: number): number {
  const avail = height - (top + 6)
  if (avail <= 0) return Math.min(desired, 22)
  return Math.min(desired, Math.max(22, avail - Math.max(48, avail * 0.55)))
}

/**
 * SVG pie/ring geometry shared by the drawn chart and its hover
 * model. Bottom legend: the reserved band must clear the opaque
 * legend rect (its top sits 11px above the first legend row's
 * baseline block), or the band paints over the donut's bottom tip;
 * the radius also leaves room for the 8px hover pop on every side
 * (side legend: top pop used to cross into the title).
 */
export function donutGeometry(
  width: number,
  height: number,
  top: number,
  legendRows: number,
): { sideLegend: boolean; R: number; cx: number; cy: number; legendH: number } {
  /* Side legend on short cards: the bottom band caps at 4 rows, so a
   * 300x180 pie showed 4 of 10 categories; the side column compresses
   * its rows and lists every category. */
  const sideLegend = (height < 170 && width >= 160) || (height < 240 && width >= 260)
  // Dense all-categories band: 11px rows past 4 (legendLayout/legend).
  const legendH = sideLegend ? 0 : legendRows > 4 ? legendRows * 11 + 12 : legendRows * 15 + 12
  const R = sideLegend
    ? Math.max(12, Math.min((height - top) / 2 - 10, width * 0.27))
    : Math.max(12, Math.min(width, height - top - legendH) / 2 - 8)
  const cx = sideLegend ? R + 14 : width / 2
  const cy = top + (height - top - legendH) / 2
  return { sideLegend, R, cx, cy, legendH }
}

/** Centred text baseline inside a table header/row band. The old
 * fixed `bandBottom - 4` baseline put compressed header glyphs
 * 4-6px above their band (into the title) and first-row glyphs
 * above the row, overlapping the header. */
export const tableTextBaseline = (bandTop: number, bandHeight: number, fontSize: number): number =>
  bandTop + bandHeight / 2 + fontSize * 0.36

/**
 * Side-legend row density for `count` entries in `height` px, from
 * the rows' real heights: two-line rows are ~38px (label + value,
 * padding, gap), compact one-line rows ~22px, dense rows ~18px
 * (16px line + 2px gap), micro rows ~12px. Dense used to be the
 * floor, so a 10-category pie on a short editor card scrolled with
 * only ~5 legend rows visible; micro keeps all 10 on the card.
 */
export function legendRowLayout(count: number, height: number): 'side' | 'compact' | 'dense' | 'micro' {
  if (count * 38 <= height) return 'side'
  if (count * 22 <= height) return 'compact'
  if (count * 18 <= height) return 'dense'
  return 'micro'
}
