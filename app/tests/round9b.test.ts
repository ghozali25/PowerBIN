import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ANIMATED_UTILITIES, GEO_UTILITY_IDS, chartData, geoIslandFailed,
  hoverPoints, renderAnimated, styleForChartChange, utilityOverlaySvg,
  type VisualStyle,
} from '../src/lib/animated.ts'
import { drawWarmGlow } from '../src/lib/fx.ts'

const cats = chartData('Category,Sales\nBeverages,920\nSnacks,640\nDairy,510\nBakery,430\n')
const countries = chartData('Country,Sales\nIndonesia,920\nMalaysia,640\nJapan,720\nAustralia,560\n')

test('geo overlay: Utility All draws no cartesian plot over globe/choropleth', () => {
  const all = ANIMATED_UTILITIES.map((u) => u.id)
  for (const chart of ['globe', 'globebklit', 'choropleth']) {
    const svg = utilityOverlaySvg(chart, countries, {
      width: 604, height: 378, title: 'Sales by country', utilities: all,
      geoChromeBottom: chart === 'choropleth' ? 44 : 72,
    })
    const drawn = [...svg.matchAll(/data-utility="([^"]+)"/g)].map((m) => m[1])
    assert.ok(drawn.length > 0, `${chart} overlay still annotates`)
    for (const id of drawn)
      assert.ok(GEO_UTILITY_IDS.includes(id), `${chart} overlay layer ${id} is geo-safe`)
    // The washes/lines that buried the map are gone.
    for (const banned of ['background', 'patterns', 'dither', 'shader-reveal',
      'trend-line', 'projection-line', 'deadline', 'markers', 'band',
      'reference-area', 'weekends', 'grid'])
      assert.ok(!drawn.includes(banned), `${chart} no ${banned} over the map`)
  }
  // Cartesian charts keep every layer.
  const bar = utilityOverlaySvg('bar', cats, { width: 604, height: 378, utilities: all })
  for (const u of ANIMATED_UTILITIES)
    assert.ok(bar.includes(`data-utility="${u.id}"`), `bar keeps ${u.id}`)
})

test('choropleth: non-geographic categories render ranked list, not tiles', () => {
  const svg = renderAnimated('choropleth', cats, { width: 600, height: 400 })
  assert.ok(svg.includes('data-geo-fallback="list"'), 'list fallback')
  assert.ok(svg.includes('Categories are not geographic, so no map is drawn.'))
  const rows = [...svg.matchAll(/data-legend-index="(\d+)" data-legend-label="([^"]+)"/g)]
    .map((m) => [Number(m[1]), m[2]] as const)
  assert.deepEqual(rows, [[0, 'Beverages'], [1, 'Snacks'], [2, 'Dairy'], [3, 'Bakery']])
  // Hover centre is the drawn ranked row.
  const pts = hoverPoints('choropleth', cats, { width: 600, height: 400 })
  assert.equal(pts.length, 4)
  assert.ok(pts[0].at && pts[3].at && pts[0].at.y < pts[3].at.y, 'ranked hover rows')
  // Country labels keep the tile fallback (island draws the real map).
  const geo = renderAnimated('choropleth', countries, { width: 600, height: 400 })
  assert.ok(!geo.includes('data-geo-fallback'), 'no list for countries')
  assert.ok(geo.includes('Indonesia'), 'country tiles kept')
})

test('geo island failure text triggers SVG fallback, honest list does not', () => {
  assert.equal(geoIslandFailed('Sales Map data failed to load (world.geo.json 404).'), true)
  assert.equal(geoIslandFailed('Categories are not geographic, so no pins are drawn.'), false)
  assert.equal(geoIslandFailed('FACING VIEWER Indonesia 920'), false)
  assert.equal(geoIslandFailed('Loading map…'), false)
})

test('warm glow: faint wash only, no ring over the bars', () => {
  const calls: string[] = []
  const stops: [number, string][] = []
  const ctx = {
    createRadialGradient: () => ({
      addColorStop: (o: number, c: string) => stops.push([o, c]),
    }),
    beginPath: () => calls.push('beginPath'),
    arc: () => calls.push('arc'),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    fillStyle: '',
  }
  drawWarmGlow(ctx as never, 600, 400, 30, 1000)
  assert.ok(calls.includes('fill'), 'glow drawn')
  assert.ok(!calls.includes('stroke'), 'no ember ring across labels/bars')
  const alphas = stops.map(([, c]) => Number(/,([\d.]+)\)$/.exec(c)?.[1] ?? 1))
  assert.ok(Math.max(...alphas) <= 0.15, `peak alpha ${Math.max(...alphas)} stays faint`)
})

test('glow survives a chart change; chart-specific picks reset', () => {
  const barGlow: VisualStyle = {
    mode: 'animated', chart: 'bar', design: 'Glow', effect: 'fx-glow',
    gaugeVariant: null, theme: 'Ocean', utilities: ['legend'],
  }
  const pie = styleForChartChange(barGlow, 'pie')
  assert.equal(pie.design, 'Glow', 'Glow design kept on pie')
  assert.equal(pie.effect, 'fx-glow', 'Warm Glow effect kept')
  assert.equal(pie.theme, 'Ocean', 'theme kept')
  assert.deepEqual(pie.utilities, ['legend'], 'utilities kept')
  const globe = styleForChartChange(barGlow, 'globe')
  assert.equal(globe.design, 'Glow', 'Glow design kept on globe')
  // Rose design does not exist on bar: resets, Warm Glow still kept.
  const rose: VisualStyle = { ...barGlow, chart: 'rose', design: 'Rose' }
  const bar = styleForChartChange(rose, 'bar')
  assert.equal(bar.design, null, 'Rose resets on bar')
  assert.equal(bar.effect, 'fx-glow', 'Warm Glow kept from rose')
  // Geometry-redrawing effects reset on chart change.
  const glyph: VisualStyle = { ...barGlow, chart: 'pie', design: 'Donut', effect: 'fx-glyph' }
  const line = styleForChartChange(glyph, 'line')
  assert.equal(line.design, null, 'Donut resets on line')
  assert.equal(line.effect, null, 'Glyph Rain resets on line')
  // Re-picking the same chart keeps everything.
  assert.deepEqual(styleForChartChange(barGlow, 'bar'), barGlow)
})
