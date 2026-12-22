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
  convertPage,
  docStyleScope,
  formatWithString,
  getStyle,
  renderAnimated,
  setStyle,
  FIDELITY,
  KPI_THEMES,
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

// ---------------------------------------------------------------------------
// Chart-support matrix (21 Dec 2026): every fidelity type and all 48
// Animated charts + 7 effects render real data — no "No data", no NaN /
// Infinity, no negative geometry — across the data shapes real visuals
// produce (signed, zero, single point, text-only slicer/table, numeric
// year labels, blanks, many categories, small cards).
const MATRIX_DATASETS: Record<string, string> = {
  normal: 'Cat,Sales,Qty\nAlpha,100,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n',
  single: 'Cat,Sales\nAlpha,100\n',
  negative: 'Cat,Sales\nAlpha,-100\nBeta,160\nGamma,-90\nDelta,220\n',
  allNegative: 'Cat,Sales\nAlpha,-100\nBeta,-160\n',
  zero: 'Cat,Sales\nAlpha,0\nBeta,0\n',
  textOnly: 'Name,City\nAlpha,Jakarta\nBeta,Bandung\n',
  slicerText: 'Region\nNorth\nSouth\nEast\n',
  numericYear: 'Year,Sales\n2023,100\n2024,160\n2025,90\n',
  card: 'Sales\n1234567\n',
  gauge: 'Value,Min,Max,Target\n42,0,100,80\n',
  parenNegative: 'Cat,Sales\nAlpha,"(1,234)"\nBeta,"2,500"\nGamma,12\n',
  blanks: 'Cat,Sales\nAlpha,\nBeta,160\nGamma,(Blank)\n',
  many: 'Cat,Sales\n' + Array.from({ length: 60 }, (_, i) => `C${i},${(i * 37) % 500 + 10}`).join('\n') + '\n',
  tiny: 'Cat,Sales\nAlpha,0.001\nBeta,0.002\n',
}

