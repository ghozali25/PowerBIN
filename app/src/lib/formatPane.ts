// Pure helpers of the Format pane (components/panes/FormatPane.svelte): grouping the
// `report.visual.formatCatalog` properties into sections, search, dependent properties and
// the value an editor shows.

import type { FormatCatalogOut, FormatPropertyOut, JsonValue, ThemeColorOut } from './ops.gen.ts'

/** The `objects` entries the editable catalog of one visual covers. */
export interface FormatCoverage {
  /** `page|visual` the catalog was loaded for. */
  key: string
  /** `object.property` set without a selector. */
  plain: Set<string>
  /** `object.property` → the measure query refs (`{"metadata": …}` selectors) it edits. */
  perMeasure: Map<string, Set<string>>
}

/** The key of a visual for [`FormatCoverage.key`]. */
export const coverageKey = (page: string, visual: string): string => `${page}|${visual}`

/**
 * A value loaded for one visual, shown only while that visual is the
 * selected one: the Format pane kept the previous visual's catalog and
 * read-only cards on screen while the new visual's loaded, so a slicer
 * briefly wore the matrix's section labels (and its editors could be
 * clicked against the wrong visual). `null` while loading: the pane
 * shows its loading hint instead of the stale labels.
 */
export function valueForKey<T>(entry: { key: string; value: T } | null, key: string | null): T | null {
  return entry && key != null && entry.key === key ? entry.value : null
}

/** What the catalog of a supported visual covers (`null` for a type without a catalog). */
export function coverageOf(key: string, catalog: FormatCatalogOut): FormatCoverage | null {
  if (!catalog.supported) return null
  const plain = new Set<string>()
  const perMeasure = new Map<string, Set<string>>()
  for (const p of catalog.properties) {
    const id = `${p.object}.${p.property}`
    if (p.selector === 'none') {
      plain.add(id)
      continue
    }
    const refs = perMeasure.get(id) ?? new Set<string>()
    for (const s of p.series ?? []) {
      const ref = s.selector && typeof s.selector === 'object' && !Array.isArray(s.selector) ? s.selector.metadata : undefined
      if (typeof ref === 'string') refs.add(ref)
    }
    perMeasure.set(id, refs)
  }
  return { key, plain, perMeasure }
}

/** A read-only Format card (`FormatCardDto` of the app bindings), structurally. */
export interface ReadOnlyCard {
  name: string
  entries: { selector: string | null; properties: { tooltip: string | null }[] }[]
}

/** `true` when the editable catalog edits this entry property (raw name in `tooltip`). */
function covered(coverage: FormatCoverage, object: string, selector: string | null, property: string | null): boolean {
  if (property == null) return false
  const id = `${object}.${property}`
  if (selector == null) return coverage.plain.has(id)
  // Only a measure selector alone (`metadata: Orders.Total Sales`) maps to a per-measure editor.
  const m = /^metadata: (.*)$/.exec(selector)
  if (!m || m[1].includes(', ')) return false
  return coverage.perMeasure.get(id)?.has(m[1]) ?? false
}

/**
 * The read-only cards minus what the editable catalog covers, per `object.property` and selector:
 * a card stays while it has an entry property the catalog does not edit (`labels.labelPosition`,
 * `dataPoint` colors per category, …). No coverage: every card.
 */
export function uncoveredCards<C extends ReadOnlyCard>(cards: C[], coverage: FormatCoverage | null): C[] {
  if (!coverage) return cards
  return cards
    .map(
      (c) =>
        ({
          ...c,
          entries: c.entries
            .map((e) => ({ ...e, properties: e.properties.filter((p) => !covered(coverage, c.name, e.selector, p.tooltip)) }))
            .filter((e) => e.properties.length > 0),
        }) as C,
    )
    .filter((c) => c.entries.length > 0)
}

/** The coverage to apply for the visual on show: only the one loaded for it, while the Format pane is shown. */
export function activeCoverage(coverage: FormatCoverage | null, key: string | null, mounted: boolean): FormatCoverage | null {
  return mounted && key != null && coverage?.key === key ? coverage : null
}

/** Index of `value` in an enum property's options (text case-insensitive), or -1. */
export function enumIndex(p: FormatPropertyOut, value: JsonValue | undefined): number {
  return (p.options ?? []).findIndex(
    (o) => o.value === value || (typeof o.value === 'string' && typeof value === 'string' && o.value.toLowerCase() === value.toLowerCase()),
  )
}

