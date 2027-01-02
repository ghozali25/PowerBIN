/// <reference types="vite/client" />
// Shell types shared by the title bar, ribbon, panes and views.

import type { IconName } from './icons.js'
import type { ReportThemeDto } from './bindings.js'

export { paneResetKey, resetPaneScroll, type PaneScope, type ScrollableLike } from './paneScroll.ts'

/**
 * Which ribbon groups collapse into a dropdown button at this body
 * width, from the right. A group no wider than its compact button
 * is never compacted: collapsing it would widen the ribbon (a
 * one-button group at 50px became the 74px compact button, pushing
 * the groups after it further past the clipped right edge), and
 * `keep` groups stay directly clickable however narrow it gets.
 */
export function ribbonCompactGroups(
  groups: readonly { id: string; natural: number }[],
  bodyWidth: number,
  opts: { compactWidth?: number; reserved?: number; keep?: readonly string[] } = {},
): Set<string> {
  const compactWidth = opts.compactWidth ?? 74
  const reserved = opts.reserved ?? 44
  const keep = new Set(opts.keep ?? [])
  const set = new Set<string>()
  if (bodyWidth <= 0) return set
  let total = groups.reduce((sum, g) => sum + g.natural, 0)
  for (let i = groups.length - 1; i >= 0 && total > bodyWidth - reserved; i--) {
    const g = groups[i]
    if (keep.has(g.id) || !(g.natural > compactWidth)) continue
    total += compactWidth - g.natural
    set.add(g.id)
  }
  return set
}

/**
 * Minimal ribbon tab-strip scroll that reveals the selected tab.
 * Contextual tabs pushed the selected one past the right edge at
 * narrow widths, where the strip clipped it with no way to see
 * which tab was active. A tab wider than the strip left-aligns.
 */
export function ribbonTabScrollLeft(opts: {
  scrollLeft: number
  clientWidth: number
  tabLeft: number
  tabWidth: number
}): number {
  const margin = 8
  const left = Math.max(0, opts.tabLeft - margin)
  if (opts.tabLeft - margin < opts.scrollLeft) return left
  const right = opts.tabLeft + opts.tabWidth + margin
  if (right > opts.scrollLeft + opts.clientWidth)
    return opts.tabWidth + 2 * margin > opts.clientWidth ? left : Math.max(0, right - opts.clientWidth)
  return opts.scrollLeft
}

/**
 * Indent for a nested pane row, capped: uncapped, a visual nested
 * 16 groups deep indented 264px into a 252px (shrunk: 120px) pane,
 * so its name ellipsised to nothing and the visibility eye was
 * clipped off the right edge. Depth past the cap still reads from
 * row order; the row itself stays usable.
 */
export function paneIndentPx(depth: number, base = 8, step = 16, maxDepth = 6): number {
  const d = Number.isFinite(depth) ? Math.min(Math.max(depth, 0), maxDepth) : 0
  return base + d * step
}

/** The five Desktop views of the left rail, in Desktop order. */
export type ViewId = 'report' | 'table' | 'model' | 'dax' | 'tmdl'

/** View → Page view, plus a custom zoom from the status bar slider. */
export type ZoomMode = 'fitPage' | 'fitWidth' | 'actual' | 'custom'

/** A zoom the user picked: the Page view mode, plus the percent a
 *  custom zoom uses. */
export interface ZoomChoice {
  mode: ZoomMode
  percent: number
}

/** A document with no saved zoom choice opens at Actual size (100%),
 *  never fitted to the window: the page's saved `displayOption`
 *  (usually FitToPage) shrank a 1280px page to ~51% in a typical
 *  canvas, which reads as a broken, half-size report. Fit stays one
 *  click away (View → Page view, the status bar fit button). */
export const DEFAULT_ZOOM_CHOICE: ZoomChoice = { mode: 'actual', percent: 100 }

/**
 * Effective report-canvas scale for a Page view mode. `actual` is
 * always 1 (100%): a 1280x720 page in a smaller canvas overflows and
 * the surround scrolls to every edge — it is never shrunk to fit and
 * never clipped unreachable. Only the explicit fit modes scale the
 * page into the viewport (the saved `displayOption`, usually
 * FitToPage, is a Power BI page-view preference, not a zoom the
 * document may impose over the user's 100% default).
 */