function assertCleanSvg(svg: string, what: string) {
  assert.ok(svg.startsWith('<svg'), what)
  assert.ok(!svg.includes('No data'), `${what}: No data`)
  assert.ok(!/NaN|Infinity|undefined/.test(svg), `${what}: NaN/Infinity`)
  assert.ok(!/(width|height|r)="-\d/.test(svg), `${what}: negative geometry`)
}

test('matrix: 48 animated + 7 effects x every data shape x sizes render clean', () => {
  for (const [name, csv] of Object.entries(MATRIX_DATASETS)) {
    const d = chartData(csv)
    for (const id of [...ANIMATED_CHARTS.map((c) => c.id), ...ANIMATED_EFFECTS.map((e) => e.id)])
      for (const [w, h] of [[420, 300], [160, 100], [80, 60]] as const)
        assertCleanSvg(renderAnimated(id, d, { width: w, height: h, title: id }), `${name}/${id}@${w}x${h}`)
  }
})

test('matrix: every fidelity visualType maps to a chart that renders its data', () => {
  for (const t of FIDELITY_VISUAL_TYPES) {
    const id = animatedFor(t)
    assert.ok(ANIMATED_CHARTS.some((c) => c.id === id), `${t} -> ${id}`)
    for (const csv of [MATRIX_DATASETS.normal, MATRIX_DATASETS.textOnly, MATRIX_DATASETS.negative])
      assertCleanSvg(renderAnimated(id, chartData(csv), { width: 420, height: 300, title: t }), `${t}->${id}`)
  }
  // Types that used to fall through to a generic bar chart.
  assert.equal(animatedFor('powerApps'), 'table')
  assert.equal(animatedFor('powerAutomate'), 'table')
  assert.equal(animatedFor('aiNarratives'), 'table')
  assert.equal(animatedFor('hundredPercentStackedAreaChart'), 'area')
  assert.equal(animatedFor('listSlicer'), 'slicerpanel')
  assert.equal(animatedFor('textSlicer'), 'slicerpanel')
  assert.equal(animatedFor('scorecard'), 'kpi')
})

test('matrix: real labels/values survive (text, year, gauge min/max, multi-series)', () => {
  const slicer = renderAnimated('slicerpanel', chartData(MATRIX_DATASETS.slicerText), { width: 420, height: 300 })
  assert.ok(slicer.includes('North') && slicer.includes('South'), 'slicer labels')
  const table = renderAnimated('table', chartData(MATRIX_DATASETS.textOnly), { width: 420, height: 300 })
  assert.ok(table.includes('Jakarta') && table.includes('Bandung'), 'text table cells')
  const year = chartData(MATRIX_DATASETS.numericYear)
  assert.deepEqual(year.labels, ['2023', '2024', '2025'])
  assert.equal(year.series.length, 1)
  assert.ok(renderAnimated('bar', year, { width: 420, height: 300 }).includes('2024'), 'year axis label')
  const gauge = renderAnimated('gauge', chartData(MATRIX_DATASETS.gauge), { width: 420, height: 300 })
  assert.ok(gauge.includes('42'), 'gauge value')
  const paren = chartData(MATRIX_DATASETS.parenNegative)
  assert.deepEqual(paren.series[0].values, [-1234, 2500, 12])
  // Multi-series bar/line keep every measure (grouped bars, extra lines).
  const multi = chartData('Cat,A,B,C\nX,10,20,30\nY,15,25,35\n')
  assert.ok(renderAnimated('bar', multi, { width: 420, height: 300 }).includes('C: 30'), 'bar 3rd series')
  assert.ok(renderAnimated('line', multi, { width: 420, height: 300 }).includes('<title>C</title>'), 'line 3rd series')
  // Designs that change geometry, not just the corner label.
  assert.ok(renderAnimated('bar', data, { width: 420, height: 300, design: 'Horizontal' }).includes('Jan'))
  for (const c of ANIMATED_CHARTS)
    for (const design of designsFor(c.id))
      for (const theme of Object.keys(ANIMATED_THEMES))
        assertCleanSvg(
          renderAnimated(c.id, chartData(MATRIX_DATASETS.negative), { width: 420, height: 300, design, theme }),
          `${c.id}/${design}/${theme}`,
        )
})

test('KPI Card: all 12 PowerBA designs render distinctly', () => {
  const svgs = ANIMATED_DESIGNS.kpi.map((design) =>
    renderAnimated('kpi', data, { width: 430, height: 240, design }))
  assert.equal(new Set(svgs).size, 12)
  for (const [i, design] of ANIMATED_DESIGNS.kpi.entries()) {
    assert.ok(KPI_THEMES[design], design)
    assert.ok(svgs[i].includes(KPI_THEMES[design].ink), design)
  }
  assert.ok(svgs[ANIMATED_DESIGNS.kpi.indexOf('IBCS')].includes('Actual vs target'))
  assert.ok(svgs[ANIMATED_DESIGNS.kpi.indexOf('Pastel')].includes('Target'))
  assert.ok(svgs[ANIMATED_DESIGNS.kpi.indexOf('Mint')].includes('of target'))
})

test('percent title over currency value does not explode; top table sorts by sales', () => {
  const card = renderAnimated('card', chartData('Margin %,Total Sales\n457432,457432'), { title: 'Margin %', width: 300, height: 180 })
  assert.ok(!card.includes('45,743,200%'), card)
  const table = renderAnimated('table', chartData('Product,Units,Sales\nA,9,100\nB,1,900\nC,5,300'), { title: 'Top products', width: 420, height: 260 })
  assert.ok(table.indexOf('>B<') < table.indexOf('>C<') && table.indexOf('>C<') < table.indexOf('>A<'), table)
})

test('bklit effects: gradients, datum hover, smooth area, donut center label', () => {
  const bar = renderAnimated('bar', data, { title: 'Sales', width: 560, height: 320 })
  assert.ok(bar.includes('linearGradient') && bar.includes('datum') && bar.includes('rx="6"'))
  const area = renderAnimated('area', data, { title: 'Sales', width: 560, height: 320 })
  assert.ok(area.includes(' C') && area.includes('url(#pba-g'))
  const ring = renderAnimated('ring', chartData('Channel,Sales\nRetail,351200\nOnline,72100\nOutlet,34100'), { title: 'Sales by channel', width: 560, height: 420 })
  assert.ok(ring.includes('>Sales<') && ring.includes('datum'))
})

test('gradient ids are unique per render; donut legend shows share', () => {
  const a = renderAnimated('bar', data, { width: 420, height: 300 })
  const b = renderAnimated('bar', data, { width: 420, height: 300 })
  const idOf = (svg: string) => /linearGradient id="([^"]+)"/.exec(svg)?.[1]
  assert.ok(idOf(a) && idOf(b) && idOf(a) !== idOf(b), `${idOf(a)} vs ${idOf(b)}`)
  assert.ok(a.includes(`url(#${idOf(a)})`))
  const ring = renderAnimated('ring', chartData('Channel,Sales\nRetail,75\nOnline,25'), { width: 560, height: 420 })
  assert.ok(ring.includes('75.0%') && ring.includes('25.0%'), ring)
})

