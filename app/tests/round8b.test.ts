import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chartData, formatWithString, hoverPoints, renderAnimated,
} from '../src/lib/animated.ts'
import {
  axisCompactFormatter, axisFormatterFor, compactStatDisplay, compactValue,
} from '../src/lib/displayValue.ts'
import { drawWarmGlow } from '../src/lib/fx.ts'
import { geoFallbackRows } from '../src/lib/geo.ts'
import { slicerOptionLabel } from '../src/lib/dashboard.ts'

test('warm glow: overlay only, no polygon, grid or labels of its own', () => {
  const calls: string[] = []
  const ctx = {
    createRadialGradient: () => ({ addColorStop: () => {} }),
    beginPath: () => calls.push('beginPath'),
    arc: () => calls.push('arc'),
    fill: () => calls.push('fill'),
    stroke: () => calls.push('stroke'),
    moveTo: () => calls.push('moveTo'),
    lineTo: () => calls.push('lineTo'),
    closePath: () => calls.push('closePath'),
    fillText: () => calls.push('fillText'),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  }
  drawWarmGlow(ctx as never, 600, 400, 30, 1000)
  assert.ok(calls.includes('arc') && calls.includes('fill'), 'glow drawn')
  // The orange-triangle bug: a radar polygon (moveTo/lineTo/closePath)
  // plus category labels (fillText) painted over the real chart.
  for (const banned of ['moveTo', 'lineTo', 'closePath', 'fillText'])
    assert.ok(!calls.includes(banned), `no ${banned}`)
})

test('warm glow: chart under the effect keeps one legend and single labels', () => {
  const data = chartData('Category,Sales\nAlpha,300\nBeta,200\nGamma,100\n')
  const svg = renderAnimated('pie', data, {
    width: 600, height: 400, design: 'Donut', effect: 'fx-glow',
  })
  for (const label of ['Alpha', 'Beta', 'Gamma']) {
    const legend = svg.split(`data-legend-label="${label}"`).length - 1
    assert.equal(legend, 1, `${label} legend exactly once`)
  }
})

test('globe: non-geographic categories render ranked list, no empty sphere', () => {
  const data = chartData('Product,Sales\nSoap,100\nShampoo,300\nToothpaste,200\n')
  for (const chart of ['globe', 'globebklit']) {
    const svg = renderAnimated(chart, data, { width: 600, height: 400 })
    assert.ok(svg.includes('data-geo-fallback="list"'), `${chart} list fallback`)
    assert.ok(svg.includes('Categories are not geographic'), chart)
    assert.ok(!svg.includes('data-facing-panel'), `${chart} no facing panel`)
    assert.ok(!svg.includes('pin-head'), `${chart} no invented pins`)
    assert.ok(!svg.includes('globe-sphere'), `${chart} no empty sphere`)
    // Ranked largest-first, every row cross-filters its source index.
    const rows = [...svg.matchAll(/data-legend-index="(\d+)" data-legend-label="([^"]+)"/g)]
      .map((m) => [Number(m[1]), m[2]] as const)
    assert.deepEqual(rows, [[1, 'Shampoo'], [2, 'Toothpaste'], [0, 'Soap']], chart)
    assert.ok(svg.includes('300 · 50.0%'), `${chart} value + share`)
  }
  // Hover centre is the drawn ranked row, not a sphere position.
  const pts = hoverPoints('globe', data, { width: 600, height: 400 })
  const shampoo = pts.find((p) => p.label === 'Shampoo')!
  const soap = pts.find((p) => p.label === 'Soap')!
  assert.ok(shampoo.at && soap.at && shampoo.at.y < soap.at.y, 'ranked hover rows')
})

test('globe: geographic categories still draw sphere + facing panel', () => {
  const data = chartData('Country,Sales\nIndonesia,300\nMalaysia,200\nSingapore,100\n')
  const svg = renderAnimated('globe', data, { width: 600, height: 400 })
  assert.ok(!svg.includes('data-geo-fallback'), 'no list for countries')
  assert.ok(svg.includes('data-facing-panel'), 'facing panel kept')
  assert.ok(svg.includes('pin-head'), 'pins kept')
})

