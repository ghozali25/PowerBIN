export interface VisualRect {
  x: number
  y: number
  width: number
  height: number
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export interface PageBounds {
  width: number
  height: number
}

export interface WellMetadata {
  role: string
  displayName: string
  maxFields: number
  acceptsMeasures: boolean
}

export interface WellRow<F extends { role: string }> {
  role: string
  displayName: string
  maxFields: number
  acceptsMeasures: boolean
  items: Array<{ dto: F; roleIndex: number }>
}

export const MIN_VISUAL_SIZE = 24

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

/** Moves `rect` by `(dx, dy)`, rounded and clamped inside `page`. */
export function applyMoveDelta(rect: VisualRect, dx: number, dy: number, page?: PageBounds): VisualRect {
  const maxX = page ? Math.max(0, page.width - rect.width) : Number.POSITIVE_INFINITY
  const maxY = page ? Math.max(0, page.height - rect.height) : Number.POSITIVE_INFINITY
  return {
    x: Math.round(clamp(rect.x + dx, 0, maxX)),
    y: Math.round(clamp(rect.y + dy, 0, maxY)),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  }
}

/** Resizes `rect` from any of 8 handles while enforcing `MIN_VISUAL_SIZE` and `page` bounds. */
export function applyResizeDelta(rect: VisualRect, handle: ResizeHandle, dx: number, dy: number, page?: PageBounds): VisualRect {
  let left = rect.x
  let top = rect.y
  let right = rect.x + rect.width
  let bottom = rect.y + rect.height

  if (handle.includes('w')) left = clamp(rect.x + dx, 0, right - MIN_VISUAL_SIZE)
  if (handle.includes('e')) {
    const maxRight = page ? Math.max(left + MIN_VISUAL_SIZE, page.width) : Number.POSITIVE_INFINITY
    right = clamp(rect.x + rect.width + dx, left + MIN_VISUAL_SIZE, maxRight)
  }
  if (handle.includes('n')) top = clamp(rect.y + dy, 0, bottom - MIN_VISUAL_SIZE)
  if (handle.includes('s')) {
    const maxBottom = page ? Math.max(top + MIN_VISUAL_SIZE, page.height) : Number.POSITIVE_INFINITY
    bottom = clamp(rect.y + rect.height + dy, top + MIN_VISUAL_SIZE, maxBottom)
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  }
}

/** Keyboard nudge delta in page units (`1` px default, `10` px with Shift). */
export function nudgeDeltaForKey(key: string, shiftKey: boolean): { dx: number; dy: number } | null {
  const step = shiftKey ? 10 : 1
  switch (key) {
    case 'ArrowLeft':
      return { dx: -step, dy: 0 }
    case 'ArrowRight':
      return { dx: step, dy: 0 }
    case 'ArrowUp':
      return { dx: 0, dy: -step }
    case 'ArrowDown':
      return { dx: 0, dy: step }
    default:
      return null
  }
}

/**
 * Keyboard equivalent of dragging the selected visual: arrows move it, Alt+arrows resize it from
 * its bottom-right corner (Right/Down grow, Left/Up shrink); Shift makes the step 10 px.
 */
export function keyboardEdit(
  key: string,
  modifiers: { shiftKey: boolean; altKey: boolean },
  rect: VisualRect,
  page: PageBounds,
): { kind: 'move' | 'resize'; rect: VisualRect } | null {
  const delta = nudgeDeltaForKey(key, modifiers.shiftKey)
  if (!delta) return null
  const next = modifiers.altKey ? applyResizeDelta(rect, 'se', delta.dx, delta.dy, page) : applyMoveDelta(rect, delta.dx, delta.dy, page)
  const changed = next.x !== rect.x || next.y !== rect.y || next.width !== rect.width || next.height !== rect.height
  return changed ? { kind: modifiers.altKey ? 'resize' : 'move', rect: next } : null
}

/**
 * Placement for a newly inserted visual: the first free slot that does not
 * overlap an existing visual (candidates at the margin and just past each
 * existing visual's edges, top-left first), shrinking the default size
 * when the page is crowded. Only a completely full page falls back to the
 * least-overlapping slot.
 */
export function nextVisualPlacement(page: {
  width: number
  height: number
  count: number
  existing?: VisualRect[]
  widthWanted?: number
  heightWanted?: number
}): VisualRect {
  const existing = (page.existing ?? []).filter((r) => r.width > 0 && r.height > 0)
  const overlaps = (r: VisualRect) =>
    existing.some((e) => r.x < e.x + e.width && e.x < r.x + r.width && r.y < e.y + e.height && e.y < r.y + r.height)
  const sizes: Array<[number, number]> = [
    [page.widthWanted ?? 360, page.heightWanted ?? 240],
    [300, 200],
    [240, 160],
    [180, 120],
  ]
  for (const [wantedW, wantedH] of sizes) {
    const width = Math.min(wantedW, Math.max(MIN_VISUAL_SIZE, Math.round(page.width)))
    const height = Math.min(wantedH, Math.max(MIN_VISUAL_SIZE, Math.round(page.height)))
    const xs = [...new Set([24, ...existing.map((e) => Math.round(e.x + e.width + 16))])].sort((a, b) => a - b)
    const ys = [...new Set([24, ...existing.map((e) => Math.round(e.y + e.height + 16))])].sort((a, b) => a - b)
    for (const y of ys) {
      for (const x of xs) {
        const rect = { x, y, width, height }
        if (x + width <= page.width - 8 && y + height <= page.height - 8 && !overlaps(rect)) return rect
      }
    }
  }
  // Full page: least overlap on a coarse grid, smallest size. The
  // fallback stays inside the page: on a small page (tooltip, custom)
  // the old fixed 24,24 origin put most of the visual off-page.
  const width = Math.min(180, Math.max(MIN_VISUAL_SIZE, Math.round(page.width) - 16))
  const height = Math.min(120, Math.max(MIN_VISUAL_SIZE, Math.round(page.height) - 16))
  let best: VisualRect = {
    x: Math.max(0, Math.min(24, Math.round(page.width) - width - 8)),
    y: Math.max(0, Math.min(24, Math.round(page.height) - height - 8)),
    width,
    height,
  }
  let bestArea = Number.POSITIVE_INFINITY
  for (let y = 24; y + height <= page.height - 8; y += 24) {
    for (let x = 24; x + width <= page.width - 8; x += 24) {
      const area = existing.reduce((sum, e) => {
        const ox = Math.max(0, Math.min(x + width, e.x + e.width) - Math.max(x, e.x))
        const oy = Math.max(0, Math.min(y + height, e.y + e.height) - Math.max(y, e.y))
        return sum + ox * oy
      }, 0)
      if (area < bestArea) {
        bestArea = area
        best = { x, y, width, height }
      }
    }
  }
  return best
}

/** Well specs mirrored from the backend catalog (report_wells.rs) so a
 * newly added visual shows its wells in the same render it is
 * selected, instead of after the wells round-trip lands. The backend
 * answer replaces these when it arrives. */
export function fallbackWellSpecs(visualType: string): WellMetadata[] {
  const w = (role: string, displayName: string, maxFields: number, acceptsMeasures: boolean): WellMetadata =>
    ({ role, displayName, maxFields, acceptsMeasures })
  const cartesian = [w('Category', 'Axis', 16, false), w('Series', 'Legend', 1, false), w('Y', 'Values', 32, true), w('Tooltips', 'Tooltips', 16, true)]
  const pie = [w('Category', 'Legend', 16, false), w('Y', 'Values', 16, true), w('Tooltips', 'Tooltips', 16, true)]
  const categoryValue = [w('Category', 'Category', 16, false), w('Y', 'Values', 16, true), w('Tooltips', 'Tooltips', 16, true)]
  switch (visualType) {
    case 'barChart': case 'columnChart': case 'clusteredBarChart': case 'clusteredColumnChart':
    case 'stackedBarChart': case 'stackedColumnChart':
    case 'hundredPercentStackedBarChart': case 'hundredPercentStackedColumnChart':
    case 'lineChart': case 'areaChart': case 'stackedAreaChart':
    case 'hundredPercentStackedAreaChart': case 'ribbonChart':
      return cartesian
    case 'lineStackedColumnComboChart': case 'lineClusteredColumnComboChart':
      return [w('Category', 'Shared axis', 16, false), w('Series', 'Column legend', 1, false),
        w('Y', 'Column values', 32, true), w('Y2', 'Line values', 32, true), w('Tooltips', 'Tooltips', 16, true)]
    case 'pieChart': case 'donutChart':
      return pie
    case 'funnel': case 'waterfallChart':
      return categoryValue
    case 'treemap':
      return [w('Group', 'Category', 16, false), w('Details', 'Details', 16, false), w('Values', 'Values', 16, true), w('Tooltips', 'Tooltips', 16, true)]
    case 'scatterChart':
      return [w('Category', 'Details', 16, false), w('Series', 'Legend', 1, false),
        w('X', 'X Axis', 1, true), w('Y', 'Y Axis', 1, true), w('Size', 'Size', 1, true), w('Tooltips', 'Tooltips', 16, true)]
    case 'gauge':
      return [w('Y', 'Value', 1, true), w('MinValue', 'Minimum value', 1, true),
        w('MaxValue', 'Maximum value', 1, true), w('TargetValue', 'Target value', 1, true), w('Tooltips', 'Tooltips', 16, true)]
    case 'kpi':
      return [w('Indicator', 'Value', 1, true), w('TrendLine', 'Trend axis', 1, false), w('Goal', 'Target', 1, true), w('Tooltips', 'Tooltips', 16, true)]
    case 'card': return [w('Values', 'Fields', 1, true)]
    case 'cardVisual': return [w('Data', 'Data', 16, true)]
    case 'multiRowCard': return [w('Values', 'Fields', 32, true)]
    case 'slicer': case 'advancedSlicerVisual': case 'listSlicer': case 'textSlicer':
      return [w('Values', 'Field', 1, false)]
    case 'tableEx': case 'table': return [w('Values', 'Columns', 64, true)]
    case 'pivotTable': case 'matrix':
      return [w('Rows', 'Rows', 16, false), w('Columns', 'Columns', 16, false), w('Values', 'Values', 64, true)]
    case 'map': case 'filledMap': case 'shapeMap': case 'azureMap':
      return [w('Category', 'Location', 16, false), w('Series', 'Legend', 1, false),
        w('Size', 'Bubble size', 1, true), w('Y', 'Values', 16, true), w('Tooltips', 'Tooltips', 16, true)]
    case '': case 'textbox': case 'image': case 'shape': case 'basicShape':
    case 'actionButton': case 'bookmarkNavigator': case 'pageNavigator': case 'group':
      return []
    default:
      return [w('Values', 'Values', 64, true)]
  }
}

/** Merges backend `WellMetadata` specs with bound visual fields and 0-based per-role indices. */
export function buildWellRows<F extends { role: string }>(fields: F[], specs: WellMetadata[]): WellRow<F>[] {
  const grouped = new Map<string, Array<{ dto: F; roleIndex: number }>>()
  for (const dto of fields) {
    // A visual with a single well (a slicer's Field well) owns every
    // bound field, whatever role the file stored it under: a slicer
    // whose projection role is not `Values` showed an empty Field
    // well (plus a stray role row) though the field was bound and
    // filtering. The backend resolves the well role back to the
    // stored projection role on remove/move.
    const role = specs.length === 1 ? specs[0].role : dto.role
    const bucket = grouped.get(role) ?? []
    bucket.push({ dto, roleIndex: bucket.length })
    grouped.set(role, bucket)
  }

  const rows: WellRow<F>[] = []
  const seen = new Set<string>()
  for (const s of specs) {
    seen.add(s.role)
    rows.push({
      role: s.role,
      displayName: s.displayName,
      maxFields: s.maxFields,
      acceptsMeasures: s.acceptsMeasures,
      items: grouped.get(s.role) ?? [],
    })
  }
  for (const [role, items] of grouped) {
    if (seen.has(role)) continue
    rows.push({
      role,
      displayName: role,
      maxFields: 64,
      acceptsMeasures: true,
      items,
    })
  }
  return rows
}

/** Roving tabindex target index for a grid toolbar of `count` items and `cols` columns. */
export function rovingGridIndex(key: string, current: number, count: number, cols: number): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % count
    case 'ArrowLeft':
      return (current - 1 + count) % count
    case 'ArrowDown':
      return current + cols < count ? current + cols : current
    case 'ArrowUp':
      return current - cols >= 0 ? current - cols : current
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}

