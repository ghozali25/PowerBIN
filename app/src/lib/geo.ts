// Offline place geocoding helpers: normalization, suffix disambiguation,
// spherical centre (antimeridian-safe) and label declutter.
export interface PlaceCandidate {
  name: string
  admin: string
  country: string
  iso2: string
  coordinates: [number, number]
}

export function normalizePlace(s: string): string {
  let t = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  t = t.replace(/[.'’]/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ')
  t = t.replace(/^st /, 'saint ').replace(/^ft /, 'fort ').replace(/^mt /, 'mount ')
  if (t === 'nyc' || t === 'new york city') t = 'new york'
  if (t === 'la') t = 'los angeles'
  return t
}

const US_STATES: Record<string, string> = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado',
  ct: 'connecticut', de: 'delaware', fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho',
  il: 'illinois', in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana',
  me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota',
  ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada',
  nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york', nc: 'north carolina',
  nd: 'north dakota', oh: 'ohio', ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania',
  ri: 'rhode island', sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas',
  ut: 'utah', vt: 'vermont', va: 'virginia', wa: 'washington', wv: 'west virginia',
  wi: 'wisconsin', wy: 'wyoming', dc: 'district of columbia',
}

/** Parse "Seattle, WA" / "Portland, Oregon" / "Cambridge, UK" into
 * { city, hint } where hint matches admin/country/iso2 when present. */
export function parsePlaceLabel(label: string): { city: string; hint: string | null } {
  const parts = label.split(',').map((x) => x.trim()).filter(Boolean)
  if (parts.length < 2) return { city: normalizePlace(label), hint: null }
  const rawHint = parts[parts.length - 1].toLowerCase().replace(/\./g, '')
  const hint = US_STATES[rawHint] ?? normalizePlace(rawHint)
  return { city: normalizePlace(parts.slice(0, -1).join(', ')), hint }
}

export function geocodePlace(
  label: string,
  candidates: PlaceCandidate[],
  contextCountries: string[] = [],
): PlaceCandidate | null {
  if (!candidates.length) return null
  const { hint } = parsePlaceLabel(label)
  if (hint) {
    const hit = candidates.find((c) =>
      normalizePlace(c.admin) === hint || normalizePlace(c.country) === hint
      || c.iso2.toLowerCase() === hint || (hint === 'uk' && c.iso2 === 'GB')
      || (hint === 'usa' && c.iso2 === 'US'))
    if (hit) return hit
  }
  if (contextCountries.length) {
    const counts = new Map<string, number>()
    for (const c of contextCountries) counts.set(c.toLowerCase(), (counts.get(c.toLowerCase()) ?? 0) + 1)
    const best = [...candidates].sort((a, b) =>
      (counts.get(b.country.toLowerCase()) ?? 0) - (counts.get(a.country.toLowerCase()) ?? 0))[0]
    if ((counts.get(best.country.toLowerCase()) ?? 0) > 0) return best
  }
  return candidates[0]
}

/** Spherical centroid weighted by sqrt(|value|): Fiji+NZ centres near
 * ±180, not the Atlantic; one giant city cannot drag every other pin
 * behind the horizon. Returns [lon, lat] degrees. */
export function sphericalCentre(
  pts: { coordinates: [number, number]; value: number }[],
): [number, number] | null {
  if (!pts.length) return null
  let x = 0, y = 0, z = 0
  for (const p of pts) {
    const w = Math.sqrt(Math.abs(p.value)) || 1
    const lon = (p.coordinates[0] * Math.PI) / 180
    const lat = (p.coordinates[1] * Math.PI) / 180
    x += w * Math.cos(lat) * Math.cos(lon)
    y += w * Math.cos(lat) * Math.sin(lon)
    z += w * Math.sin(lat)
  }
  const mag = Math.hypot(x, y, z)
  if (mag < 1e-9) {
    const biggest = [...pts].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0]
    return biggest.coordinates
  }
  const lon = (Math.atan2(y, x) * 180) / Math.PI
  const lat = Math.max(-60, Math.min(60, (Math.asin(z / mag) * 180) / Math.PI))
  return [lon, lat]
}

export interface LabelBox { x: number; y: number; w: number; h: number }

/** Greedy declutter: largest value first, try E/W/NE/NW/SE/SW anchors,
 * reject boxes colliding with placed labels or the card bounds. */