test('percent values never explode 100x', () => {
  assert.ok(Math.abs(chartData('Cat,Margin\nA,45.3%\nB,10%').series[0].values[0] - 0.453) < 1e-9)
  assert.equal(formatWithString(0.453, '0.0%'), '45.3%')
  assert.equal(formatWithString(-0.123, '+0.0%;-0.0%'), '-12.3%')
  assert.equal(formatWithString(0.123, '+0.0%;-0.0%'), '+12.3%')
  const axis = renderAnimated('bar', chartData('Cat,Margin %\nA,0.45\nB,0.2'), { width: 420, height: 300, formats: { 'Margin %': '0.0%' } })
  assert.ok(axis.includes('45.0%') && !axis.includes('4500'), axis)
})

test('time labels render chronologically; table never sorts by metadata', () => {
  const line = renderAnimated('line', chartData('Month,Sales\nDec,3\nJan,1\nApr,2'), { width: 560, height: 320 })
  assert.ok(line.indexOf('>Jan<') < line.indexOf('>Apr<') && line.indexOf('>Apr<') < line.indexOf('>Dec<'), line)
  const table = renderAnimated('table', chartData('Product,Rank,Units\nA,1,9\nB,2,90\nC,3,30'), { width: 420, height: 260 })
  assert.ok(table.indexOf('>B<') < table.indexOf('>C<') && table.indexOf('>C<') < table.indexOf('>A<'), table)
})

test('style is per document and Back to Fidelity overrides a converted page', () => {
  const store = new Map<string, string>()
  const g = globalThis as Record<string, unknown>
  const orig = g.localStorage
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  }
  try {
    const docA = `${docStyleScope('/a/report.pbip')}::Report`
    const docB = `${docStyleScope('/b/report.pbip')}::Report`
    assert.notEqual(docA, docB)
    convertPage(docA, 'Page 1', 'animated')
    assert.equal(getStyle(docA, 'Page 1', 'v1').mode, 'animated')
    assert.equal(getStyle(docB, 'Page 1', 'v1').mode, 'fidelity')
    setStyle(docA, 'Page 1', 'v1', FIDELITY)
    assert.equal(getStyle(docA, 'Page 1', 'v1').mode, 'fidelity')
    assert.equal(getStyle(docA, 'Page 1', 'v2').mode, 'animated')
    convertPage(docA, 'Page 1', 'fidelity')
    assert.equal(getStyle(docA, 'Page 1', 'v2').mode, 'fidelity')
  } finally {
    g.localStorage = orig
  }
})