/** A visual header's formatting (`CanvasVisualOut.header`), structurally. */
export interface HeaderFormat {
  show: boolean
  background?: string | null
  foreground?: string | null
}

/**
 * Whether the hover toolbar of a visual shows: `visualHeader.show` off hides it in reading view,
 * authoring keeps it (as Desktop does). No header formatting: shown.
 */
export function headerShown(header: HeaderFormat | null | undefined, canEdit: boolean): boolean {
  return !header || header.show || canEdit
}

/** Snap step of View → Snap to grid (page units). */
export const SNAP_STEP = 8

/** Snaps a moved/resized rect to the grid (position and size), inside `page`. */
export function snapRect(rect: VisualRect, page?: PageBounds, step: number = SNAP_STEP): VisualRect {
  const snap = (v: number) => Math.round(v / step) * step
  const width = Math.max(MIN_VISUAL_SIZE, snap(rect.width))
  const height = Math.max(MIN_VISUAL_SIZE, snap(rect.height))
  const maxX = page ? Math.max(0, page.width - width) : Number.POSITIVE_INFINITY
  const maxY = page ? Math.max(0, page.height - height) : Number.POSITIVE_INFINITY
  return {
    x: clamp(snap(rect.x), 0, maxX),
    y: clamp(snap(rect.y), 0, maxY),
    width,
    height,
  }
}