export function declutterLabels<T extends { x: number; y: number; value: number; text: string }>(
  items: T[], width: number, height: number, fontSize = 10,
): (T & { box: LabelBox; anchor: 'start' | 'end' })[] {
  const placed: LabelBox[] = []
  const out: (T & { box: LabelBox; anchor: 'start' | 'end' })[] = []
  const sorted = [...items].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
  for (const it of sorted) {
    const w = it.text.length * fontSize * 0.58 + 4
    const h = fontSize + 3
    const tries: { x: number; y: number; anchor: 'start' | 'end' }[] = [
      { x: it.x + 6, y: it.y - h / 2, anchor: 'start' },
      { x: it.x - 6 - w, y: it.y - h / 2, anchor: 'end' },
      { x: it.x + 6, y: it.y - h - 4, anchor: 'start' },
      { x: it.x - 6 - w, y: it.y - h - 4, anchor: 'end' },
      { x: it.x + 6, y: it.y + 4, anchor: 'start' },
      { x: it.x - 6 - w, y: it.y + 4, anchor: 'end' },
    ]
    for (const t of tries) {
      const box = { x: t.x, y: t.y, w, h }
      if (box.x < 2 || box.y < 2 || box.x + w > width - 2 || box.y + h > height - 2) continue
      if (placed.some((p) => box.x < p.x + p.w && box.x + w > p.x && box.y < p.y + p.h && box.y + h > p.y)) continue
      placed.push(box)
      out.push({ ...it, box, anchor: t.anchor })
      break
    }
  }
  return out
}

/**
 * Whether category labels are geographic enough to draw pins/panel/
 * legend: at least half must resolve to a country or a known place.
 * A coincidental place-name match ("Reading" the product) among
 * non-geo categories must not become a pin with a facing panel.
 */
export function geoCoverage(total: number, matched: number): boolean {
  return total > 0 && matched > 0 && matched * 2 >= total
}

export interface GeoFallbackRow {
  label: string
  value: number
  /** Source row index for cross-filter (data-legend-index). */
  sourceIndex: number
  /** Share of the total magnitude, 0..1. */
  share: number
  /** Bar length as a fraction of the largest magnitude, 0..1. */
  bar: number
}

/**
 * Rows for the honest non-geographic globe/choropleth fallback:
 * ranked largest-first with share + bar fractions, source index kept
 * per row so a click cross-filters the real category. Shared by the
 * island list and the SVG fallback so both render the same list —
 * never an empty sphere/tile with invented pins.
 */
export function geoFallbackRows(
  entries: { label: string; value: number; sourceIndex: number }[],
): GeoFallbackRow[] {
  const total = entries.reduce((s, e) => s + Math.abs(e.value), 0)
  const max = Math.max(...entries.map((e) => Math.abs(e.value)), 0)
  return [...entries]
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.sourceIndex - b.sourceIndex)
    .map((e) => ({
      label: e.label,
      value: e.value,
      sourceIndex: e.sourceIndex,
      share: total > 0 ? Math.abs(e.value) / total : 0,
      bar: max > 0 ? Math.abs(e.value) / max : 0,
    }))
}

/**
 * Which globe place markers may carry a text label: greedy by value,
 * a label is kept only when its place is at least `minDegrees` from
 * every label already kept (longitude scaled by cos(latitude), wrap
 * at the antimeridian). Labelling the fixed top-5 stacked nearby
 * cities (Seattle/Portland, Boise/Salt Lake City) on top of each
 * other; unlabelled places keep their pin, panel row and tooltip.
 * Returns indices into `entries`.
 */
export function globeLabelIndices(
  entries: { coordinates: [number, number]; value: number }[],
  max = 5,
  minDegrees = 7,
): Set<number> {
  const order = entries.map((_, i) => i)
    .sort((a, b) => Math.abs(entries[b].value) - Math.abs(entries[a].value) || a - b)
  const kept: number[] = []
  for (const i of order) {
    if (kept.length >= max) break
    const [lon, lat] = entries[i].coordinates
    const clear = kept.every((k) => {
      const [klon, klat] = entries[k].coordinates
      let dLon = Math.abs(lon - klon) % 360
      if (dLon > 180) dLon = 360 - dLon
      const dx = dLon * Math.cos(((lat + klat) / 2) * Math.PI / 180)
      return Math.hypot(dx, lat - klat) >= minDegrees
    })
    if (clear) kept.push(i)
  }
  return new Set(kept)
}
