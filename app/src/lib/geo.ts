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
      if (box.x < 4 || box.y < 4 || box.x + w > width - 4 || box.y + h > height - 4) continue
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
  grandTotal?: number | null,
): GeoFallbackRow[] {
  // Share denominator is the engine grand total when known: a
  // distinct-count invoice measure grouped by country sums past the
  // grand total (one invoice touches several countries), so shares
  // of the grouped sum disagreed with the header/KPI total beside
  // them. Without a grand total the grouped sum is the only total.
  const grouped = entries.reduce((s, e) => s + Math.abs(e.value), 0)
  const total = grandTotal !== null && grandTotal !== undefined
    && Number.isFinite(grandTotal) && grandTotal > 0
    ? Math.abs(grandTotal)
    : grouped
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

/* ------------------------------------------------------------ countries
   ONE country table for every geo render (filled map / choropleth,
   Globe PowerBA, Globe Bklit, SVG fallbacks, island matcher): the
   241 world.geo.json features as [ISO3, ISO2, plain name]. Before
   this, animated.ts knew ~85 countries, the island knew all 241 by
   ISO3/name but no ISO2, and only the globe geocoded cities — the
   same Country field read geographic on one chart and
   "not geographic" on another (AZE/Azerbaijan, IQ). */
const COUNTRIES: [string, string, string][] = [
  ['ABW', 'AW', 'Aruba'],
  ['AFG', 'AF', 'Afghanistan'],
  ['AGO', 'AO', 'Angola'],
  ['AIA', 'AI', 'Anguilla'],
  ['ALB', 'AL', 'Albania'],
  ['ALD', 'AX', 'Aland'],
  ['AND', 'AD', 'Andorra'],
  ['ARE', 'AE', 'United Arab Emirates'],
  ['ARG', 'AR', 'Argentina'],
  ['ARM', 'AM', 'Armenia'],
  ['ASM', 'AS', 'American Samoa'],
  ['ATC', '', 'Ashmore and Cartier Islands'],
  ['ATF', 'TF', 'French Southern and Antarctic Lands'],
  ['ATG', 'AG', 'Antigua and Barbuda'],
  ['AUS', 'AU', 'Australia'],
  ['AUT', 'AT', 'Austria'],
  ['AZE', 'AZ', 'Azerbaijan'],
  ['BDI', 'BI', 'Burundi'],
  ['BEL', 'BE', 'Belgium'],
  ['BEN', 'BJ', 'Benin'],
  ['BFA', 'BF', 'Burkina Faso'],
  ['BGD', 'BD', 'Bangladesh'],
  ['BGR', 'BG', 'Bulgaria'],
  ['BHR', 'BH', 'Bahrain'],
  ['BHS', 'BS', 'Bahamas'],
  ['BIH', 'BA', 'Bosnia and Herzegovina'],
  ['BLM', 'BL', 'Saint Barthelemy'],
  ['BLR', 'BY', 'Belarus'],
  ['BLZ', 'BZ', 'Belize'],
  ['BMU', 'BM', 'Bermuda'],
  ['BOL', 'BO', 'Bolivia'],
  ['BRA', 'BR', 'Brazil'],
  ['BRB', 'BB', 'Barbados'],
  ['BRN', 'BN', 'Brunei'],
  ['BTN', 'BT', 'Bhutan'],
  ['BWA', 'BW', 'Botswana'],
  ['CAF', 'CF', 'Central African Republic'],
  ['CAN', 'CA', 'Canada'],
  ['CHE', 'CH', 'Switzerland'],
  ['CHL', 'CL', 'Chile'],
  ['CHN', 'CN', 'China'],
  ['CIV', 'CI', 'Ivory Coast'],
  ['CMR', 'CM', 'Cameroon'],
  ['COD', 'CD', 'Democratic Republic of the Congo'],
  ['COG', 'CG', 'Congo'],
  ['COK', 'CK', 'Cook Islands'],
  ['COL', 'CO', 'Colombia'],
  ['COM', 'KM', 'Comoros'],
  ['CPV', 'CV', 'Cabo Verde'],
  ['CRI', 'CR', 'Costa Rica'],
  ['CUB', 'CU', 'Cuba'],
  ['CUW', 'CW', 'Curacao'],
  ['CYM', 'KY', 'Cayman Islands'],
  ['CYN', '', 'Northern Cyprus'],
  ['CYP', 'CY', 'Cyprus'],
  ['CZE', 'CZ', 'Czechia'],
  ['DEU', 'DE', 'Germany'],
  ['DJI', 'DJ', 'Djibouti'],
  ['DMA', 'DM', 'Dominica'],
  ['DNK', 'DK', 'Denmark'],
  ['DOM', 'DO', 'Dominican Republic'],
  ['DZA', 'DZ', 'Algeria'],
  ['ECU', 'EC', 'Ecuador'],
  ['EGY', 'EG', 'Egypt'],
  ['ERI', 'ER', 'Eritrea'],
  ['ESP', 'ES', 'Spain'],
  ['EST', 'EE', 'Estonia'],
  ['ETH', 'ET', 'Ethiopia'],
  ['FIN', 'FI', 'Finland'],
  ['FJI', 'FJ', 'Fiji'],
  ['FLK', 'FK', 'Falkland Islands'],
  ['FRA', 'FR', 'France'],
  ['FRO', 'FO', 'Faroe Islands'],
  ['FSM', 'FM', 'Micronesia'],
  ['GAB', 'GA', 'Gabon'],
  ['GBR', 'GB', 'United Kingdom'],
  ['GEO', 'GE', 'Georgia'],
  ['GGY', 'GG', 'Guernsey'],
  ['GHA', 'GH', 'Ghana'],
  ['GIN', 'GN', 'Guinea'],
  ['GMB', 'GM', 'Gambia'],
  ['GNB', 'GW', 'Guinea-Bissau'],
  ['GNQ', 'GQ', 'Equatorial Guinea'],
  ['GRC', 'GR', 'Greece'],
  ['GRD', 'GD', 'Grenada'],
  ['GRL', 'GL', 'Greenland'],
  ['GTM', 'GT', 'Guatemala'],
  ['GUM', 'GU', 'Guam'],
  ['GUY', 'GY', 'Guyana'],
  ['HKG', 'HK', 'Hong Kong'],
  ['HMD', 'HM', 'Heard Island and McDonald Islands'],
  ['HND', 'HN', 'Honduras'],
  ['HRV', 'HR', 'Croatia'],
  ['HTI', 'HT', 'Haiti'],
  ['HUN', 'HU', 'Hungary'],
  ['IDN', 'ID', 'Indonesia'],
  ['IMN', 'IM', 'Isle of Man'],
  ['IND', 'IN', 'India'],
  ['IOA', '', 'Indian Ocean Territories'],
  ['IOT', 'IO', 'British Indian Ocean Territory'],
  ['IRL', 'IE', 'Ireland'],
  ['IRN', 'IR', 'Iran'],
  ['IRQ', 'IQ', 'Iraq'],
  ['ISL', 'IS', 'Iceland'],
  ['ISR', 'IL', 'Israel'],
  ['ITA', 'IT', 'Italy'],
  ['JAM', 'JM', 'Jamaica'],
  ['JEY', 'JE', 'Jersey'],
  ['JOR', 'JO', 'Jordan'],
  ['JPN', 'JP', 'Japan'],
  ['KAS', '', 'Siachen Glacier'],
  ['KAZ', 'KZ', 'Kazakhstan'],
  ['KEN', 'KE', 'Kenya'],
  ['KGZ', 'KG', 'Kyrgyzstan'],
  ['KHM', 'KH', 'Cambodia'],
  ['KIR', 'KI', 'Kiribati'],
  ['KNA', 'KN', 'Saint Kitts and Nevis'],
  ['KOR', 'KR', 'South Korea'],
  ['KOS', 'XK', 'Kosovo'],
  ['KWT', 'KW', 'Kuwait'],
  ['LAO', 'LA', 'Laos'],
  ['LBN', 'LB', 'Lebanon'],
  ['LBR', 'LR', 'Liberia'],
  ['LBY', 'LY', 'Libya'],
  ['LCA', 'LC', 'Saint Lucia'],
  ['LIE', 'LI', 'Liechtenstein'],
  ['LKA', 'LK', 'Sri Lanka'],
  ['LSO', 'LS', 'Lesotho'],
  ['LTU', 'LT', 'Lithuania'],
  ['LUX', 'LU', 'Luxembourg'],
  ['LVA', 'LV', 'Latvia'],
  ['MAC', 'MO', 'Macao'],
  ['MAF', 'MF', 'Saint Martin'],
  ['MAR', 'MA', 'Morocco'],
  ['MCO', 'MC', 'Monaco'],
  ['MDA', 'MD', 'Moldova'],
  ['MDG', 'MG', 'Madagascar'],
  ['MDV', 'MV', 'Maldives'],
  ['MEX', 'MX', 'Mexico'],
  ['MHL', 'MH', 'Marshall Islands'],
  ['MKD', 'MK', 'North Macedonia'],
  ['MLI', 'ML', 'Mali'],
  ['MLT', 'MT', 'Malta'],
  ['MMR', 'MM', 'Myanmar'],
  ['MNE', 'ME', 'Montenegro'],
  ['MNG', 'MN', 'Mongolia'],
  ['MNP', 'MP', 'Northern Mariana Islands'],
  ['MOZ', 'MZ', 'Mozambique'],
  ['MRT', 'MR', 'Mauritania'],
  ['MSR', 'MS', 'Montserrat'],
  ['MUS', 'MU', 'Mauritius'],
  ['MWI', 'MW', 'Malawi'],
  ['MYS', 'MY', 'Malaysia'],
  ['NAM', 'NA', 'Namibia'],
  ['NCL', 'NC', 'New Caledonia'],
  ['NER', 'NE', 'Niger'],
  ['NFK', 'NF', 'Norfolk Island'],
  ['NGA', 'NG', 'Nigeria'],
  ['NIC', 'NI', 'Nicaragua'],
  ['NIU', 'NU', 'Niue'],
  ['NLD', 'NL', 'Netherlands'],
  ['NOR', 'NO', 'Norway'],
  ['NPL', 'NP', 'Nepal'],
  ['NRU', 'NR', 'Nauru'],
  ['NZL', 'NZ', 'New Zealand'],
  ['OMN', 'OM', 'Oman'],
  ['PAK', 'PK', 'Pakistan'],
  ['PAN', 'PA', 'Panama'],
  ['PCN', 'PN', 'Pitcairn Islands'],
  ['PER', 'PE', 'Peru'],
  ['PHL', 'PH', 'Philippines'],
  ['PLW', 'PW', 'Palau'],
  ['PNG', 'PG', 'Papua New Guinea'],
  ['POL', 'PL', 'Poland'],
  ['PRI', 'PR', 'Puerto Rico'],
  ['PRK', 'KP', 'North Korea'],
  ['PRT', 'PT', 'Portugal'],
  ['PRY', 'PY', 'Paraguay'],
  ['PSX', 'PS', 'Palestine'],
  ['PYF', 'PF', 'French Polynesia'],
  ['QAT', 'QA', 'Qatar'],
  ['ROU', 'RO', 'Romania'],
  ['RUS', 'RU', 'Russia'],
  ['RWA', 'RW', 'Rwanda'],
  ['SAH', 'EH', 'Western Sahara'],
  ['SAU', 'SA', 'Saudi Arabia'],
  ['SDN', 'SD', 'Sudan'],
  ['SDS', 'SS', 'South Sudan'],
  ['SEN', 'SN', 'Senegal'],
  ['SGP', 'SG', 'Singapore'],
  ['SGS', 'GS', 'South Georgia and the South Sandwich Islands'],
  ['SHN', 'SH', 'Saint Helena'],
  ['SLB', 'SB', 'Solomon Islands'],
  ['SLE', 'SL', 'Sierra Leone'],
  ['SLV', 'SV', 'El Salvador'],
  ['SMR', 'SM', 'San Marino'],
  ['SOL', '', 'Somaliland'],
  ['SOM', 'SO', 'Somalia'],
  ['SPM', 'PM', 'Saint Pierre and Miquelon'],
  ['SRB', 'RS', 'Serbia'],
  ['STP', 'ST', 'Sao Tome and Principe'],
  ['SUR', 'SR', 'Suriname'],
  ['SVK', 'SK', 'Slovakia'],
  ['SVN', 'SI', 'Slovenia'],
  ['SWE', 'SE', 'Sweden'],
  ['SWZ', 'SZ', 'Eswatini'],
  ['SXM', 'SX', 'Sint Maarten'],
  ['SYC', 'SC', 'Seychelles'],
  ['SYR', 'SY', 'Syria'],
  ['TCA', 'TC', 'Turks and Caicos Islands'],
  ['TCD', 'TD', 'Chad'],
  ['TGO', 'TG', 'Togo'],
  ['THA', 'TH', 'Thailand'],
  ['TJK', 'TJ', 'Tajikistan'],
  ['TKM', 'TM', 'Turkmenistan'],
  ['TLS', 'TL', 'Timor-Leste'],
  ['TON', 'TO', 'Tonga'],
  ['TTO', 'TT', 'Trinidad and Tobago'],
  ['TUN', 'TN', 'Tunisia'],
  ['TUR', 'TR', 'Turkey'],
  ['TUV', 'TV', 'Tuvalu'],
  ['TWN', 'TW', 'Taiwan'],
  ['TZA', 'TZ', 'Tanzania'],
  ['UGA', 'UG', 'Uganda'],
  ['UKR', 'UA', 'Ukraine'],
  ['URY', 'UY', 'Uruguay'],
  ['USA', 'US', 'United States of America'],
  ['UZB', 'UZ', 'Uzbekistan'],
  ['VAT', 'VA', 'Vatican'],
  ['VCT', 'VC', 'Saint Vincent and the Grenadines'],
  ['VEN', 'VE', 'Venezuela'],
  ['VGB', 'VG', 'British Virgin Islands'],
  ['VIR', 'VI', 'United States Virgin Islands'],
  ['VNM', 'VN', 'Vietnam'],
  ['VUT', 'VU', 'Vanuatu'],
  ['WLF', 'WF', 'Wallis and Futuna Islands'],
  ['WSM', 'WS', 'Samoa'],
  ['YEM', 'YE', 'Yemen'],
  ['ZAF', 'ZA', 'South Africa'],
  ['ZMB', 'ZM', 'Zambia'],
  ['ZWE', 'ZW', 'Zimbabwe'],
]

/** Common spellings + Indonesian names -> ISO3. Keys are matched
 * after normalizePlace (diacritics/punctuation folded, "st" ->
 * "saint"), so write them plain. */
const COUNTRY_ALIASES: Record<string, string> = {
  'usa': 'USA', 'united states': 'USA', 'america': 'USA',
  'uk': 'GBR', 'great britain': 'GBR', 'england': 'GBR', 'inggris': 'GBR',
  'uae': 'ARE', 'emirates': 'ARE', 'uni emirat arab': 'ARE',
  'korea': 'KOR', 'south korea': 'KOR', 'korea selatan': 'KOR',
  'north korea': 'PRK', 'korea utara': 'PRK',
  'viet nam': 'VNM', 'syria': 'SYR', 'bolivia': 'BOL', 'venezuela': 'VEN',
  'moldova': 'MDA', 'tanzania': 'TZA', 'brunei': 'BRN', 'palestine': 'PSX',
  'czech republic': 'CZE', 'ivory coast': 'CIV', 'cote divoire': 'CIV',
  'congo': 'COG', 'dr congo': 'COD', 'democratic republic of congo': 'COD',
  'holland': 'NLD', 'burma': 'MMR', 'swaziland': 'SWZ',
  'macedonia': 'MKD', 'bosnia': 'BIH', 'bosnia and herzegovina': 'BIH',
  'cape verde': 'CPV', 'east timor': 'TLS', 'vatican city': 'VAT',
  'holy see': 'VAT', 'micronesia': 'FSM', 'falkland islands': 'FLK',
  'turkiye': 'TUR', 'russia': 'RUS', 'iran': 'IRN', 'laos': 'LAO',
  'antigua and barb': 'ATG', 'ashmore and cartier is': 'ATC',
  'bosnia and herz': 'BIH', 'br indian ocean ter': 'IOT',
  'british virgin is': 'VGB', 'cayman is': 'CYM', 'central african rep': 'CAF',
  'cook is': 'COK', 'dem rep congo': 'COD', 'dominican rep': 'DOM',
  'eq guinea': 'GNQ', 'faeroe is': 'FRO', 'falkland is': 'FLK',
  'fr polynesia': 'PYF', 'fr s antarctic lands': 'ATF',
  'heard i and mcdonald is': 'HMD', 'marshall is': 'MHL',
  'n cyprus': 'CYN', 'n mariana is': 'MNP', 's geo and the is': 'SGS',
  's sudan': 'SDS', 'solomon is': 'SLB', 'turks and caicos is': 'TCA',
  'us virgin is': 'VIR', 'w sahara': 'SAH', 'eswatini': 'SWZ',
  'indian ocean ter': 'IOA', 'pitcairn is': 'PCN',
  'wallis and futuna is': 'WLF', 'singapura': 'SGP', 'filipina': 'PHL', 'kamboja': 'KHM',
  'tiongkok': 'CHN', 'jepang': 'JPN', 'amerika serikat': 'USA',
  'kanada': 'CAN', 'meksiko': 'MEX', 'brasil': 'BRA', 'prancis': 'FRA',
  'jerman': 'DEU', 'spanyol': 'ESP', 'italia': 'ITA', 'belanda': 'NLD',
  'belgia': 'BEL', 'swiss': 'CHE', 'polandia': 'POL', 'swedia': 'SWE',
  'norwegia': 'NOR', 'finlandia': 'FIN', 'islandia': 'ISL',
  'yunani': 'GRC', 'turki': 'TUR', 'rusia': 'RUS', 'ukraina': 'UKR',
  'selandia baru': 'NZL', 'afrika selatan': 'ZAF', 'mesir': 'EGY',
  'maroko': 'MAR', 'arab saudi': 'SAU', 'irak': 'IRQ',
  // Indonesian exonyms (round 14: Afganistan/Cina/Kirgizstan/
  // Maladewa/Rumania fell to "Not on map" while Tiongkok resolved).
  // Sweep the whole map so the next Indonesian field does not
  // rediscover them one country at a time.
  'afganistan': 'AFG', 'cina': 'CHN', 'kirgizstan': 'KGZ',
  'kirgistan': 'KGZ', 'maladewa': 'MDV', 'rumania': 'ROU',
  'aljazair': 'DZA', 'belarusia': 'BLR', 'bosnia dan herzegovina': 'BIH',
  'brunei darussalam': 'BRN', 'ceko': 'CZE', 'republik ceko': 'CZE',
  'chili': 'CHL', 'dominika': 'DMA', 'republik dominika': 'DOM',
  'ekuador': 'ECU', 'etiopia': 'ETH', 'guinea khatulistiwa': 'GNQ',
  'hongaria': 'HUN', 'hungaria': 'HUN', 'jibuti': 'DJI',
  'kazakstan': 'KAZ', 'kepulauan marshall': 'MHL',
  'kepulauan solomon': 'SLB', 'kolombia': 'COL', 'komoro': 'COM',
  'kosta rika': 'CRI', 'kroasia': 'HRV', 'kuba': 'CUB',
  'libia': 'LBY', 'lituania': 'LTU', 'luksemburg': 'LUX',
  'makedonia utara': 'MKD', 'monako': 'MCO', 'mozambik': 'MOZ',
  'pantai gading': 'CIV', 'papua nugini': 'PNG',
  'republik afrika tengah': 'CAF', 'republik demokratik kongo': 'COD',
  'saint kitts dan nevis': 'KNA', 'santa lucia': 'LCA',
  'saint vincent dan grenadin': 'VCT', 'siprus': 'CYP',
  'sudan selatan': 'SDS', 'suriah': 'SYR', 'siria': 'SYR',
  'tanjung verde': 'CPV', 'timor leste': 'TLS',
  'trinidad dan tobago': 'TTO', 'vatikan': 'VAT',
  'yaman': 'YEM', 'yordania': 'JOR', 'kamerun': 'CMR',
  'madagaskar': 'MDG', 'jamaika': 'JAM', 'mikronesia': 'FSM',
  'nikaragua': 'NIC', 'bahama': 'BHS', 'palestina': 'PSX',
}

const BY_CODE = new Map<string, { code: string; name: string }>()
const BY_NAME = new Map<string, { code: string; name: string }>()
for (const [code, iso2, name] of COUNTRIES) {
  const entry = { code, name }
  BY_CODE.set(code, entry)
  if (iso2) BY_CODE.set(iso2, entry)
  BY_NAME.set(normalizePlace(name), entry)
}
for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) {
  const entry = BY_CODE.get(code)
  if (entry) BY_NAME.set(normalizePlace(alias), entry)
}