/**
 * Whether a Data-pane field auto-binds as a value (Power BI): a measure,
 * or a numeric column that summarizes (Sales, Quantity) — an implicit
 * measure. A numeric column with `summarizeBy: none` (Year, an id) and
 * text/date columns are categories. Treating every column as a category
 * put Sales in Legend whenever Axis was already bound.
 */
export function isValueField(field: {
  kind: string
  dataType?: string | null
  summarizeBy?: string | null
}): boolean {
  if (field.kind === 'measure') return true
  if (field.kind !== 'column') return false
  return ['int64', 'double', 'decimal'].includes((field.dataType ?? '').toLowerCase())
    && (field.summarizeBy ?? '').toLowerCase() !== 'none'
}

/** Default well for a Data-pane checkbox bind (Power BI): a value field
 * (measure or summarizing numeric column) to the first measure well
 * (Values), a category column to the first empty column well. A slicer
 * takes a summarizing numeric column in its Field well, but a measure
 * has no slicer well at all (`null`: the caller says so instead of
 * sending a bind the backend must reject). A matrix's third category
 * joins Rows as a hierarchy level, never the Values measure well. */
export function defaultWellForField(
  specs: WellMetadata[],
  fields: Array<{ role: string }>,
  isValue: boolean,
  opts: { visualType?: string; isMeasure?: boolean } = {},
): string | null {
  if (!specs.length) return null
  const counts = new Map<string, number>()
  for (const f of fields) counts.set(f.role, (counts.get(f.role) ?? 0) + 1)
  if (isValue) {
    const measureWell = specs.find((w) => w.acceptsMeasures)?.role
    if (measureWell) return measureWell
    if (opts.isMeasure) return null
    return specs.find((w) => (counts.get(w.role) ?? 0) === 0)?.role ?? specs[0].role
  }
  const emptyCategory = specs.find((w) => !w.acceptsMeasures && (counts.get(w.role) ?? 0) === 0)?.role
  if (emptyCategory) return emptyCategory
  if (opts.visualType === 'pivotTable' || opts.visualType === 'matrix') return 'Rows'
  return specs.find((w) => w.acceptsMeasures)?.role ?? specs[0].role
}

