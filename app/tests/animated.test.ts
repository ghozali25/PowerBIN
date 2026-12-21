import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ANIMATED_CHARTS,
  ANIMATED_DESIGNS,
  ANIMATED_EFFECTS,
  ANIMATED_THEMES,
  GAUGE_VARIANTS,
  designsFor,
  animatedFor,
  FIDELITY_VISUAL_TYPES,
  chartData,
  renderAnimated,
} from '../src/lib/animated.ts'

const data = chartData('Month,Sales,Qty\nJan,100,10\nFeb,160,14\nMar,90,8\nApr,220,20\n')

test('registry holds full PowerBA visuals+designs catalog and Power BI standards', () => {
  // 25 bklit TYPES + 18 visuals.html-only cards + card/multirow/table/matrix/decomposition
  assert.equal(ANIMATED_CHARTS.length, 48)
  assert.equal(ANIMATED_EFFECTS.length, 7)
  assert.equal(GAUGE_VARIANTS.length, 13)
  assert.equal(Object.keys(ANIMATED_THEMES).length, 8)
  const ids = ANIMATED_CHARTS.map((c) => c.id)
  for (const id of ['area','bar','boxplot','candlestick','choropleth','composed','funnel','gantt','gauge','globe','globebklit','heatmap','line','live','particle','pie','profitloss','radar','radial','ring','sankey','scatter','sparkline','sunburst','waterfall',
    'chord','treemap','bullet','calendar','wordcloud','network','parallel','stream','activity','horizon','ridge','lollipop','rose','linear','datepicker','slicerpanel','kpi','pictogram',
    'card','multirow','table','matrix','decomposition'])
    assert.ok(ids.includes(id), id)
  // designs.html selectors
  assert.equal(ANIMATED_DESIGNS.kpi.length, 12)
  assert.equal(ANIMATED_DESIGNS.composed.length, 5)
  assert.equal(ANIMATED_DESIGNS.datepicker.length, 6)
  assert.equal(ANIMATED_DESIGNS.activity.length, 4)
  assert.equal(ANIMATED_DESIGNS.slicerpanel.length, 4)
  assert.equal(ANIMATED_DESIGNS.linear.length, 6)
  for (const c of ANIMATED_CHARTS) assert.ok(designsFor(c.id).length >= 3, c.id)
})

test('fidelity counterparts map, table/slicer stay fidelity', () => {
  assert.equal(animatedFor('columnChart'), 'bar')
  assert.equal(animatedFor('donutChart'), 'ring')
  assert.equal(animatedFor('gauge'), 'gauge')
  assert.equal(animatedFor('cardVisual'), 'card')
  assert.equal(animatedFor('kpi'), 'kpi')
  assert.equal(animatedFor('multiRowCard'), 'multirow')
  assert.equal(animatedFor('tableEx'), 'table')
  assert.equal(animatedFor('pivotTable'), 'matrix')
  assert.equal(animatedFor('treemap'), 'treemap')
  assert.equal(animatedFor('decompositionTreeVisual'), 'decomposition')
  assert.equal(animatedFor('slicer'), 'slicerpanel')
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
  assert.ok(renderAnimated('card', data, { width: 300, height: 160 }).includes('220'))
  assert.ok(renderAnimated('kpi', data, { width: 300, height: 180, design: 'Navy' }).includes('countup'))
  for (const c of ANIMATED_CHARTS)
    for (const design of designsFor(c.id)) {
      const svg = renderAnimated(c.id, data, { width: 420, height: 300, design, theme: 'Ocean' })
      assert.ok(svg.startsWith('<svg') && svg.length > 400, `${c.id}/${design}`)
    }
})

test('effects are live rAF canvas loops ported from PowerBA, not static dots', async () => {
  const { startEffect, FX_IDS } = await import('../src/lib/fx.ts')
  assert.equal(FX_IDS.length, 7)
  // Fake canvas/context recording draw calls; fake rAF we pump manually.
  let frames = 0
  const queue: ((t: number) => void)[] = []
  const g = globalThis as Record<string, unknown>
  const origRaf = g.requestAnimationFrame
  const origCancel = g.cancelAnimationFrame
  g.requestAnimationFrame = (cb: (t: number) => void) => queue.push(cb)
  g.cancelAnimationFrame = () => {}
  try {
    for (const id of FX_IDS) {
      let draws = 0
      const ctx = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'createLinearGradient' || prop === 'createRadialGradient')
              return () => ({ addColorStop: () => {} })
            return () => {
              draws++
            }
          },
          set: () => true,
        },
      )
      const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement
      const stop = startEffect(canvas, id, data, { width: 400, height: 300, title: 'T' })
      // Pump 3 frames: each frame must draw and schedule the next.
      for (let i = 0; i < 3; i++) {
        const cb = queue.shift()
        assert.ok(cb, `${id} scheduled frame ${i}`)
        cb(1000 + i * 16)
        frames++
      }
      assert.ok(draws > 20, `${id} drew ${draws} calls over 3 frames`)
      stop()
      queue.length = 0
    }
  } finally {
    g.requestAnimationFrame = origRaf
    g.cancelAnimationFrame = origCancel
  }
  assert.equal(frames, 21)
  // No static SVG effect overlay remains in the renderer.
  const svg = renderAnimated('pie', data, { width: 400, height: 300, effect: 'fx-sparks' })
  assert.ok(!svg.includes('animation:pulse'), 'static spark dots gone')
})

test('DashboardView coverage: every fidelity type + all 48 charts render, no fallback', () => {
  for (const t of FIDELITY_VISUAL_TYPES) {
    const id = animatedFor(t)
    assert.ok(ANIMATED_CHARTS.some((c) => c.id === id), `${t} -> ${id}`)
    const svg = renderAnimated(id, data, { width: 420, height: 300, title: t })
    assert.ok(svg.startsWith('<svg') && svg.length > 400, t)
  }
  // unknown/custom visual types still render a chart, never a label
  assert.ok(ANIMATED_CHARTS.some((c) => c.id === animatedFor('someCustomVisual')))
  // KPI delta + sparkline present
  const kpi = renderAnimated('kpi', data, { width: 360, height: 200 })
  assert.ok(kpi.includes('vs previous') && kpi.includes('countup'))
  // globe renders markers + legend
  assert.ok(renderAnimated('globe', data, { width: 420, height: 320 }).includes('Jan'))
})