/** The placeholder of an enum list whose value is not one of its options: `Auto`, or the stored value. */
export function enumPlaceholder(value: JsonValue | undefined): string {
  return value == null ? 'Auto' : `${typeof value === 'string' ? value : JSON.stringify(value)} (not listed)`
}

export interface FormatSection {
  /** Section title (unique per tab). */
  key: string
  title: string
  properties: FormatPropertyOut[]
}

/**
 * The properties of `tab` grouped by section in catalog order, filtered by `search`
 * (section or label). A section is its title alone: one section can span several
 * formatting objects (Slicer settings edits `data.mode` and
 * `selection.selectAllCheckboxEnabled`; Callout value edits `value` and `labels`),
 * and grouping by object drew that section once per object, same title repeated.
 * A property id repeated by the catalog is shown once.
 */
export function formatSections(properties: FormatPropertyOut[], tab: 'visual' | 'general', search = ''): FormatSection[] {
  // Every word must match somewhere in the property: section, label,
  // object/property id, or an enum option label. Searching the value
  // the user wants ("dropdown", "between") found nothing when only
  // the label ("Style") was searched, and "slicer header" matched
  // every Slicer settings row through the section word alone.
  const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const out: FormatSection[] = []
  const seen = new Set<string>()
  for (const p of properties) {
    if (p.tab !== tab) continue
    if (terms.length) {
      const hay = [p.section, p.label, p.id, p.object, p.property, ...(p.options ?? []).map((o) => o.label)]
        .join(' ')
        .toLowerCase()
      if (!terms.every((t) => hay.includes(t))) continue
    }
    if (seen.has(p.id)) continue
    seen.add(p.id)
    let s = out.find((x) => x.title === p.section)
    if (!s) {
      s = { key: p.section, title: p.section, properties: [] }
      out.push(s)
    }
    s.properties.push(p)
  }
  return out
}

/** The value an editor shows: the visual's, else the effective one, else the default. */
export function shownValue(p: FormatPropertyOut): JsonValue | undefined {
  return p.value ?? p.effective ?? p.default ?? undefined
}

/** `true` when the property this one requires (same object) has the required value. */
export function isSatisfied(p: FormatPropertyOut, all: FormatPropertyOut[], depth = 0): boolean {
  if (!p.requires || depth > 4) return true
  const req = all.find((x) => x.object === p.object && x.property === p.requires?.property)
  if (!req) return true
  return shownValue(req) === p.requires.value && isSatisfied(req, all, depth + 1)
}

/** `#RRGGBB` of a color value (`"#hex"` or `{themeColor, percent}`), or `null` when automatic. */
export function colorHex(value: JsonValue | null | undefined, themeColors: ThemeColorOut[]): string | null {
  if (typeof value === 'string') return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : null
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.themeColor === 'number') {
    const base = themeColors.find((c) => c.colorId === value.themeColor)?.hex
    if (!base) return null
    const percent = typeof value.percent === 'number' ? value.percent : 0
    return shade(base, percent)
  }
  return null
}

/** Power BI shading: negative darkens toward black, positive lightens toward white. */
export function shade(hex: string, percent: number): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = percent < 0 ? c * (1 + percent) : c + (255 - c) * percent
    return Math.max(0, Math.min(255, Math.round(v)))
  })
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

/**
 * Runs edits one at a time, in the order they were queued. An edit queued while another is in
 * flight (a blur commits a field, then a click toggles a switch) waits instead of being dropped,
 * and a failing edit does not stop the ones after it.
 */
export interface EditQueue {
  run(task: () => Promise<void>): Promise<void>
  /** Edits queued or in flight. */
  readonly pending: number
}

export function createEditQueue(onchange?: (pending: number) => void, onerror?: (error: unknown) => void): EditQueue {
  let tail: Promise<void> = Promise.resolve()
  let pending = 0
  return {
    run(task) {
      pending += 1
      onchange?.(pending)
      const next = tail
        .then(task)
        .catch((e: unknown) => onerror?.(e))
        .finally(() => {
          pending -= 1
          onchange?.(pending)
        })
      tail = next
      return next
    },
    get pending() {
      return pending
    },
  }
}