/**
 * Bound fields as the wells of `visualType` will hold them after a
 * type conversion, mirroring the backend remap (`change_visual_type`)
 * for the pane's pending render: drawing the old fields under the new
 * specs showed stray Category/Y well rows under a Table, a table's
 * columns in a Matrix's Values well, and a measure in a Slicer's
 * Field well until the edit landed. Measures with no value well
 * (slicer) and fields past a well's capacity drop, as the backend
 * drops them.
 */
export function remapFieldsForVisualType<F extends { role: string; kind?: string }>(
  fields: F[],
  visualType: string,
): F[] {
  const specs = fallbackWellSpecs(visualType)
  if (!specs.length) return []
  const valueRoles = ['Y', 'Values', 'Data', 'Indicator', 'Size', 'X']
  const categoryRoles = ['Category', 'Group', 'Rows', 'Series', 'TrendLine', 'Details', 'Columns']
  const remapped = (isValue: boolean): string | null => {
    for (const roles of isValue ? [valueRoles, categoryRoles] : [categoryRoles, valueRoles])
      for (const role of roles) {
        const spec = specs.find((w) => w.role === role)
        if (spec && (!isValue || spec.acceptsMeasures)) return spec.role
      }
    return specs[0]?.role ?? null
  }
  const counts = new Map<string, number>()
  const out: F[] = []
  for (const f of fields) {
    const isMeasure = f.kind === 'measure'
    const isValue = isMeasure || f.kind === 'aggregation'
    const spec = specs.find((w) => w.role === f.role)
    const mismatch = !spec
      || (!spec.acceptsMeasures && isMeasure)
      || ((visualType === 'pivotTable' || visualType === 'matrix')
        && f.role === 'Values' && !isValue)
    const role = mismatch ? remapped(isValue) : f.role
    if (!role) continue
    const target = specs.find((w) => w.role === role)
    if (!target || (!target.acceptsMeasures && isMeasure)) continue
    const n = counts.get(role) ?? 0
    if (n >= target.maxFields) continue
    counts.set(role, n + 1)
    out.push(role === f.role ? f : { ...f, role })
  }
  return out.sort(
    (a, b) => specs.findIndex((w) => w.role === a.role) - specs.findIndex((w) => w.role === b.role),
  )
}

/** What the well's bind button does for the Data-pane selection:
 * bind, replace a single-field well's occupant (slicer Field, card),
 * or nothing — already bound there, well full, or a measure into a
 * columns-only well. The button used to stay enabled in every state,
 * so a duplicate table column bound twice and a full matrix well
 * only failed after the backend round-trip. */
export function wellBindState(
  well: WellMetadata & { items: Array<{ dto: { table?: string | null; field?: string | null } }> },
  selected: { label: string; ref: string; isMeasure: boolean } | null,
): 'bind' | 'replace' | 'duplicate' | 'full' | 'measure-blocked' | 'no-selection' {
  if (!selected) return 'no-selection'
  if (selected.isMeasure && !well.acceptsMeasures) return 'measure-blocked'
  const m = /^'?(?:[^']|'')+'?\[([^\]]+)\]$/.exec(selected.ref.trim())
  const table = m ? selected.ref.slice(0, selected.ref.lastIndexOf('[')).replace(/^'|'$/g, '').replace(/''/g, "'") : null
  const field = m?.[1] ?? selected.label
  const duplicate = well.items.some(
    (i) => i.dto.field?.toLowerCase() === field.toLowerCase()
      && (!table || !i.dto.table || i.dto.table.toLowerCase() === table.toLowerCase()),
  )
  if (duplicate) return 'duplicate'
  if (well.items.length >= well.maxFields) return well.maxFields <= 1 ? 'replace' : 'full'
  return 'bind'
}