export interface CountryMatch { code: string; name: string }

/** Resolve a category label to a country by ISO3 code, ISO2 code,
 * plain name or common alias — the only country matcher any geo
 * render may use. "IRQ", "IQ" and "Iraq" all resolve to Iraq;
 * "AZE", "AZ" and "Azerbaijan" to Azerbaijan. */
export function resolveCountry(label: string): CountryMatch | null {
  const t = String(label).trim()
  if (!t) return null
  return BY_CODE.get(t.toUpperCase()) ?? BY_NAME.get(normalizePlace(t)) ?? null
}

export function isCountryLabel(label: string): boolean {
  return resolveCountry(label) !== null
}

/** Plain country name for a code or label ("IRQ" -> "Iraq"), so a
 * fallback never has to print the raw code as a tile label. */
export function countryName(labelOrCode: string): string | null {
  return resolveCountry(labelOrCode)?.name ?? null
}

export interface GeoDetection {
  total: number
  countryMatched: number
  /** Rows geocoded as places (cities); null while places load. */
  placeMatched: number | null
  matched: number
  /** At least half the categories resolve (geoCoverage). */
  geographic: boolean
  /** Country rows alone are below half and places have not loaded
   * yet, so the verdict can still flip: show the map skeleton,
   * never the fallback list or code tiles. */
  pending: boolean
}

