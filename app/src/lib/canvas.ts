// Helpers of the interactive report canvas (ReportCanvas.svelte): safe insertion of the
// backend's SVG, hit ids and hit-testing in page coordinates.

import type { CanvasInteractionOut as CanvasInteractionDto, HitRegionOut as HitRegionDto, RectOut as RectDto } from './ops.gen.ts'

/** Elements never inserted (the renderer does not emit them; defence in depth). */
const FORBIDDEN = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'style', 'a', 'animate', 'set', 'animatemotion', 'animatetransform', 'handler', 'listener'])

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Parses an SVG document produced by the Rust renderer and returns a sanitized element for the
 * current document: no scripts, foreign content, styles, links, animations or event handler
 * attributes, `href`s only to `data:image/…` or local `#ids`, and every `id` prefixed with
 * `prefix` (with the `url(#…)` / `#…` references rewritten) so several SVGs can live in one
 * document without clip-path clashes. `null` if the text is not a well-formed SVG.
 */
export function sanitizeSvg(text: string, prefix: string): SVGSVGElement | null {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = parsed.documentElement
  if (!root || root.namespaceURI !== SVG_NS || root.localName !== 'svg' || parsed.getElementsByTagName('parsererror').length > 0) return null
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      if (FORBIDDEN.has(child.localName.toLowerCase()) || child.namespaceURI !== SVG_NS) child.remove()
      else walk(child)
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if (name === 'href' || name === 'xlink:href') {
        if (value.startsWith('#')) el.setAttribute(attr.name, `#${prefix}${value.slice(1)}`)
        else if (!/^data:image\/(png|jpeg|gif|webp|bmp|svg\+xml);/i.test(value)) el.removeAttribute(attr.name)
      } else if (name === 'id') {
        el.setAttribute('id', `${prefix}${value}`)
      } else if (name === 'style') {
        if (/url\s*\(|expression|javascript:/i.test(value)) el.removeAttribute(attr.name)
      } else if (value.includes('url(')) {
        // clip-path, fill, mask, filter, …: local references only.
        const local = value.replace(/url\(\s*#([^)\s]+)\s*\)/g, (_, id: string) => `url(#${prefix}${id})`)
        if (/url\(\s*[^#\s]/.test(local)) el.removeAttribute(attr.name)
        else el.setAttribute(attr.name, local)
      }
    }
  }
  walk(root)
  return document.importNode(root, true) as unknown as SVGSVGElement
}

export type HitKind = 'visual' | 'dataPoint' | 'legend' | 'slicerItem' | 'button' | 'navItem'

export interface Hit {
  id: string
  visual: string
  kind: HitKind
  series?: number
  index?: number
}

/** Inverse of the Rust `HitId::encode` (`<visual>|dataPoint|<series>|<index>`, …). */
export function parseHit(id: string): Hit | null {
  const parts = id.split('|')
  const visual = (parts[0] ?? '').replace(/%7C/gi, '|').replace(/%25/g, '%')
  switch (parts[1]) {
    case 'visual':
    case 'button':
      return parts.length === 2 ? { id, visual, kind: parts[1] } : null
    case 'slicerItem':
    case 'navItem':
      return parts.length === 3 ? { id, visual, kind: parts[1], index: Number(parts[2]) } : null
    case 'legend':
      return parts.length === 3 ? { id, visual, kind: 'legend', series: Number(parts[2]) } : null
    case 'dataPoint':
      return parts.length === 4 ? { id, visual, kind: 'dataPoint', series: Number(parts[2]), index: Number(parts[3]) } : null
    default:
      return null
  }
}

export function contains(r: RectDto | null | undefined, x: number, y: number): r is RectDto {
  return !!r && x >= r.x && y >= r.y && x <= r.x + r.width && y <= r.y + r.height
}

/** The topmost hit region at (`x`, `y`) (regions are in paint order). */
export function regionAt(regions: HitRegionDto[], x: number, y: number, kinds?: HitKind[]): Hit | null {
  for (let i = regions.length - 1; i >= 0; i--) {
    const r = regions[i]
    if (!contains(r.rect, x, y)) continue
    const hit = parseHit(r.id)
    if (hit && (!kinds || kinds.includes(hit.kind))) return hit
  }
  return null
}

/**
 * The data point of `visual` whose drawn box contains (`x`, `y`), for
 * clicks that landed on paint above the datum — its data label, axis
 * label or value text. Those texts sit in the visual's own hit group,
 * so the click resolved to `visual` and only selected the visual: no
 * cross-filter, although the pointer was on the bar. The smallest
 * containing datum wins (a slice inside a larger series box).
 */
export function dataPointHitAt(
  candidates: Array<{ id: string; rect: { x: number; y: number; width: number; height: number } }>,
  visual: string,
  x: number,
  y: number,
): Hit | null {
  let best: Hit | null = null
  let bestArea = Infinity
  for (const c of candidates) {
    if (c.rect.width <= 0 || c.rect.height <= 0) continue
    if (x < c.rect.x || y < c.rect.y || x > c.rect.x + c.rect.width || y > c.rect.y + c.rect.height) continue
    const hit = parseHit(c.id)
    if (!hit || hit.kind !== 'dataPoint' || hit.visual !== visual) continue
    const area = c.rect.width * c.rect.height
    if (area < bestArea) {
      best = hit
      bestArea = area
    }
  }
  return best
}

/** The scrollable area under (`x`, `y`): an open popup first, then lists and grids. */
export function scrollableAt(interactions: CanvasInteractionDto[], x: number, y: number): CanvasInteractionDto | null {
  const open = interactions.find((i) => i.dropdownOpen && contains(i.popup, x, y))
  if (open) return open.scroll ? open : null
  for (let i = interactions.length - 1; i >= 0; i--) {
    const it = interactions[i]
    if (!it.scroll || (it.scroll.maxX <= 0 && it.scroll.maxY <= 0)) continue
    if (it.slicerMode === 'dropdown') continue
    if (contains(it.scroll.viewport, x, y)) return it
  }
  return null
}

/** Wheel delta in CSS pixels (line / page modes converted). */
export function wheelPixels(event: WheelEvent): { dx: number; dy: number } {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1
  // Shift + wheel scrolls horizontally, as in browsers.
  const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX
  const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY
  return { dx: dx * unit, dy: dy * unit }
}

/**
 * The slicer dropdowns the reader intends to keep open. The backend owns the
 * popup state, but a render that lands while another request is in flight
 * (Updating…, an autosave reload, a data refresh) can carry the popup closed
 * even though the reader never closed it; the canvas reconciles such a render
 * back open instead of letting the dropdown vanish under the reader. Intent
 * changes only on explicit reader actions: the dropdown button toggles it, an
 * item click keeps it, and Esc / a click outside the slicer clears it.
 */
export type DropdownIntent = ReadonlySet<string>

/** Intent after clicking `hit` (`null`: empty canvas), given what is open now. */
export function dropdownIntentAfterClick(intent: DropdownIntent, hit: Hit | null, openNow: DropdownIntent): Set<string> {
  if (!hit) return new Set()
  if (hit.kind === 'button') {
    // Toggle against the reader's intent first: a first click whose render
    // has not landed yet still counts as opening, so a second click during
    // Updating… is the reader closing it, never a lost first click.
    const next = new Set<string>()
    if (!intent.has(hit.visual) && !openNow.has(hit.visual)) next.add(hit.visual)
    return next
  }
  if (hit.kind === 'slicerItem') return new Set([hit.visual])
  // Any other visual's click closes the open dropdowns (Power BI behaviour).
  return new Set()
}

/**
 * Intended-open dropdowns a render shows closed: the canvas reopens exactly
 * these (one toggle each, serialized behind other canvas clicks). A visual
 * the render no longer lists as a dropdown slicer is dropped, not reopened.
 * A visual whose reopen toggle is already queued or in flight is not planned
 * again: two renders landing closed during one Updating… used to enqueue two
 * toggles, and the second one closed the dropdown the first had just opened.
 */
export function dropdownsToReopen(
  intent: DropdownIntent,
  interactions: Array<{ visual: string; dropdownOpen: boolean; slicerMode?: string | null }>,
  inFlight: ReadonlySet<string> = new Set(),
): string[] {
  return [...intent].filter((visual) => !inFlight.has(visual) && shouldReopenDropdown(intent, interactions, visual))
}

/**
 * Whether the queued reopen toggle for `visual` may still fire when its turn
 * comes: the reader still wants it open and the newest render still shows it
 * closed. Checking only the intent at execution time toggled an already
 * reopened dropdown shut again.
 */
/** Consecutive reopen toggles that may land still closed before the
 * canvas stops retrying (a backend that keeps refusing must not loop
 * renders forever). An explicit reader click resets the count. */
export const MAX_DROPDOWN_REOPEN_FAILURES = 3

export function canReopenDropdown(failures: number): boolean {
  return failures < MAX_DROPDOWN_REOPEN_FAILURES
}

export function shouldReopenDropdown(
  intent: DropdownIntent,
  interactions: Array<{ visual: string; dropdownOpen: boolean; slicerMode?: string | null }>,
  visual: string,
): boolean {
  if (!intent.has(visual)) return false
  const it = interactions.find((i) => i.visual === visual)
  return !!it && !it.dropdownOpen && (it.slicerMode == null || it.slicerMode === 'dropdown')
}

/**
 * A dropdown slicer's background/header click as its dropdown button:
 * the whole card is the trigger, so the first click in the editor
 * selects the slicer AND opens the dropdown (before, a header/padding
 * click resolved to `visual`, only selected, and the dropdown opened
 * only on a second click aimed at the box). A second background click
 * toggles it closed, like the button. Other modes and visuals keep
 * their own hit: list/tile items, range/relative controls and chart
 * backgrounds are unchanged.
 */
export function dropdownToggleHit(hit: Hit | null, slicerMode: string | null | undefined): Hit | null {
  if (!hit || hit.kind !== 'visual' || slicerMode !== 'dropdown') return null
  const id = hit.id.endsWith('|visual')
    ? `${hit.id.slice(0, -'|visual'.length)}|button`
    : `${hit.visual.replace(/%/g, '%25').replace(/\|/g, '%7C')}|button`
  return { id, visual: hit.visual, kind: 'button' }
}

/** A rendered visual's container rectangle, in page (paint) order. */
export interface VisualRectLike {
  name: string
  visualType?: string
  rect: RectDto | null
  hidden: boolean
}

/**
 * The topmost visual container at (`x`, `y`) in paint order (back to
 * front): the last containing rectangle is the one the reader sees on
 * top. Group containers are skipped (their children paint above
 * them). DOM hit-testing cannot answer this in the editor: animated
 * chart layers are opaque and take pointer events over the fidelity
 * SVG, so a chart painted *below* a slicer still swallowed the
 * slicer's card clicks whenever their rectangles overlapped.
 *
 * Paint order comes from `hitRegions`, never from `visuals`: the
 * render DTO lists visuals in *page* (document) order, while the
 * scene — and therefore its hit regions — is in z paint order. A
 * slicer raised above a chart but earlier in the document resolved
 * as below it, so its first editor click only selected (or fell
 * through to the chart datum) while the read-only sample, whose
 * slicers happen to sit late in document order, opened at once.
 * Without regions the list order is the fallback.
 */
export function topmostVisualAt(
  visuals: VisualRectLike[],
  x: number,
  y: number,
  hitRegions: HitRegionDto[] = [],
): VisualRectLike | null {
  const paint = new Map<string, number>()
  hitRegions.forEach((r, i) => {
    const hit = parseHit(r.id)
    if (hit?.kind === 'visual') paint.set(hit.visual, i)
  })
  let top: VisualRectLike | null = null
  let topKey = -Infinity
  visuals.forEach((v, i) => {
    if (v.hidden || v.visualType === 'group' || !contains(v.rect, x, y)) return
    // Paint index decides; document order only breaks ties (and is
    // the whole key when no regions were supplied).
    const key = paint.size ? (paint.get(v.name) ?? -1) * (visuals.length + 1) + i : i
    if (key > topKey) {
      topKey = key
      top = v
    }
  })
  return top
}

/**
 * The dropdown toggle for a click at (`x`, `y`), by geometry: when
 * the topmost visual container there is a dropdown slicer, its whole
 * card is the trigger — even when the DOM target was an animated
 * chart layer or a fidelity datum painted below the card, and even
 * when other visuals' rectangles share the point below it. A visual
 * painted above the slicer keeps the click (it is what the reader
 * sees), as do list/tile/range/relative slicers.
 */
export function dropdownCardToggleHit(
  visuals: VisualRectLike[],
  interactions: Array<{ visual: string; slicerMode?: string | null }>,
  x: number,
  y: number,
  hitRegions: HitRegionDto[] = [],
): Hit | null {
  const top = topmostVisualAt(visuals, x, y, hitRegions)
  if (!top) return null
  const mode = interactions.find((i) => i.visual === top.name)?.slicerMode
  return dropdownToggleHit({ id: '', visual: top.name, kind: 'visual' }, mode)
}

/**
 * The hit for a click at (`x`, `y`) when the topmost visual there is
 * a slicer of any mode: the click is the slicer's, resolved by
 * geometry, even when the DOM target was an animated chart layer
 * painted below the card. A button/item region of that slicer at the
 * point is the exact control (dropdown box, list/tile item); a
 * dropdown card's background toggles like its button; any other
 * slicer background is its `visual` hit (select in the editor, never
 * the chart datum below cross-filtering, never an outside click
 * closing an open dropdown). `null` when the topmost visual is not a
 * slicer — charts and shapes painted above keep their click.
 */
export function slicerCardHitAt(
  visuals: VisualRectLike[],
  interactions: Array<{ visual: string; slicerMode?: string | null }>,
  hitRegions: HitRegionDto[],
  x: number,
  y: number,
): Hit | null {
  const top = topmostVisualAt(visuals, x, y, hitRegions)
  if (!top) return null
  const mode = interactions.find((i) => i.visual === top.name)?.slicerMode
  if (!mode) return null
  for (let i = hitRegions.length - 1; i >= 0; i--) {
    if (!contains(hitRegions[i].rect, x, y)) continue
    const hit = parseHit(hitRegions[i].id)
    if (hit && hit.visual === top.name && (hit.kind === 'button' || hit.kind === 'slicerItem')) return hit
  }
  if (mode === 'dropdown') return dropdownToggleHit({ id: '', visual: top.name, kind: 'visual' }, mode)
  const id = `${top.name.replace(/%/g, '%25').replace(/\|/g, '%7C')}|visual`
  return { id, visual: top.name, kind: 'visual' }
}

/**
 * A click inside an open dropdown popup, by geometry: the popup
 * rectangle (and its overlay hit regions) sit above every visual, so
 * a click there belongs to the popup even when the DOM target fell
 * through its padding/search/scrollbar paint to an animated chart
 * below (the December bar cross-filtered instead of the slicer item
 * being picked). `hit` is the item row, or `null` for popup
 * background — which the canvas swallows, keeping the popup open,
 * instead of closing it as an outside click.
 */
export function popupClickAt(
  interactions: Array<{
    visual: string
    slicerMode?: string | null
    dropdownOpen: boolean
    popup: RectDto | null
  }>,
  overlayRegions: HitRegionDto[],
  x: number,
  y: number,
): { visual: string; hit: Hit | null } | null {
  const item = regionAt(overlayRegions, x, y, ['slicerItem'])
  const open = interactions.filter((i) => i.dropdownOpen && i.slicerMode === 'dropdown')
  if (item && open.some((i) => i.visual === item.visual)) return { visual: item.visual, hit: item }
  const owner = open.find((i) => contains(i.popup, x, y))
  return owner ? { visual: owner.visual, hit: null } : null
}

/**
 * Editor click gate: a data point or legend click cross-filters on the
 * first click, in the editor as in view mode (the click also selects
 * the visual); re-clicking the point, Esc or clicking empty canvas
 * clears it. Title/background clicks only select, empty-canvas clicks
 * only deselect (the canvas clears an active cross-filter itself).
 * Slicer items, action buttons and navigators are controls and act on
 * the first click; a dropdown slicer's background reaches this gate
 * already mapped to its button hit (`dropdownToggleHit`).
 */
export function editorClickAction(
  canEdit: boolean,
  selectedName: string | null,
  hit: Hit | null,
): 'select-only' | 'interact' {
  void selectedName
  if (!canEdit) return 'interact'
  if (!hit) return 'select-only'
  if (hit.kind === 'visual') return 'select-only'
  return 'interact'
}