/** Identity of a visual's bound fields, for data-fetch dedup: a bind,
 * unbind or clear changes it in the same frame the document views land,
 * before the canvas generation bumps, so the refetch never dedupes onto
 * the pre-edit fetch still in flight under the old generation. */
export function visualFieldsKey(
  fields: Array<{ role?: string; field?: string | null; displayName: string; kind?: string }>,
): string {
  return fields.map((f) => `${f.role ?? ''}:${f.field ?? f.displayName}:${f.kind ?? ''}`).join(',')
}

/**
 * Latest-wins sequencing for overlapping reloads of the same state
 * (document views after an edit, undo history): reads are not serialized
 * with mutations, so an older read can resolve after a newer one and
 * repaint the previous step (stale fields, stale undo label) until the
 * next action. Only the newest started reload may apply its result;
 * the newest reload always runs, so the final state is the latest.
 */
export class LatestWins {
  #seq = 0
  /** Starts a reload; returns its token. */
  next(): number {
    return ++this.#seq
  }
  /** Whether `token` is still the newest started reload. */
  isCurrent(token: number): boolean {
    return token === this.#seq
  }
}

/** One canvas load request: page identity, its visual-name stamp, the
 * data version that triggered it, and whether the stamp just changed
 * (a visual was added, deleted or restored by undo). */
export interface CanvasLoadKey {
  pageKey: string
  reportId: number
  pageId: number
  stamp: string
  dataVersion: number
  stampChanged: boolean
  /** Document revision the trigger belongs to, when known. */
  documentRevision?: number
}

/**
 * Identity of a page's visuals for load coalescing: name, type, title,
 * rect, hidden/group and bound fields. Names alone made a bind, type
 * change, move or resize invisible to the load gate, so its
 * same-stamp skip could swallow the repaint of that edit while an
 * earlier load was in flight and leave the pre-edit canvas standing.
 */
export function pageStamp(
  visuals: Array<{
    name: string
    visualType: string
    title: string | null
    hidden: boolean
    parentGroup?: string | null
    position: VisualRect
    fields: Array<{ role?: string; field?: string | null; displayName: string; kind?: string }>
  }>,
): string {
  return visuals
    .map(
      (v) =>
        [
          v.name,
          v.visualType,
          v.title ?? '',
          v.hidden ? 'hidden' : '',
          v.parentGroup ?? '',
          `${v.position.x},${v.position.y},${v.position.width},${v.position.height}`,
          visualFieldsKey(v.fields),
        ].join('|'),
    )
    .join('\0')
}

/**
 * Coalesces canvas load triggers so one edit paints once. An edit reloads
 * the document views (new page object, sometimes new ids: a load trigger)
 * and then bumps the data version (another trigger), and both used to run
 * a full backend render in parallel: the generation rose twice, every
 * animated visual refetched its data twice, and the new visual (a slicer
 * just added) only settled after the second paint. Rules: an identical
 * request already in flight is skipped; the data-version bump that belongs
 * to the same edit as an in-flight stamp change is skipped (that render
 * already shows the post-edit page); any other newer request queues as the
 * single trailing load, so the final paint is still the latest state; a
 * different page runs at once (the caller drops stale accepts).
 */
export class CanvasLoadGate {
  #inFlight: CanvasLoadKey | null = null
  #trailing: CanvasLoadKey | null = null

  /** Whether `key` runs now, queues as the trailing load, or is redundant. */
  request(key: CanvasLoadKey): 'run' | 'queue' | 'skip' {
    const flying = this.#inFlight
    if (!flying || flying.pageKey !== key.pageKey) {
      this.#inFlight = key
      this.#trailing = null
      return 'run'
    }
    if (flying.stamp === key.stamp) {
      // Same trigger again (effect re-fire): redundant. Remapped ids are
      // not: the in-flight load may fail on the old id, so the new id
      // still gets its trailing load.
      if (key.dataVersion <= flying.dataVersion && key.reportId === flying.reportId && key.pageId === flying.pageId)
        return 'skip'
      // The bump afterEdit makes right after the views reload that changed
      // the stamp: the in-flight render is already post-edit. Only when
      // both triggers provably belong to the same document revision: a
      // second edit landing while that load flies bumps the data
      // version by the same +1, and skipping it left the pre-edit
      // canvas on screen until the next action.
      if (
        flying.stampChanged &&
        key.dataVersion === flying.dataVersion + 1 &&
        key.reportId === flying.reportId &&
        key.pageId === flying.pageId &&
        flying.documentRevision != null &&
        key.documentRevision === flying.documentRevision
      )
        return 'skip'
    }
    this.#trailing = key
    return 'queue'
  }