test('geo fallback rows: ranked, share/bar fractions, source index kept', () => {
  const rows = geoFallbackRows([
    { label: 'A', value: -50, sourceIndex: 0 },
    { label: 'B', value: 150, sourceIndex: 1 },
    { label: 'C', value: 100, sourceIndex: 2 },
  ])
  assert.deepEqual(rows.map((r) => r.label), ['B', 'C', 'A'])
  assert.equal(rows[0].share, 0.5)
  assert.equal(rows[0].bar, 1)
  assert.equal(rows[2].sourceIndex, 0)
  assert.ok(Math.abs(rows[2].bar - 1 / 3) < 1e-9)
})

test('format: one Power BI display unit (K/M/bn/T) everywhere', () => {
  assert.equal(compactValue(457432), '457.4K')
  assert.equal(compactValue(5483383), '5.5M')
  assert.equal(compactValue(2500000000), '2.5bn') // never Intl "2.5B"
  assert.equal(compactValue(1000000), '1.0M') // never bare "1M"
  assert.equal(compactValue(1500000000000), '1.5T')
  assert.equal(compactValue(1500000000000000), '1,500.0T') // separators kept
  assert.equal(compactValue(999950), '1.0M') // promotes, never 1000.0K
  assert.equal(compactValue(999949), '999.9K')
  assert.equal(compactValue(-2500000000), '-2.5bn')
  assert.equal(compactValue(374), '374')
  assert.equal(slicerOptionLabel('2129759.3219999894'), '2.1M')
})

test('format: axis ticks share one unit, donut centre matches axis', () => {
  const axis = axisCompactFormatter(2500000000)
  assert.deepEqual(
    [0, 625000000, 1250000000, 1875000000, 2500000000].map(axis),
    ['0.0bn', '0.6bn', '1.3bn', '1.9bn', '2.5bn'],
  )
  // Island axis binding: shared compactValue binds to the tick unit,
  // a custom formatter passes through untouched.
  const bound = axisFormatterFor(compactValue, [0, 625000000, 2500000000])!
  assert.equal(bound(625000000), '0.6bn')
  const custom = (v: number) => `${v}!`
  assert.equal(axisFormatterFor(custom, [1, 2]), custom)
  // Donut centre (NumberFlow scaled display) reconstructs the same
  // string the axis/legend show for the same value.
  for (const v of [457432, 5483383, 1000000, 2500000000, 374]) {
    const d = compactStatDisplay(v)
    const centre = d.value.toLocaleString('en-US', {
      minimumFractionDigits: d.decimals, maximumFractionDigits: d.decimals,
    }) + d.suffix
    assert.equal(centre, compactValue(v), `centre vs axis for ${v}`)
  }
  // SVG bar axis: bn ticks only, no M/bn mix along one axis.
  const bar = renderAnimated('bar', chartData('Category,Sales\nA,2500000000\nB,1250000000\n'), {
    width: 600, height: 400, formats: { Sales: '$#,0' },
  })
  assert.ok(bar.includes('$2.5bn'), 'axis top tick')
  assert.ok(!/\$[\d.]+M</.test(bar), 'no M tick beside bn ticks')
  // Donut legend + centre read the same unit as the axis.
  const donut = renderAnimated('pie', chartData('Category,Sales\nA,2500000000\nB,500000000\n'), {
    width: 600, height: 400, design: 'Donut', formats: { Sales: '$#,0' },
  })
  assert.ok(donut.includes('A $2.5bn'), 'donut legend bn')
  assert.ok(donut.includes('$3.0bn'), 'donut centre bn')
  assert.ok(!donut.includes('2,500M') && !donut.includes('$2.5B'), 'no M/B mix')
})

test('format: scaled model formats normalize to the shared unit', () => {
  assert.equal(formatWithString(2500000000, '$#,0,,"M"'), '$2.5bn')
  assert.equal(formatWithString(5483383, '#,0,"K"'), '5.5M')
  assert.equal(formatWithString(2500000000, '$#,0.0,,"bn"'), '$2.5bn')
  // Exact (table) cells keep the author's scaled spelling.
  assert.equal(formatWithString(2500000000, '$#,0,,"M"', true), '$2,500M')
  // Dynamic format strings resolve to the same unit, not $5.48M.
  const dyn = 'IF(SELECTEDMEASURE() >= 1000000, "\\$#,0.00,,\\M", "\\$#,0.0,\\K")'
  assert.equal(formatWithString(5483383, dyn), '$5.5M')
  assert.equal(formatWithString(457432, dyn), '$457.4K')
})
