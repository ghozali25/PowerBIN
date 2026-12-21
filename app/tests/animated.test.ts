import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ANIMATED_CHARTS,
  ANIMATED_EFFECTS,
  GAUGE_VARIANTS,
  animatedFor,
  chartData,
  renderAnimated,
} from '../src/lib/animated.ts'

const data = chartData('Month,Sales,Qty\nJan,100,10\nFeb,160,14\nMar,90,8\nApr,220,20\n')

test('registry holds every PowerBA chart, effect and gauge variant', () => {
  assert.equal(ANIMATED_CHARTS.length, 25)
  assert.equal(ANIMATED_EFFECTS.length, 7)
  assert.equal(GAUGE_VARIANTS.length, 13)
  const ids = ANIMATED_CHARTS.map((c) => c.id)
  for (const id of ['area','bar','boxplot','candlestick','choropleth','composed','funnel','gantt','gauge','globe','globebklit','heatmap','line','live','particle','pie','profitloss','radar','radial','ring','sankey','scatter','sparkline','sunburst','waterfall'])
    assert.ok(ids.includes(id), id)
  assert.equal(ANIMATED_CHARTS.filter((c) => c.isNew).length, 10)
})

test('fidelity counterparts map, table/slicer stay fidelity', () => {
  assert.equal(animatedFor('columnChart'), 'bar')
  assert.equal(animatedFor('donutChart'), 'ring')
  assert.equal(animatedFor('gauge'), 'gauge')
  assert.equal(animatedFor('cardVisual'), 'card')
  assert.equal(animatedFor('tableEx'), null)
  assert.equal(animatedFor('slicer'), null)
})

test('csv parsing: labels + numeric series, quoted cells', () => {
  assert.deepEqual(data.labels, ['Jan', 'Feb', 'Mar', 'Apr'])
  assert.equal(data.series.length, 2)
  assert.deepEqual(data.series[0].values, [100, 160, 90, 220])
  const q = chartData('Name,Value\n"a,b",5\n')
  assert.deepEqual(q.labels, ['a,b'])
})

test('every chart, effect and gauge variant renders svg from data', () => {
  for (const c of ANIMATED_CHARTS) {
    const svg = renderAnimated(c.id, data, { width: 420, height: 300, title: c.label })
    assert.ok(svg.startsWith('<svg'), c.id)
    assert.ok(svg.length > 400, c.id)
  }
  for (const e of ANIMATED_EFFECTS) {
    const svg = renderAnimated(e.id, data, { width: 420, height: 300 })
    assert.ok(svg.startsWith('<svg'), e.id)
    const overlay = renderAnimated('bar', data, { width: 420, height: 300, effect: e.id })
    assert.ok(overlay.length > 400, `overlay ${e.id}`)
  }
  for (const v of GAUGE_VARIANTS) {
    const svg = renderAnimated('gauge', data, { width: 420, height: 300, gaugeVariant: v })
    assert.ok(svg.includes(v), v)
  }
  assert.ok(renderAnimated('card', data, { width: 300, height: 160 }).includes('100'))
})