  /**
   * The load for `key` finished: returns the trailing load to run next
   * (already recorded as in flight), or `null`. A superseded load (another
   * page took over) finishing late returns `null` and clears nothing.
   */
  /** Whether a newer load is queued behind `key`: painting `key`'s
   * render would show a superseded frame (and refetch every animated
   * visual) only for the trailing load to repaint over it. */
  hasTrailing(key: CanvasLoadKey): boolean {
    return this.#inFlight === key && this.#trailing !== null
  }

  finish(key: CanvasLoadKey): CanvasLoadKey | null {
    if (this.#inFlight !== key) return null
    this.#inFlight = this.#trailing
    this.#trailing = null
    return this.#inFlight
  }
}

/** Delete key deletes the selected visual in Report view, unless the
 * key belongs to a text field, modal, or the Data tree. */
export function deleteVisualKey(opts: {
  key: string
  activeView: string
  hasVisual: boolean
  targetTag: string
  inTree: boolean
  inModal: boolean
  editable: boolean
}): boolean {
  return (opts.key === 'Delete' || opts.key === 'Backspace')
    && opts.activeView === 'report' && opts.hasVisual && opts.editable
    && !opts.inTree && !opts.inModal
    && !['INPUT', 'TEXTAREA', 'SELECT'].includes(opts.targetTag)
}

/** A canvas render's identity: page generation + document revision. */
export interface RenderIdentity {
  generation: number
  documentRevision: number
}

/**
 * Whether `next` replaces the shown render. Document revision decides
 * first: a pre-edit render finishing late (bind/delete/undo raced it)
 * is stale however new its generation, and a post-edit render from a
 * restarted page entry (generation back near 0) still wins. Within one
 * revision the generation decides (wrapping counter, as the backend).
 */
export function acceptRender(shown: RenderIdentity | null, next: RenderIdentity): boolean {
  if (!shown) return true
  if (next.documentRevision !== shown.documentRevision)
    return next.documentRevision > shown.documentRevision
  const diff = (next.generation - shown.generation) >>> 0
  // Equal generation is the render already shown (the backend bumps
  // the generation per render): accepting it again repainted the
  // pre-click selections for a frame when a load and a click result
  // carried the same generation.
  return diff !== 0 && diff < 0x80000000
}

/**
 * Cross-highlight selection after clicking datum `index`, Power BI
 * style: a plain click isolates that item (re-clicking the only
 * selected item clears), Ctrl/Cmd/Shift adds or removes it.
 */
export function nextPointSelection(current: number[], index: number, additive: boolean): number[] {
  if (additive)
    return current.includes(index) ? current.filter((i) => i !== index) : [...current, index]
  return current.length === 1 && current[0] === index ? [] : [index]
}

/**
 * The local animated highlight that matches the backend selections of
 * the newest render: cleared when the cross-filter is gone (Esc,
 * eraser, filter change, undo) or belongs to another visual, so the
 * next click isolates instead of toggling a stale selection off.
 * When the caller knows the labels behind the local indices and the
 * backend reports the selected values, they must agree: a fidelity
 * click (or undo/filter change) that moved the cross-filter to a
 * different datum of the SAME visual used to keep the old index lit
 * — the highlight sat stale on the wrong bar, most visible on a
 * small visual where one slot is a large share of the card.
 */
export function syncPointSelection(
  local: Record<string, number[]>,
  selections: Array<{ kind: string; visual: string; values?: string[] }>,
  localLabels?: Record<string, string[]>,
): Record<string, number[]> {
  const sel = selections.find((s) => s.kind === 'crossFilter')
  const source = sel?.visual
  if (!source || !local[source]?.length) return {}
  const labels = localLabels?.[source]
  if (labels?.length && sel.values?.length) {
    // A multi-field point reports joined values ("Camping, Online"):
    // match by component, or the correct highlight cleared itself.
    const want = new Set(sel.values.flatMap((v) => v.split(', ').map((part) => part.trim().toLowerCase())))
    // A shrunk multi-select (fidelity Ctrl-remove, undo) keeps the
    // datums still selected lit; clearing all of them left the
    // remaining selection filtered with no highlight. A selection
    // that moved to a different datum keeps none.
    const kept = local[source].filter((_, i) => labels[i] !== undefined && want.has(labels[i].trim().toLowerCase()))
    return kept.length ? { [source]: kept } : {}
  }
  return { [source]: local[source] }
}

/**
 * Well specs to draw NOW for `visualType`: the backend catalog answer
 * when it is for this type, else the mirrored fallback. Gating the rows
 * on specs loaded in an effect blanked every bound field for a frame
 * whenever the selected visual's type changed (bind, change type,
 * undo): the binding looked lost until the effect landed.
 */
export function wellSpecsFor(
  visualType: string,
  backendType: string | null,
  backendSpecs: WellMetadata[],
): WellMetadata[] {
  if (backendType === visualType && backendSpecs.length > 0) return backendSpecs
  return fallbackWellSpecs(visualType)
}

/** A rendered visual layer, structurally (ReportCanvas `rendered.visuals`). */
export interface RenderedLayer {
  name: string
  rect: VisualRect | null
  hidden: boolean
  visualType: string
  title: string | null
  sortChanged?: boolean
}

/** A page visual from the document views, structurally. */
export interface PageLayer {
  name: string
  position: VisualRect
  hidden: boolean
  isGroup: boolean
  /** Group container name; grouped positions are group-relative. */
  parentGroup?: string | null
  visualType: string
  title: string | null
}

/**
 * The animated layers to show while a repaint is in flight, atomically:
 * rendered visuals the page no longer has (deleted, undone bind) leave
 * at once, and page visuals the shown render predates (undo of a
 * delete, a just-bound visual) appear at once from the document rect
 * instead of leaving a blank spot until the new render lands. Focus
 * mode keeps exactly the rendered set (the page's other visuals must
 * not reappear over it).
 */
/**
 * The render that may paint for the page on screen, or `null`. A page
 * switch leaves the previous page's render in state until the load
 * effect clears it; painting from it for that frame showed the old
 * page's visuals (stale frame) over the new page. The template reads
 * through this gate, so a render of another page never paints at all.
 */
export function shownRender<T extends { report: string; page: string }>(
  rendered: T | null,
  reportName: string,
  pageName: string,
): T | null {
  return rendered && rendered.report === reportName && rendered.page === pageName ? rendered : null
}

/**
 * Placeholder rects for the first paint of a page, from the document
 * views (known synchronously, before the first backend render lands):
 * one per visible top-level visual, so a reload shows the page's shape
 * loading instead of a blank white page that the render then flashes
 * over. Group children are skipped (their positions are group-relative,
 * as in `canvasLayers`); the group container itself stands in.
 */
export function firstPaintPlaceholders(pageVisuals: PageLayer[]): Array<{ name: string; rect: VisualRect }> {
  return pageVisuals
    .filter((v) => !v.hidden && !v.parentGroup && v.position.width > 0 && v.position.height > 0)
    .map((v) => ({ name: v.name, rect: { ...v.position } }))
}

export function canvasLayers(
  rendered: RenderedLayer[],
  pageVisuals: PageLayer[],
  focus: boolean,
): RenderedLayer[] {
  const pageByName = new Map(pageVisuals.map((v) => [v.name, v]))
  const layers = rendered
    .filter((v) => {
      if (!v.rect || v.hidden) return false
      const dto = pageByName.get(v.name)
      // A visual just hidden (or deleted) leaves at once: its
      // animated layer otherwise sat over the fidelity page with
      // the old title/background until the repaint landed.
      if (dto) return !dto.hidden
      return v.name.endsWith('~table')
    })
    .map((v) => {
      const dto = pageByName.get(v.name)
      if (!dto) return v
      // The document is newer than the shown render: a rename or
      // type change names the layer (chart title, a11y label) at
      // once, not when the repaint lands. The rendered rect stays:
      // focus mode and group children position from the render.
      // A null dto title keeps the rendered automatic title.
      return {
        ...v,
        title: dto.title ?? v.title,
        visualType: dto.visualType,
      }
    })
  if (focus) return layers
  const shown = new Set(layers.map((v) => v.name))
  for (const v of pageVisuals) {
    if (shown.has(v.name) || v.hidden || v.isGroup || v.parentGroup) continue
    if (v.position.width <= 0 || v.position.height <= 0) continue
    layers.push({
      name: v.name,
      rect: { ...v.position },
      hidden: false,
      visualType: v.visualType,
      title: v.title,
      sortChanged: false,
    })
  }
  return layers
}

/**
 * Whether page chrome (keyboard focus targets, empty-visual
 * placeholders, the selection outline) may show for `name`. In focus
 * mode every other visual is hidden by the render, but chrome built
 * from the page's visuals fell back to their original rectangles and
 * painted focus outlines / placeholders / resize handles over the
 * focused visual — and Tab could select and move a hidden visual.
 */
export function chromeVisible(name: string, focusVisual: string | null | undefined): boolean {
  return !focusVisual || name === focusVisual
}

/**
 * Scale for canvas chrome controls (visual header, slicer eraser/Apply,
 * Back to report) at a page zoom. Positions are zoom-scaled page units
 * but the controls were fixed CSS px, so at 60% zoom the header spilled
 * past the visual's right edge and at 200% it shrank into the corner.
 * Clamped so targets stay usable at both ends.
 */
export function chromeScale(zoom: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) return 1
  return Math.max(0.72, Math.min(1.8, zoom))
}