/** The one geographic verdict for filled map / choropleth / both
 * globes, island and SVG alike. Callers that can geocode cities
 * pass placeMatched once places.tsv lands (null while pending);
 * synchronous callers omit it and judge on countries alone. */
export function detectGeo(
  labels: readonly string[],
  placeMatched?: number | null,
): GeoDetection {
  const total = labels.length
  const countryMatched = labels.filter((l) => isCountryLabel(String(l))).length
  const places = placeMatched === undefined ? 0 : placeMatched
  const matched = countryMatched + (places ?? 0)
  const geographic = geoCoverage(total, matched)
  const pending = !geographic && places === null && total > countryMatched
  return { total, countryMatched, placeMatched: places, matched, geographic, pending }
}

/** Wrap a short note on word boundaries so it reads whole instead
 * of ellipsising mid-word ("Categories are not geographic, so no
 * map is dra…"). Estimated glyph width 0.58em, as elsewhere. */
export function wrapGeoNote(note: string, maxWidth: number, fontSize = 10): string[] {
  const maxChars = Math.max(8, Math.floor(maxWidth / (fontSize * 0.58)))
  if (note.length <= maxChars) return [note]
  const lines: string[] = []
  let cur = ''
  for (const word of note.split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > maxChars) {
      lines.push(cur)
      cur = word
    } else {
      cur = cur ? `${cur} ${word}` : word
    }
  }
  if (cur) lines.push(cur)
  return lines
}

