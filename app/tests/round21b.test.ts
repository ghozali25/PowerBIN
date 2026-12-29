import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { animatedFor, bklitFits, chartData, renderAnimated, splitTooltipSeries, visualDataReady } from '../src/lib/animated.ts'

// Round 21b: Sankey/map no convert + Visuals map squished.
// The filled map's only measures sit in the Tooltips well; picking
// Sankey (or any chart) from the catalog blanked back to fidelity
// because the tooltip promotion was geo-only. A custom Sankey
// visual auto-converted to bars. The /visuals catalog canvas maps
// stretched lon/lat independently, squishing every continent.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const MAP_CSV = 'Country,Segment,Invoice Count,Customer Count\n'
  + 'Indonesia,Retail,420,42\nIndonesia,Wholesale,310,31\n'
  + 'Malaysia,Retail,260,26\nMalaysia,Wholesale,190,19\nSingapore,Retail,150,15\n'
const MAP_FIELDS = [
  { displayName: 'Country', field: 'Country', role: 'Category', kind: 'column' },
  { displayName: 'Segment', field: 'Segment', role: 'Series', kind: 'column' },
  { displayName: 'Invoice Count', field: 'Invoice Count', role: 'Tooltips', kind: 'measure' },
  { displayName: 'Customer Count', field: 'Customer Count', role: 'Tooltips', kind: 'measure' },
]

test('filled map -> Sankey converts: tooltip magnitude promoted, rest stays hover', () => {
  for (const chart of ['sankey', 'globe', 'globebklit', 'choropleth']) {
    const data = splitTooltipSeries(chartData(MAP_CSV), MAP_FIELDS, chart)
    assert.deepEqual(data.series.map((s) => s.name), ['Invoice Count'], chart)
    assert.deepEqual(data.tooltipSeries?.map((s) => s.name), ['Customer Count'], chart)
    assert.equal(visualDataReady(chart, MAP_FIELDS, data), true, chart)
  }
  const data = splitTooltipSeries(chartData(MAP_CSV), MAP_FIELDS, 'sankey')
  assert.equal(bklitFits('sankey', data), true, 'cross-tab flow fits the island')
  const svg = renderAnimated('sankey', data, { width: 640, height: 420, title: 'Map' })
  assert.ok(svg.includes('Indonesia') && svg.includes('Retail'), 'flow nodes drawn')
})

test('explicit catalog pick converts a tooltip-only visual; auto bar stays labels-only', () => {
  const picked = splitTooltipSeries(chartData(MAP_CSV), MAP_FIELDS, 'bar', true)
  assert.deepEqual(picked.series.map((s) => s.name), ['Invoice Count'])
  const auto = splitTooltipSeries(chartData(MAP_CSV), MAP_FIELDS, 'bar')
  assert.equal(auto.series.length, 0, 'round 15a: Margin is a hover row, not bars')
  assert.equal(visualDataReady('bar', MAP_FIELDS, auto), false)
})

test('custom Sankey/choropleth visuals auto-convert to their own chart', () => {
  assert.equal(animatedFor('sankey023F1A2B'), 'sankey')
  assert.equal(animatedFor('choroplethVisual'), 'choropleth')
  assert.equal(animatedFor('filledMap'), 'choropleth')
  assert.equal(animatedFor('map'), 'globe')
})

test('Visuals catalog canvas maps keep equal px per degree', () => {
  const catalog = src('../../crates/powerbin-web/docs/js/bklit-catalog.js')
  // Choropleth: fitted uniform scale, not lon->width / lat->height.
  assert.ok(catalog.includes('scale=Math.min(w/360,mh/142)'), 'choropleth uniform scale')
  assert.ok(!catalog.includes('(lon+180)/360*mw'), 'no independent lon stretch')
  // PowerBA globe flat map: full width, uniform scale, lat cropped.
  assert.ok(catalog.includes('const scale=Math.min(w/360,h/142)'), 'globe flat uniform scale')
  assert.ok(!catalog.includes('(lon+180)/360*avail'), 'no panel-width squeeze')
  // Bklit globe flat map centres on the card it is sized for.
  assert.ok(catalog.includes('return[w/2+x*s,h/2-y*s]'), 'bklit flat centred on card')
  assert.ok(!catalog.includes('globeFrame(w,h).avail/2+x*s'), 'no avail-centre crop')
})