/**
 * What a visual shows after a data fetch: the new value when ready,
 * else the previous true value. An empty/error/transient fetch during
 * bind, delete, clear or sort must not blank the chart or swap in a
 * "No data" placeholder; the next generation retries.
 */
export function shownAfterFetch<T>(
  current: T | null,
  outcome: { kind: 'ready'; value: T } | { kind: 'empty' | 'error' },
): T | null {
  return outcome.kind === 'ready' ? outcome.value : current
}

/** Identity of the canvas state (selections, effective filters): the
 * DOCUMENT id plus the report and page NAMES. Object ids can change
 * across an edit/undo or a reload of the same page; keying the clear
 * on ids wiped the saved selections and filters the Filters pane was
 * showing. Names alone leaked across documents: two files both have a
 * "Report"/"Page1" (or Sales/Date pages), so the previous document's
 * selections stayed in the Filters pane of the next one. */
export function canvasStateKey(
  reportName: string | null,
  pageName: string | null,
  docId: string | null = null,
): string | null {
  return reportName && pageName ? `${docId ?? ''}\0${reportName}\0${pageName}` : null
}

/** A canvas render belongs to the document on screen: a render of the
 * previous document that lands after a new one opened (same report and
 * page names) must not paint its selections into the new document. */
export function canvasRenderIsCurrent(
  dto: { docId: string; report: string; page: string },
  docId: string | null | undefined,
  reportName: string | null | undefined,
  pageName: string | null | undefined,
): boolean {
  return !!docId && dto.docId === docId && dto.report === reportName && dto.page === pageName
}