/** Label opacity by angular distance from the view centre: full to
 * 72°, fading to hidden at 82° — near the limb orthographic
 * compression stacks labels that are far apart on the sphere, and a
 * back-hemisphere label must never show through. Flat view (no clip)
 * is always full. */
export function globeLabelOpacity(distanceDeg: number, clipAngle: number | null): number {
  if (clipAngle === null) return 1
  const limit = Math.min(clipAngle, 82)
  if (distanceDeg >= limit) return 0
  const fadeFrom = Math.min(72, limit - 8)
  if (distanceDeg <= fadeFrom) return 1
  return (limit - distanceDeg) / (limit - fadeFrom)
}

export interface GlobeLabelCandidate {
  key: string
  text: string
  value: number
  /** Screen position of the marker this frame (projection output). */
  x: number
  y: number
  /** Screen position of the pin head when a stem offsets it from
   * the anchor (PowerBA pins): label boxes avoid the head, not
   * just the anchor dot under it. Defaults to x/y. */
  pinX?: number
  pinY?: number
  /** False on the back hemisphere / past the label horizon. */
  visible: boolean
}

/**
 * Where a stem pin's bullet head lands: outward from the disc
 * centre (straight up in flat view), shortened so the head stays
 * inside the frame when its anchor is inside — a pin at the top
 * or left limb otherwise pushed its head off the card / under
 * the toggle and zoom controls. Anchors already outside the
 * frame (zoomed past) keep their full stem: clamping those
 * would drag a detached head back into view.
 */