export function reportZoomScale(opts: {
  mode: ZoomMode
  percent: number
  viewportWidth: number
  viewportHeight: number
  pageWidth: number
  pageHeight: number
  mobile?: boolean
}): number {
  const { mode, percent, viewportWidth, viewportHeight, pageWidth, pageHeight, mobile } = opts
  if (pageWidth <= 0 || pageHeight <= 0) return 1
  const pad = 24
  // Reserve the 12px scrollbar on both axes in fit modes: a page that
  // exactly fits the measured viewport grows a scrollbar on the other
  // axis, which then covers/clips the bottom visual row.
  const bar = 12
  const w = Math.max(50, (mobile ? Math.min(viewportWidth, 420 + 2 * pad) : viewportWidth) - 2 * pad - bar)
  const h = Math.max(50, viewportHeight - 2 * pad - bar)
  switch (mode) {
    case 'fitPage':
      return Math.max(0.1, Math.min(w / pageWidth, h / pageHeight))
    case 'fitWidth':
      return Math.max(0.1, w / pageWidth)
    case 'actual':
      return 1
    case 'custom':
      return Math.max(0.1, percent / 100)
  }
}

/** Which canvas edges still hide page content behind the surround's
 * scroll viewport. At Actual size (100%) a 1280px page overflows a
 * typical editor canvas; with overlay/thin scrollbars the cut edge
 * read as a clipped page instead of a scrollable one, so the editor
 * fades every edge that still has content beyond it. */
export function canvasEdgeState(opts: {
  scrollLeft: number
  scrollTop: number
  clientWidth: number
  clientHeight: number
  scrollWidth: number
  scrollHeight: number
}): { left: boolean; right: boolean; top: boolean; bottom: boolean } {
  const eps = 2
  return {
    left: opts.scrollLeft > eps,
    right: opts.scrollLeft + opts.clientWidth < opts.scrollWidth - eps,
    top: opts.scrollTop > eps,
    bottom: opts.scrollTop + opts.clientHeight < opts.scrollHeight - eps,
  }
}

/** Minimal surround scroll that reveals a page-space rectangle (the
 * selected visual) at the current zoom, or null when it is already
 * fully visible. Selecting a visual near the page's right/bottom
 * edge (pane, tab order) left its outline and resize handles
 * clipped outside the 100% canvas until a manual scroll. */
export function revealScroll(opts: {
  rect: { x: number; y: number; width: number; height: number }
  zoom: number
  pad: number
  scrollLeft: number
  scrollTop: number
  clientWidth: number
  clientHeight: number
}): { scrollLeft: number; scrollTop: number } | null {
  const { rect, zoom, pad, clientWidth, clientHeight } = opts
  const left = pad + rect.x * zoom
  const top = pad + rect.y * zoom
  const right = left + rect.width * zoom
  const bottom = top + rect.height * zoom
  const margin = 12
  let { scrollLeft, scrollTop } = opts
  if (left - margin < scrollLeft) scrollLeft = Math.max(0, left - margin)
  else if (right + margin > scrollLeft + clientWidth)
    scrollLeft = Math.max(0, Math.min(left - margin, right + margin - clientWidth))
  if (top - margin < scrollTop) scrollTop = Math.max(0, top - margin)
  else if (bottom + margin > scrollTop + clientHeight)
    scrollTop = Math.max(0, Math.min(top - margin, bottom + margin - clientHeight))
  return scrollLeft === opts.scrollLeft && scrollTop === opts.scrollTop
    ? null
    : { scrollLeft, scrollTop }
}

const ZOOM_MODES: ZoomMode[] = ['fitPage', 'fitWidth', 'actual', 'custom']

/** The saved zoom choice for a document, or `null` when none was saved
 *  (or the saved value is not a choice this build understands). The
 *  percent is clamped to the status bar slider's range. */
export function parseZoomChoice(json: string | null): ZoomChoice | null {
  if (!json) return null
  try {
    const value = JSON.parse(json) as Partial<ZoomChoice>
    if (!value.mode || !ZOOM_MODES.includes(value.mode)) return null
    const percent = typeof value.percent === 'number' && Number.isFinite(value.percent)
      ? Math.max(10, Math.min(400, value.percent))
      : 100
    return { mode: value.mode, percent }
  } catch {
    return null
  }
}

/** The zoom a document opens with: the user's saved choice for it when
 *  there is one, else Actual size (100%). New, opened and reloaded
 *  documents all go through here. */
export function zoomChoiceForDocument(savedJson: string | null): ZoomChoice {
  return parseZoomChoice(savedJson) ?? { ...DEFAULT_ZOOM_CHOICE }
}

/** Storage key for a document's saved zoom choice, scoped like the
 *  view restore (`publishedSlug ?? path`). `null` for a new, unsaved
 *  document: its path is the bare name (`Untitled`), shared by every
 *  new document, so a choice saved under it would leak into the next
 *  blank report instead of that report opening at 100%. */
export function zoomStorageKey(scope: string, kind: 'slug' | 'path' = 'path'): string | null {
  if (!scope) return null
  if (kind === 'path' && !/[\\/]/.test(scope) && !scope.includes('.')) return null
  return `powerbin.zoom.${scope}`
}