/** Whether moving from `previous` to `next` canvas state drops it. */
export function shouldClearCanvasState(previous: string | null, next: string | null): boolean {
  return previous !== next
}

/** Identity of the page-filters read: document plus report/page ids.
 * Object ids repeat across documents (every blank report has report
 * and page ids in the same small range), so an effect keyed only on
 * them did not re-run when the document changed under identical ids
 * and names — the previous document's filters stayed on screen. */
export function filterStateKey(
  docId: string | null | undefined,
  reportId: number | null | undefined,
  pageId: number | null | undefined,
): string {
  return `${docId ?? ''}\0${reportId ?? ''}\0${pageId ?? ''}`
}

/** Id of the item named `name` (ids change across edits; names do not). */
export function idByName(items: Array<{ id: number; name: string }>, name: string | null): number | null {
  return name ? (items.find((i) => i.name === name)?.id ?? null) : null
}

/** Data status for display: unknown until the first table-status answer
 * for this document lands, so a reload never claims "No data loaded"
 * over data that is already there. */
export type DataLoadState = 'unknown' | 'loading' | 'loaded' | 'empty'
export function dataLoadState(known: boolean, anyLoaded: boolean, refreshing: boolean): DataLoadState {
  if (anyLoaded) return 'loaded'
  if (refreshing) return 'loading'
  return known ? 'empty' : 'unknown'
}

/** Report/page/visual the user was on, restored after a page reload. */
export interface ViewRestore {
  report: string
  page: string
  visual: string | null
}

/**
 * Storage key of a document's view-restore entry. Published and
 * file-backed documents keep the legacy slug/path key, so a reload
 * lands on the page it was left on. A bare-name document (`Untitled`)
 * is keyed by its session identity instead: the bare name is shared
 * by every blank report, so one blank's page/visual restore leaked
 * into the next, and docIds alone repeat after a server restart.
 */
export function viewRestoreStorageKey(input: {
  publishedSlug: string | null
  path: string
  docId: string | number
  sessionToken?: string | null
}): string {
  if (input.publishedSlug) return `powerbin.view.${input.publishedSlug}`
  if (/[/\\]/.test(input.path)) return `powerbin.view.${input.path}`
  return input.sessionToken
    ? `powerbin.view.session:${input.sessionToken}:${input.docId}`
    : `powerbin.view.session:${input.docId}`
}

export function parseViewRestore(json: string | null): ViewRestore | null {
  if (!json) return null
  try {
    const value = JSON.parse(json) as Partial<ViewRestore>
    if (typeof value.report !== 'string' || typeof value.page !== 'string') return null
    return {
      report: value.report,
      page: value.page,
      visual: typeof value.visual === 'string' ? value.visual : null,
    }
  } catch {
    return null
  }
}

/** Ids for a restore point in the reopened document, by name; `null`
 * when the report or page no longer exists (fall back to the start
 * page), a missing visual just restores without a selection. */
export function resolveViewRestore(
  restore: ViewRestore | null,
  reports: Array<{
    id: number
    name: string
    pages: Array<{ id: number; name: string; visuals: Array<{ id: number; name: string }> }>
  }>,
): { reportId: number; pageId: number; visualId: number | null } | null {
  if (!restore) return null
  const report = reports.find((r) => r.name === restore.report)
  const page = report?.pages.find((p) => p.name === restore.page)
  if (!report || !page) return null
  return { reportId: report.id, pageId: page.id, visualId: idByName(page.visuals, restore.visual) }
}