export function pinHeadPoint(
  x: number, y: number, stem: number,
  centrePx: [number, number], width: number, height: number,
  flat: boolean,
): [number, number] {
  if (!(stem > 0)) return [x, y]
  let dx = flat ? 0 : x - centrePx[0]
  let dy = flat ? -1 : y - centrePx[1]
  const dist = Math.hypot(dx, dy) || 1
  dx /= dist; dy /= dist
  let hx = x + dx * stem
  let hy = y + dy * stem
  const margin = 9
  if (x >= margin && x <= width - margin && y >= margin && y <= height - margin) {
    hx = Math.max(margin, Math.min(width - margin, hx))
    hy = Math.max(margin, Math.min(height - margin, hy))
  }
  return [hx, hy]
}

export interface PlacedGlobeLabel {
  x: number; y: number; anchor: 'start' | 'end'; box: LabelBox
  /** Text to render: the candidate text, ellipsised when the
   * caller opted into truncation and the full name is wider
   * than the tile (a long country name on a tiny card used to
   * fail every anchor and vanish instead of truncating). */
  text: string
}

/** How many globe labels a tile can carry: small cards get few,
 * catalog-size tiles more. Never a fixed top-5 on every surface. */
export function globeLabelCap(width: number, height: number): number {
  if (width < 200 || height < 150) return 2
  if (width < 380 || height < 260) return 3
  if (width < 680) return 5
  return 7
}

/**
 * Per-frame screen-space globe label declutter. The static
 * globeLabelIndices selection could not see rotation: labels kept
 * for the initial centre stacked as the globe auto-rotated (screen
 * distance shrinks near the limb) and labels for places rotating
 * into view never appeared. This runs on projected positions each
 * frame: greedy by |value| (labels shown last frame get a priority
 * boost so rotation does not flicker between near-equal rivals),
 * box collision in pixels with E/W/NE/NW/SE/SW anchors, tile-size
 * cap, back-hemisphere candidates skipped. Returns placements by key.
 */
export function globeScreenLabels(
  candidates: GlobeLabelCandidate[],
  width: number,
  height: number,
  opts: {
    max?: number; fontSize?: number; previous?: ReadonlySet<string>
    /** Chrome the labels must not cover (Globe/Map toggle, zoom,
     * facing chip/panel, legend): boxes in tile coordinates. */
    reserved?: LabelBox[]
    /** Ellipsise a label wider than the tile so it can place.
     * Only for renderers that draw `PlacedGlobeLabel.text`;
     * off by default so a renderer drawing the full candidate
     * text never gets a box narrower than its glyphs. */
    truncate?: boolean
  } = {},
): Map<string, PlacedGlobeLabel> {
  const fontSize = opts.fontSize ?? 11
  const max = opts.max ?? globeLabelCap(width, height)
  const out = new Map<string, PlacedGlobeLabel>()
  if (max <= 0 || width <= 0 || height <= 0) return out
  const placed: LabelBox[] = []
  const reserved = opts.reserved ?? []
  const sorted = candidates
    .filter((c) => c.visible && Number.isFinite(c.x) && Number.isFinite(c.y))
    .sort((a, b) => {
      const pa = Math.abs(a.value) * (opts.previous?.has(a.key) ? 1.3 : 1)
      const pb = Math.abs(b.value) * (opts.previous?.has(b.key) ? 1.3 : 1)
      return pb - pa || a.key.localeCompare(b.key)
    })
  for (const c of sorted) {
    if (out.size >= max) break
    // Halo stroke (3px, paint-order) extends past the glyph box:
    // estimate wide and keep a 4px card margin, or edge labels
    // clip their halo (and descenders) at the tile border.
    let text = c.text
    if (opts.truncate) {
      const maxChars = Math.floor((width - 16) / (fontSize * 0.62))
      if (maxChars < 4) continue
      if (text.length > maxChars)
        text = `${text.slice(0, maxChars - 1).trimEnd()}…`
    }
    const h = fontSize + 4
    // One placement attempt at a given text width. In truncate
    // mode a label that fits the tile but not the free zone
    // (panel + controls reserve most of a tiny card) retries
    // shorter instead of vanishing: "United States of America"
    // -> "United States…" -> "United…" beside its pin.
    const attempt = (label: string) => {
      const w = label.length * fontSize * 0.62 + 8
      const tries: { x: number; y: number; anchor: 'start' | 'end' }[] = [
        { x: c.x + 8, y: c.y - h / 2, anchor: 'start' },
        { x: c.x - 8 - w, y: c.y - h / 2, anchor: 'end' },
        { x: c.x + 8, y: c.y - h - 5, anchor: 'start' },
        { x: c.x - 8 - w, y: c.y - h - 5, anchor: 'end' },
        { x: c.x + 8, y: c.y + 5, anchor: 'start' },
        { x: c.x - 8 - w, y: c.y + 5, anchor: 'end' },
        // Centred N/S escapes dense clusters (Indonesia's centroid
        // sits between the Malaysia/Singapore/Brunei pins; every
        // side anchor box contained a pin and the largest label
        // vanished while smaller neighbours were labelled).
        { x: c.x - w / 2, y: c.y - h - 7, anchor: 'start' },
        { x: c.x - w / 2, y: c.y + 7, anchor: 'start' },
      ]
      let best: { box: LabelBox; anchor: 'start' | 'end'; pins: number } | null = null
      for (const t of tries) {
        const box = { x: t.x, y: t.y, w, h }
        if (box.x < 4 || box.y < 4 || box.x + w > width - 4 || box.y + h > height - 4) continue
        // 2px breathing room: touching boxes read as one stacked label.
        if (placed.some((p) => box.x < p.x + p.w + 2 && box.x + w + 2 > p.x
          && box.y < p.y + p.h + 2 && box.y + h + 2 > p.y)) continue
        if (reserved.some((p) => box.x < p.x + p.w && box.x + w > p.x
          && box.y < p.y + p.h && box.y + h > p.y)) continue
        // A pin on the letters reads as overlap, so prefer anchors
        // with none — but as a soft score, not a hard reject: the
        // hard reject dropped Iraq/Indonesia (largest) entirely in
        // dense clusters. The text halo keeps a stray pin readable.
        const pins = sorted.filter((o) => {
          if (o.key === c.key) return false
          const px = o.pinX ?? o.x, py = o.pinY ?? o.y
          return px > box.x + 1 && px < box.x + w - 1
            && py > box.y + 1 && py < box.y + h - 1
        }).length
        if (!best || pins < best.pins) best = { box, anchor: t.anchor, pins }
        if (pins === 0) break
      }
      return best
    }
    let best = attempt(text)
    while (!best && opts.truncate && text.replace(/…$/, '').length > 4) {
      const core = text.replace(/…$/, '')
      const shorter = Math.max(4, Math.floor(core.length * 0.75))
      text = `${core.slice(0, shorter).trimEnd()}…`
      best = attempt(text)
    }
    if (best) {
      placed.push(best.box)
      out.set(c.key, {
        x: best.anchor === 'start' ? best.box.x : best.box.x + best.box.w,
        y: best.box.y + h - 3, anchor: best.anchor, box: best.box, text,
      })
    }
  }
  return out
}

