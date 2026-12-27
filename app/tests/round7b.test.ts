import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chartData, formatWithString, renderAnimated, resolveStyle, styleForChartChange,
  utilityOverlaySvg, type VisualStyle,
} from '../src/lib/animated.ts'
import { compactValue, separatedValue } from '../src/lib/displayValue.ts'
import { geoCoverage } from '../src/lib/geo.ts'
import { nextPointSelection } from '../src/lib/canvasEdit.ts'

test('legend: category legend carries source index + label (small slice clickable, re-click clears)', () => {
  const data = chartData('Category,Sales\nTiny,1\nBig,100000\nMid,5000\n')
  for (const chart of ['pie', 'rose']) {
    const svg = renderAnimated(chart, data, { width: 600, height: 400 })
    const pairs = [...svg.matchAll(/data-legend-index="(\d+)" data-legend-label="([^"]+)"/g)]
      .map((m) => [Number(m[1]), m[2]] as const)
    assert.ok(pairs.length >= 3, `${chart} legend items`)
    for (const [index, label] of pairs) assert.equal(data.labels[index], label, chart)
    assert.ok(pairs.some(([, label]) => label === 'Tiny'), `${chart} small slice in legend`)
  }
  // Plain re-click of the isolated category clears; ctrl adds.
  assert.deepEqual(nextPointSelection([0], 0, false), [])
  assert.deepEqual(nextPointSelection([0], 2, true), [0, 2])
})

test('legend: series legend is clickable only for legend-field series', () => {
  const data = chartData('Month,West,East\nJan,10,20\nFeb,30,40\n')
  const plain = renderAnimated('bar', data, { width: 600, height: 400 })
  assert.ok(!plain.includes('data-legend-series'), 'measure series: no fake legend identity')
  const legend = renderAnimated('bar', data, { width: 600, height: 400, legendSeries: true })
  assert.ok(legend.includes('data-legend-series="0" data-legend-label="West"'))
  assert.ok(legend.includes('data-legend-series="1" data-legend-label="East"'))
})

test('legend: utility legend chips cross-filter their category', () => {
  const data = chartData('Category,Sales\nTiny,1\nBig,100000\n')
  const svg = utilityOverlaySvg('pie', data, {
    width: 600, height: 400, utilities: ['legend'],
  })
  assert.ok(svg.includes('data-legend-index="0" data-legend-label="Tiny"'), svg.slice(0, 300))
  assert.ok(svg.includes('pointer-events:auto'), 'chip re-enables events inside the none overlay')
})

test('format: one display unit on card/axis/label/tooltip/legend/centre, separators in table', () => {
  assert.equal(compactValue(5483383), '5.5M')
  assert.equal(compactValue(457432), '457.4K')
  assert.equal(compactValue(5483), '5.5K')
  assert.equal(compactValue(374), '374')
  assert.equal(separatedValue(5483383), '5,483,383')
  // Model format strings follow the same unit, currency kept.
  assert.equal(formatWithString(5483383, '$#,0'), '$5.5M')
  assert.equal(formatWithString(5483, '#,0'), '5.5K')
  assert.equal(formatWithString(374, '#,0'), '374')
  // Exact (table cells) keeps full separated digits.
  assert.equal(formatWithString(5483383, '#,0', true), '5,483,383')
  assert.equal(formatWithString(5483383, null, true), '5,483,383')
  // Card, donut centre and legend all read the same unit for one value.
  const card = renderAnimated('card', chartData('Sales\n5483383\n'), {
    width: 300, height: 160, formats: { Sales: '$#,0' },
  })
  assert.ok(card.includes('$5.5M'), 'card display unit')
  assert.ok(!card.includes('5,483,383') && !card.includes('5483383<'), 'no raw/separated mix on card')
  const donut = renderAnimated('pie', chartData('Category,Sales\nA,5483383\nB,1000000\n'), {
    width: 600, height: 400, design: 'Donut', formats: { Sales: '$#,0' },
  })
  assert.ok(donut.includes('$6.5M'), 'centre total display unit')
  assert.ok(donut.includes('A $5.5M'), 'legend same unit')
  assert.ok(!donut.includes('5,483,383'), 'no separated value beside compact centre')
  const table = renderAnimated('table', chartData('Category,Sales\nA,5483383\n'), {
    width: 400, height: 300, formats: { Sales: '#,0' },
  })
  assert.ok(table.includes('5,483,383'), 'table keeps exact separated value')
})

test('glow scope: page default never paints design/effect onto other visuals', () => {
  const pageGlow: VisualStyle = {
    mode: 'animated', chart: 'rose', design: 'Glow', effect: 'fx-glow',
    gaugeVariant: null, theme: 'Ocean', utilities: ['legend'],
  }
  const inherited = resolveStyle(undefined, pageGlow)
  assert.equal(inherited.design, null)
  assert.equal(inherited.effect, null)
  assert.equal(inherited.chart, null)
  assert.equal(inherited.theme, 'Ocean', 'page look still inherits')
  const own = resolveStyle({ ...pageGlow, chart: 'bar' }, undefined)
  assert.equal(own.design, 'Glow', 'own pick stays on its visual')
})

test('glow scope: changing chart type keeps Glow when the new chart owns it (round9)', () => {
  const roseGlow: VisualStyle = {
    mode: 'animated', chart: 'rose', design: 'Glow', effect: 'fx-glow',
    gaugeVariant: null, theme: 'Ocean', utilities: ['legend'],
  }
  const bar = styleForChartChange(roseGlow, 'bar')
  assert.equal(bar.chart, 'bar')
  assert.equal(bar.design, 'Glow', 'Glow design kept on bar')
  assert.equal(bar.effect, 'fx-glow', 'Warm Glow effect kept on bar')
  assert.equal(bar.theme, 'Ocean')
  const same = styleForChartChange(roseGlow, 'rose')
  assert.equal(same.design, 'Glow', 're-picking same chart keeps its design')
})

test('rose: saturated petals on pastel theme, full opacity, centre total is the sum', () => {
  const data = chartData('Category,Sales\nA,300\nB,200\nC,100\nD,50\n')
  const svg = renderAnimated('rose', data, {
    width: 500, height: 380, title: 'Rose', theme: 'Pastel',
  })
  const petals = [...svg.matchAll(/class="pop datum"[^>]*fill="([^"]+)" opacity="([^"]+)"/g)]
  assert.equal(petals.length, 4)
  for (const [, fill, opacity] of petals) {
    assert.equal(opacity, '1', 'no translucent washout')
    assert.ok(!['#93c5fd', '#6ee7b7', '#fcd34d', '#c4b5fd'].includes(fill), `pastel fill ${fill}`)
  }
  assert.ok(svg.includes('data-value="650"'), 'centre total = 300+200+100+50')
  assert.ok(svg.includes('data-legend-label="A"'), 'legend labels present')
})

test('globe guard: non-geo categories never qualify for pins/panel/legend', () => {
  assert.equal(geoCoverage(4, 0), false, 'no matches')
  assert.equal(geoCoverage(4, 1), false, 'one coincidental place match')
  assert.equal(geoCoverage(4, 2), true, 'half geographic')
  assert.equal(geoCoverage(13, 13), true, 'store cities')
  assert.equal(geoCoverage(0, 0), false, 'empty')
})