// ---------------------------------------------------------------------------
// Hover model (bklit parity): category + series + formatted values for
// every chart type, geometry snapping, and the bklit island gate.
import { bklitFits, bklitHasTooltip, hoverIndexAt, hoverLayout, hoverPoints } from '../src/lib/animated.ts'

test('hover: every chart type exposes category + series + formatted value', () => {
  const d = chartData('Cat,Sales,Qty\nAlpha,1234567,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n')
  for (const c of ANIMATED_CHARTS) {
    const pts = hoverPoints(c.id, d, { height: 300, title: c.label, formats: { Sales: '$#,0' } })
    assert.ok(pts.length >= 1, `${c.id}: no hover points`)
    for (const pt of pts) {
      assert.ok(pt.label.length > 0, `${c.id}: empty label`)
      assert.ok(pt.rows.length >= 1, `${c.id}/${pt.label}: no rows`)
      assert.ok(pt.detail.includes(':'), `${c.id}/${pt.label}: detail`)
    }
  }
  const bar = hoverPoints('bar', d, { formats: { Sales: '$#,0' } })
  assert.equal(bar[0].label, 'Alpha')
  assert.deepEqual(bar[0].rows.map((r) => [r.name, r.value]), [['Sales', '$1,234,567'], ['Qty', '10']])
  // Percent measures format as percent, never 100x.
  const pct = hoverPoints('bar', chartData('Cat,Margin %\nA,0.453\nB,0.2\n'), { formats: { 'Margin %': '0.0%' } })
  assert.equal(pct[0].rows[0].value, '45.3%')
  // Single category and >40 categories still hover (old cap dropped both).
  assert.equal(hoverPoints('bar', chartData('Cat,Sales\nOnly,5\n')).length, 1)
  const many = chartData('Cat,Sales\n' + Array.from({ length: 60 }, (_, i) => `C${i},${i + 1}`).join('\n'))
  assert.equal(hoverPoints('line', many).length, 60)
})

test('hover: share charts sort largest-first with share row and cross-filter position', () => {
  const d = chartData('Channel,Sales\nRetail,75\nOnline,200\nOutlet,25\n')
  const pie = hoverPoints('pie', d)
  assert.deepEqual(pie.map((p) => p.label), ['Online', 'Retail', 'Outlet'])
  assert.deepEqual(pie.map((p) => p.index), [0, 1, 2])
  assert.equal(pie[0].rows.at(-1)?.name, 'Share')
  assert.equal(pie[0].rows.at(-1)?.value, '66.7%')
  // Angle geometry: top slice is the first (largest), centre is no datum.
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.15), 0)
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.52), null)
  // Treemap aggregates past 11 into a non-clickable Other.
  const tm = hoverPoints('treemap', chartData('Cat,Sales\n' + Array.from({ length: 20 }, (_, i) => `C${i},${100 - i}`).join('\n')))
  assert.equal(tm.length, 12)
  assert.equal(tm.at(-1)?.label, 'Other')
  assert.equal(tm.at(-1)?.index, null)
})

test('hover: time order, table drawn order, gauge and KPI points', () => {
  const line = hoverPoints('line', chartData('Month,Sales\nDec,3\nJan,1\nApr,2\n'))
  assert.deepEqual(line.map((p) => p.label), ['Jan', 'Apr', 'Dec'])
  assert.deepEqual(line.map((p) => p.index), [1, 2, 0], 'cross-filter index stays the data position')
  const table = hoverPoints('table', chartData('Product,Units,Sales\nA,9,100\nB,1,900\nC,5,300\n'), { height: 300 })
  assert.deepEqual(table.map((p) => p.label), ['B', 'C', 'A'], 'tooltip names the drawn row')
  assert.ok(table[0].rows.some((r) => r.name === 'Sales' && r.value === '900'))
  const gauge = hoverPoints('gauge', chartData('Value,Min,Max,Target\n42,0,100,80\n'))
  assert.equal(gauge.length, 1)
  assert.deepEqual(gauge[0].rows.map((r) => r.value), ['42', '0', '100', '80'])
  const kpi = hoverPoints('kpi', chartData('Sales,Qty\n100,5\n'))
  assert.deepEqual(kpi.map((p) => p.label), ['Sales', 'Qty'])
  const text = hoverPoints('table', chartData('Name,City\nAlpha,Jakarta\nBeta,Bandung\n'), { height: 300 })
  assert.equal(text[0].rows[0].value, 'Jakarta')
})