/** One flat-map (choropleth) label candidate in projected map
 * coordinates. `value` is the declutter priority. */
export interface MapLabelCandidate {
  key: string
  text: string
  value: number
  x: number
  y: number
}

/**
 * Flat-map label declutter, the choropleth counterpart of
 * globeScreenLabels. Marker labels used to be placed by rank alone
 * (labelDy 0/-13/+13, always right-anchored), so clustered top
 * countries (Germany/France/Netherlands, Malaysia/Singapore/
 * Indonesia) printed over each other and a selected country's label
 * had no offset at all. This runs the same screen-space box
 * collision as the globe: candidates are scaled by the current
 * zoom (marker text is counter-scaled to a constant screen size,
 * so zooming out shrinks the spacing between labels, not the
 * labels), placed E/W/NE/NW/SE/SW/N/S by |value|, and a label with
 * no free anchor is dropped instead of overlapping. Placements are
 * returned in map coordinates; the camera focus zoom only grows
 * screen spacing from there, so a placement that is clean at the
 * overview stays clean focused.
 */
export function mapLabelPlacements(
  candidates: MapLabelCandidate[],
  width: number,
  height: number,
  opts: {
    zoomScale?: number; fontSize?: number; reserved?: LabelBox[]
    /** Live drag-zoom transform (screen = scale * map + translate).
     * Declutter then runs against the actual viewport window:
     * scale-only placement kept the unpanned map bounds, so after
     * zooming/panning to an edge country its label was dropped or
     * flipped for a window that was no longer on screen, and
     * zooming out kept labels out of screen room the shrunken map
     * had freed. `reserved` boxes are screen boxes in this mode
     * (map boxes when only zoomScale is given). Placements still
     * return in map coordinates. */
    viewport?: { scale: number; tx: number; ty: number }
  } = {},
): Map<string, PlacedGlobeLabel> {
  const vp = opts.viewport && Number.isFinite(opts.viewport.scale)
    && opts.viewport.scale > 0 ? opts.viewport : null
  const zoom = vp ? vp.scale
    : opts.zoomScale && Number.isFinite(opts.zoomScale) && opts.zoomScale > 0
      ? opts.zoomScale : 1
  const tx = vp ? vp.tx : 0
  const ty = vp ? vp.ty : 0
  const placed = globeScreenLabels(
    candidates.map((c) => ({
      key: c.key, text: c.text, value: c.value,
      x: c.x * zoom + tx, y: c.y * zoom + ty, visible: true,
    })),
    vp ? width : width * zoom,
    vp ? height : height * zoom,
    {
      max: candidates.length, fontSize: opts.fontSize ?? 11,
      reserved: vp ? (opts.reserved ?? [])
        : (opts.reserved ?? []).map((b) => ({
          x: b.x * zoom, y: b.y * zoom, w: b.w * zoom, h: b.h * zoom,
        })),
    },
  )
  const out = new Map<string, PlacedGlobeLabel>()
  for (const [key, p] of placed) {
    out.set(key, {
      x: (p.x - tx) / zoom, y: (p.y - ty) / zoom, anchor: p.anchor, text: p.text,
      box: {
        x: (p.box.x - tx) / zoom, y: (p.box.y - ty) / zoom,
        w: p.box.w / zoom, h: p.box.h / zoom,
      },
    })
  }
  return out
}

export interface QuantileBucket {
  color: string
  /** Exclusive lower bound; null = open (≤ hi). Equal to hi for a
   * single distinct value. */
  lo: number | null
  /** Inclusive upper bound; null = open (lo+). */
  hi: number | null
}

/**
 * Quantile colour buckets that never degenerate: duplicate
 * thresholds collapse, empty buckets are dropped, and a single
 * distinct value gets one bucket in the darkest ramp colour.
 * The old fixed 5-bucket scale rendered "≤ 100 / 100 – 100 /
 * 100 – 100 / 100 – 100 / 100+" for one country and coloured it
 * the lightest ramp step, near-invisible on the pale sphere.
 * Shared by the island globes/choropleth and the SVG fallback so
 * legend and land always agree.
 */
export function quantileBuckets(values: number[], ramp: string[]): {
  thresholds: number[]
  buckets: QuantileBucket[]
  bucketOf: (v: number) => number
  colorOf: (v: number) => string
} {
  const distinct = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b)
  if (!distinct.length || !ramp.length)
    return { thresholds: [], buckets: [], bucketOf: () => 0, colorOf: () => ramp[0] ?? '#93c5fd' }
  if (distinct.length === 1) {
    const color = ramp[ramp.length - 1]
    return {
      thresholds: [],
      buckets: [{ color, lo: distinct[0], hi: distinct[0] }],
      bucketOf: () => 0,
      colorOf: () => color,
    }
  }
  const sorted = [...values.filter(Number.isFinite)].sort((a, b) => a - b)
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
  const max = distinct[distinct.length - 1]
  const thresholds = [...new Set([q(0.2), q(0.4), q(0.6), q(0.8)])]
    .filter((t) => t < max)
    .sort((a, b) => a - b)
  const n = thresholds.length + 1
  // Spread the used colours across the whole ramp so few buckets
  // still read light→dark instead of clustering at the pale end.
  const colors = Array.from({ length: n }, (_, i) =>
    ramp[Math.round((i * (ramp.length - 1)) / Math.max(1, n - 1))])
  const bucketOf = (v: number) => {
    let i = 0
    while (i < thresholds.length && v > thresholds[i]) i++
    return i
  }
  return {
    thresholds,
    buckets: colors.map((color, i) => ({
      color,
      lo: i ? thresholds[i - 1] : null,
      hi: i < thresholds.length ? thresholds[i] : null,
    })),
    bucketOf,
    colorOf: (v) => colors[bucketOf(v)],
  }
}