/** Tooltip of every command PowerBIN does not implement. */
export const NOT_AVAILABLE = 'Not available in PowerBIN (yet)'

export interface MenuItem {
  label: string
  icon?: IconName
  /** Default `true`. */
  enabled?: boolean
  title?: string
  checked?: boolean
  /** Why this item cannot run; shown when it is clicked anyway. */
  unavailable?: string
  /** A non-clickable section title. */
  header?: boolean
  /** A separator line (other fields ignored). */
  separator?: boolean
  onclick?: () => void
}

export interface RibbonButton {
  kind: 'button'
  id: string
  label: string
  icon: IconName
  /** Large: 32px icon over a two-line label; small: 16px icon left of the label. */
  size: 'large' | 'small'
  enabled: boolean
  title?: string
  /** Toggle buttons (Show panes, Page view) show their state. */
  pressed?: boolean
  /** A small button that shows only its icon (Formatting's $ % , .00): the label is its name and tooltip. */
  iconOnly?: boolean
  onclick?: () => void
  /** Why this button cannot run; shown when it is clicked anyway. */
  unavailable?: string
  /** Dropdown items: the button opens a menu (`split`: only the arrow does). */
  menu?: MenuItem[]
  split?: boolean
}

/** Up to three small buttons stacked vertically (Clipboard: Cut / Copy / Format painter), or side by side (`row`). */
export interface RibbonStack {
  kind: 'stack'
  id: string
  items: RibbonButton[]
  /** One row of (icon-only) buttons, as Desktop's Formatting group under the Format list. */
  row?: boolean
}

/** Read-only property box of the contextual tabs (Name, Format, Data type, …). */
export interface RibbonField {
  kind: 'field'
  id: string
  label: string
  value: string
  icon?: IconName
  width?: number
  title?: string
  /** An editable list (e.g. Measure tools → Home table): the choices; without them the field is read-only. */
  options?: { value: string; label: string }[]
  /** Applies a choice of `options`. */
  onchange?: (value: string) => void
  /** An editable text (e.g. Column tools → Name): Enter or leaving the field applies it, Esc restores it. */
  oncommit?: (value: string) => void
}

/** Design → Themes gallery (read-only: the report's theme is highlighted). */
export interface RibbonThemes {
  kind: 'themes'
  id: string
  theme: ReportThemeDto | null
}

export type RibbonControl = RibbonButton | RibbonStack | RibbonField | RibbonThemes

export interface RibbonGroup {
  id: string
  label: string
  controls: RibbonControl[]
}

export interface RibbonTab {
  id: string
  label: string
  groups: RibbonGroup[]
  /** Contextual tab (Table tools, Column tools, Measure tools): shown in the accent color. */
  contextual?: boolean
}

/** A large or small ribbon button. Disabled buttons get the "not available" tooltip. */
export function button(
  id: string,
  label: string,
  icon: IconName,
  options: Partial<Omit<RibbonButton, 'kind' | 'id' | 'label' | 'icon'>> = {},
): RibbonButton {
  const enabled = options.enabled ?? false
  return {
    kind: 'button',
    id,
    label,
    icon,
    size: options.size ?? 'large',
    enabled,
    title: options.title ?? (enabled ? undefined : NOT_AVAILABLE),
    pressed: options.pressed,
    iconOnly: options.iconOnly,
    onclick: options.onclick,
    unavailable: options.unavailable,
    menu: options.menu,
    split: options.split,
  }
}

/** A small button (for stacks). */
export function small(id: string, label: string, icon: IconName, options: Partial<Omit<RibbonButton, 'kind' | 'id' | 'label' | 'icon' | 'size'>> = {}): RibbonButton {
  return button(id, label, icon, { ...options, size: 'small' })
}

export function stack(id: string, ...items: RibbonButton[]): RibbonStack {
  return { kind: 'stack', id, items }
}

/** Small icon-only buttons side by side. */
export function row(id: string, ...items: RibbonButton[]): RibbonStack {
  return { kind: 'stack', id, items: items.map((b) => ({ ...b, iconOnly: true })), row: true }
}

export function field(id: string, label: string, value: string, options: Partial<Omit<RibbonField, 'kind' | 'id' | 'label' | 'value'>> = {}): RibbonField {
  return { kind: 'field', id, label, value, ...options }
}

export function group(id: string, label: string, ...controls: RibbonControl[]): RibbonGroup {
  return { id, label, controls }
}

/** Every button of a tab (stacks flattened), e.g. for the title bar command search. */
export function tabButtons(tab: RibbonTab): RibbonButton[] {
  return tab.groups.flatMap((g) => g.controls.flatMap((c) => (c.kind === 'button' ? [c] : c.kind === 'stack' ? c.items : [])))
}