test('hover: geometry snaps by layout (x slots, y rows, grid, ring)', () => {
  const d = chartData('Cat,Sales\nA,10\nB,20\nC,30\nD,40\n')
  const bar = hoverPoints('bar', d)
  assert.equal(hoverLayout('bar', 'Horizontal'), 'y')
  assert.equal(hoverLayout('funnel'), 'y')
  assert.equal(hoverLayout('pie'), 'angle')
  assert.equal(hoverIndexAt('bar', bar, 0.99, 0.5, { width: 420 }), 3)
  assert.equal(hoverIndexAt('bar', bar, 0.2, 0.5, { width: 420 }), 0)
  const funnel = hoverPoints('funnel', d, { height: 300 })
  assert.equal(hoverIndexAt('funnel', funnel, 0.5, 0.95, { height: 300 }), funnel.length - 1)
  const heat = hoverPoints('heatmap', chartData('Cat,Sales\n' + Array.from({ length: 16 }, (_, i) => `C${i},${i}`).join('\n')))
  assert.equal(hoverIndexAt('heatmap', heat, 0.99, 0.99, { width: 400, height: 300 }), 15)
  const radial = hoverPoints('radial', d)
  assert.equal(hoverIndexAt('radial', radial, 0.5, 0.06), 0, 'outer ring first')
  assert.equal(hoverIndexAt('radial', radial, 0.5, 0.52), radial.length - 1, 'centre is the innermost ring')
})

test('bklit gate: islands only when every category and measure is drawn', () => {
  const two = chartData('Month,Sales,Qty\nJan,100,10\nFeb,160,14\n')
  assert.ok(bklitFits('area', two) && bklitFits('line', two) && bklitFits('composed', two))
  assert.ok(!bklitFits('bar', two), 'bar island drops the second measure')
  assert.ok(!bklitFits('scatter', two), 'scatter island is time-scatter, not x/y')
  const many = chartData('Cat,Sales\n' + Array.from({ length: 30 }, (_, i) => `C${i},${i + 1}`).join('\n'))
  assert.ok(!bklitFits('line', many), 'monthRows truncates past 18')
  assert.ok(!bklitFits('bar', many), 'bar island aggregates past 7')
  assert.ok(bklitFits('bar', chartData('Cat,Sales\nA,1\nB,2\n')))
  // Fabricated catalog compositions never run on real data.
  for (const id of ['gauge', 'boxplot', 'waterfall', 'heatmap', 'gantt', 'choropleth', 'globebklit', 'sankey', 'sunburst', 'treemap', 'kpi', 'table'])
    assert.ok(!bklitFits(id, two), id)
  // Negative slices are filtered out of share islands.
  assert.ok(!bklitFits('pie', chartData('Cat,Sales\nA,-5\nB,10\n')))
  assert.ok(bklitFits('pie', chartData('Cat,Sales\nA,5\nB,10\n')))
  // Islands with their own data panel vs Svelte-tooltip islands.
  for (const id of ['area', 'bar', 'line', 'composed', 'candlestick', 'scatter', 'profitloss', 'live', 'particle'])
    assert.ok(bklitHasTooltip(id), id)
  for (const id of ['pie', 'ring', 'radial', 'radar', 'funnel', 'sparkline'])
    assert.ok(!bklitHasTooltip(id), id)
})