/**
 * Entries on the hemisphere facing the viewer, largest first.
 * Facing means inside the visible cap: angular distance from the
 * view centre under 90° (or the morph clip angle when that is
 * smaller). The panel used cos(distance) > 0.3 — only the inner
 * 72.5° — so countries plainly visible near the limb (Australia
 * at 76° from a centre over Siberia, Canada/USA likewise while
 * the globe auto-rotates) were missing from FACING VIEWER while
 * their pins and land were on screen. Flat view (clipAngle null)
 * lists every entry; when nothing faces (data centred behind the
 * globe) the three nearest still list so the panel is never empty
 * while entries exist. No row cap: the panel scrolls.
 */
export function facingEntries<T extends { coordinates: [number, number]; value: number }>(
  entries: readonly T[],
  centre: [number, number],
  clipAngle: number | null,
): T[] {
  const byValue = (a: T, b: T) => Math.abs(b.value) - Math.abs(a.value);
  if (clipAngle === null) return [...entries].sort(byValue).slice(0, 4);
  const rad = Math.PI / 180;
  const zOf = (e: T) => {
    const dLat = (e.coordinates[1] - centre[1]) * rad;
    const dLon = (e.coordinates[0] - centre[0]) * rad;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(centre[1] * rad) * Math.cos(e.coordinates[1] * rad)
      * Math.sin(dLon / 2) ** 2;
    return Math.cos(2 * Math.asin(Math.min(1, Math.sqrt(a))));
  };
  const scored = entries.map((e) => ({ e, z: zOf(e) })).sort((a, b) => b.z - a.z);
  const limit = Math.cos(Math.min(clipAngle, 90) * rad);
  const facing = scored.filter((x) => x.z > limit);
  return (facing.length ? facing : scored).slice(0, 4).map((x) => x.e);
}

export interface GlobeChromeLayout {
  /** Always 'panel': the PowerBA facing panel is passive and
   * open, with no chip, close button or scroll. */
  mode: 'panel';
  /** Panel width sized to its longest row, capped so it never
   * takes more than ~36% of the card width (the fixed 224px was
   * 52% of a 430px card and covered ~40% of the globe). */
  panelWidth: number;
  /** Panel height sized to its row count, capped at ~52% of the
   * globe height and clear of the zoom controls; rows scroll. */
  panelMaxHeight: number;
  /** Legend box width cap: inside the card and clear of the panel. */
  legendMaxWidth: number;
  /** Right-hand zone the sphere must stay out of (panel + gap). */
  reserveRight: number;
}

/**
 * One chrome layout for every globe surface, from the measured
 * globe box. The facing panel is always open (PowerBA contract:
 * top four, centre first, passive), sized to content within
 * hard caps instead of the old fixed 224px / height-96px box.
 * `contentWidth`/`rowCount` describe the rows the panel shows
 * (estimated px of the longest row, at most four rows).
 */
export function globeChromeLayout(
  width: number,
  height: number,
  content: { contentWidth?: number; rowCount?: number } = {},
): GlobeChromeLayout {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const mode = 'panel' as const;
  const panelWidth = Math.round(Math.max(
    // Floor shrinks on tiny cards so the reserved panel zone
    // still leaves a readable sphere beside it.
    Math.min(172, w > 0 ? w * 0.56 : 172)
  ));
  const rowsH = content.rowCount !== undefined
    ? 30 + content.rowCount * 21 + 10
    : Number.POSITIVE_INFINITY;
  // Height cap: ~52% on roomy cards, but on a short card that
  // left 79px for the opened panel (title wrapped, 1.5 rows,
  // the rest clipped behind a scrollbar). The panel is bottom-
  // anchored and only has to stay clear of the zoom controls
  // (~44px at the top), so short cards may use h-52, floored
  // at 150px of panel before the 52% rule takes over.
  const heightCap = h > 0
    ? Math.min(Math.max(h * 0.52, Math.min(150, h - 52)), Math.max(72, h - 52))
    : 240;
  // The 72px floor used to win on a short tile: a 70px-tall globe
  // box got a 72px panel whose top sat above the card, under the
  // toggle/zoom row. Cap by the room below the controls instead
  // (bottom-anchored, 8px margin + ~28px control row); the panel
  // shows title + top rows and clips the rest, never the chrome.
  const panelMaxHeight = Math.round(Math.max(
    0,
    Math.min(rowsH, heightCap, h > 0 ? Math.max(28, h - 36) : rowsH),
  ));
  // Reserve the panel PLUS pin clearance: the disc fit only kept
  // the sphere out of the panel zone, but PowerBA pin stems reach
  // ~30px past the limb with a ~7px bullet head, so a pin rotating
  // to the lower-right limb (Boise on the Acme store map) slid
  // under the facing panel. 44px = stem + head + gap, capped so
  // a narrow card still leaves a readable disc beside the panel.
  const reserveRight = Math.round(Math.min(
    panelWidth + 44,
    Math.max(panelWidth + 16, w - 80),
    // Never reserve the whole tile: on a very narrow card the
    // panel + 16 left under 24px for the disc, and globeFit's
    // old 80px floor then drew the disc under the panel.
    Math.max(panelWidth + 8, w - 24),
  ));
  // No 96px floor: on a 160px card it put the overlay legend
  // under the facing panel, and on a 90px card past the edge.
  const legendMaxWidth = Math.round(Math.max(
    0,
    Math.min(280, w - reserveRight - 20, w - 20),
  ));
  return { mode, panelWidth, panelMaxHeight, legendMaxWidth, reserveRight };
}

export interface GlobeFlatInsets { top: number; right: number; bottom: number; left: number }

/**
 * Frame insets the flat (Map) view must fit inside. The flat map
 * used to fit the whole frame, so pins/labels in the corners sat
 * under the Globe/Map toggle (top-left), zoom controls
 * (top-right), facing panel (bottom-right) and overlay legend
 * (bottom-left) even though the globe disc was fitted clear of
 * them. Right reserves the panel zone; top reserves the control
 * row; bottom reserves the overlay legend on roomy cards (small
 * cards put the legend in a strip below the chart). Insets are
 * capped so a narrow card still leaves a readable map box.
 */
export function globeFlatInsets(
  width: number, height: number, chrome: GlobeChromeLayout, small: boolean,
): GlobeFlatInsets {
  const left = Math.min(8, Math.max(0, width / 4))
  const top = small ? 34 : 48
  const bottom = small ? 8 : 56
  // Keep at least a 24px map box, not 40: the 40px floor pushed
  // the flat box under the facing panel on cards under ~140px
  // (120px card: box right edge 48, panel starts at 45), and
  // flatBox's own floor then widened it further.
  const right = Math.round(Math.max(
    0,
    Math.min(chrome.reserveRight, Math.max(0, width - left - 24)),
  ))
  return {
    left,
    top: Math.min(top, Math.max(0, height - bottom - 24)),
    right,
    bottom: Math.min(bottom, Math.max(0, height - top - 24)),
  }
}

/**
 * Chrome boxes globe/flat labels must not cover, in chart
 * coordinates: toggle top-left, zoom top-right, facing panel
 * bottom-right, overlay legend bottom-left. Control boxes cover
 * the roomy geometry (top 12 + 32px tall, zoom ending 12px from
 * the right edge) — the old 122x42 / 98x42 boxes let a label
 * slide 2px under both. The legend only overlays on roomy cards
 * (island `small` = card under 760x560; the globe box loses the
 * counting header, so its height threshold is 522, not 560 —
 * cards 560-597 tall had an overlay legend labels ignored), and
 * a wrapped quantile legend runs taller than the old 54px.
 */
/**
 * Scale the island applies to the toggle/zoom controls at this
 * globe-box size (bklit-group-c mirrors these tiers in its
 * class names, and hides the zoom reset button under 170px).
 * The tiers keep toggle + zoom from overlapping on tiny cards:
 * at the old single .62 tier they collided under ~135px (sooner
 * with coarse pointers, whose buttons are 36px), and the zoom
 * fieldset covered the Map button, so the toggle looked dead.
 */
export function globeControlScale(width: number, height: number): number {
  if (width < 95) return 0.4
  if (width < 115) return 0.48
  if (width < 135) return 0.56
  if (width < 190) return 0.62
  if (width < 760 || height < 522) return 0.78
  return 1
}

export function globeLabelReservedBoxes(
  width: number, height: number, chrome: GlobeChromeLayout,
): LabelBox[] {
  const scale = globeControlScale(width, height)
  // Roomy geometry as before; scaled tiers reserve only what
  // the shrunken controls actually cover (coarse-pointer
  // buttons: toggle ~101px wide, zoom ~114px with reset /
  // ~78px without, both ~38px tall). Reserving the roomy
  // 124x48 + 104x48 on a 120px card covered the whole top of
  // the tile (zoom box started at x=16) and every label was
  // dropped. Boxes are clamped inside the tile.
  const toggle = scale >= 1
    ? { x: 0, y: 0, w: 124, h: 48 }
    : { x: 0, y: 0, w: Math.ceil(6 + 101 * scale), h: Math.ceil(6 + 38 * scale) }
  const zoomW = scale >= 1 ? 104
    : Math.ceil(6 + (width < 170 ? 78 : 114) * scale)
  const zoom = {
    x: Math.max(0, width - zoomW), y: 0,
    w: Math.min(zoomW, width), h: toggle.h,
  }
  const panelX = Math.max(0, width - chrome.panelWidth - 8)
  const panelY = Math.max(0, height - chrome.panelMaxHeight - 8)
  return [
    toggle,
    zoom,
    {
      x: panelX, y: panelY,
      w: Math.min(chrome.panelWidth + 8, width - panelX),
      h: Math.min(chrome.panelMaxHeight + 8, height - panelY),
    },
    ...(width >= 760 && height >= 522
      ? [{ x: 0, y: height - 72, w: chrome.legendMaxWidth + 20, h: 72 }]
      : []),
  ]
}

export interface GlobeFit {
  /** GlobeChart `globeSize`: radius as a fraction of min(w,h)/2. */
  size: number;
  /** GlobeChart `globeOffset`: centre shift as frame fractions. */
  offset: [number, number];
  radius: number;
  cx: number;
  cy: number;
}

/**
 * Sphere placement that cannot overflow the card. The fixed
 * globeSize 0.92 + offset -0.15 (of width) pushed the disc past
 * the left edge whenever the card was square or tall (radius is
 * a fraction of the short side, offset a fraction of the width:
 * 300x300 put the left limb at -33px), and on wide cards the
 * disc ran under the facing panel. Here the disc fits the box
 * left of the reserved panel zone (and above an overlay legend
 * band when `reserveBottom` is given), centred in that box, at
 * 95% of the limiting side: the 88% disc read small in its card
 * (147px in the 360x240 default visual, whose height the header/
 * legend strips already shrink), and the corner chrome (toggle/
 * zoom/chip) carries its own background where the limb passes
 * under it.
 */
export function globeFit(
  width: number,
  height: number,
  opts: { reserveRight?: number; reserveBottom?: number } = {},
): GlobeFit {
  if (!(width > 0) || !(height > 0))
    return { size: 0.86, offset: [-0.12, 0], radius: 0, cx: 0, cy: 0 };
  // No 80px floor: when the panel reserve left under 80px
  // (cards under ~200px wide) the floored box drew a 76px disc
  // centred at x=40, straight under the facing panel. A tiny
  // card gets a tiny disc in the room it actually has.
  const availW = Math.max(0, width - (opts.reserveRight ?? 0));
  const availH = Math.max(0, height - (opts.reserveBottom ?? 0));
  const radius = Math.min(availW, availH) * 0.475;
  const cx = availW / 2;
  const cy = availH / 2;
  return {
    size: radius / (Math.min(width, height) / 2),
    offset: [cx / width - 0.5, cy / height - 0.5],
    radius,
    cx,
    cy,
  };
}
