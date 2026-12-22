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
  countUpText,
  formatWithString,
  renderAnimated,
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

test('matrix: heat-cell values use a high-contrast inline ink, not .l grey', () => {
  // Regression: fill="#fff" lost to the .l class fill (grey-blue on blue,
  // ~2.3:1) and white on the default blue is only ~2.8:1, so heat cells
  // take navy ink via inline style; a dark heat colour flips to white.
  const svg = renderAnimated('matrix', chartData(MATRIX_DATASETS.normal), { width: 560, height: 320 })
  assert.ok(svg.includes('style="fill:#0b2a4a;font-weight:700"'), 'navy heat ink')
  assert.ok(!svg.includes('fill="#fff"'), 'no presentation-attribute fill')
  const ocean = renderAnimated('matrix', chartData(MATRIX_DATASETS.normal), { width: 560, height: 320, theme: 'Ocean' })
  assert.ok(ocean.includes('style="fill:#ffffff;font-weight:700"'), 'white ink on dark heat cells')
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

test('table: month-prefix product names are not months (Top 10 stays sales-descending)', () => {
  // Acme "Top 10 products by sales": the CSV arrives sales-descending, but
  // a prefix month match read "Juniper" as June and re-sorted the table
  // Alder-first (ascending-looking $11.6K, $15.7K, $17.1K…).
  const csv = [
    'Product Name,Total Sales,Units Sold,Margin %',
    'Juniper Synthetic Bag,27670.95,94,0.40',
    'Juniper Bag Liner,18900,106,0.46',
    'Alder Pack 65L,17133.6,67,0.37',
    'Alder Gaiters,15654.1,80,0.55',
    'Alder Approach Shoe,11581.8,62,0.49',
    'Juniper Kids Pack,11435.2,55,0.49',
  ].join('\n')
  const svg = renderAnimated('table', chartData(csv), { width: 620, height: 300 })
  const at = (name: string) => svg.indexOf(name)
  assert.ok(at('Juniper Synthetic Bag') >= 0 && at('Juniper Synthetic Bag') < at('Juniper Bag Liner'), 'largest first')
  assert.ok(at('Juniper Bag Liner') < at('Alder Pack 65L'), 'descending across brands')
  assert.ok(at('Alder Approach Shoe') < at('Juniper Kids Pack'), 'smallest last')
  // Real month labels still sort chronologically, not by value.
  const months = renderAnimated('table', chartData('Month,Sales\nApr,220\nJan,100\nMar,90\nFeb,160\n'), { width: 420, height: 300 })
  assert.ok(months.indexOf('Jan') < months.indexOf('Feb') && months.indexOf('Feb') < months.indexOf('Mar') && months.indexOf('Mar') < months.indexOf('Apr'), 'months chronological')
  const named = renderAnimated('table', chartData('Month,Sales\nApril 2024,220\nJanuary 2024,100\n'), { width: 420, height: 300 })
  assert.ok(named.indexOf('January') < named.indexOf('April'), 'full month names chronological')
})

test('count-up frames keep the final display unit and never go negative', () => {
  // A $25.0K card flashed $1,479.59 mid-animation, and a frame timestamp
  // before the start showed -3.3K.
  assert.equal(countUpText(1479.59, 25030.6, '\\$#,0.00'), '$1.5K')
  assert.equal(countUpText(-3300, 457432.15, '#,0'), '0')
  assert.equal(countUpText(999999, 457432.15, '#,0'), '457.4K')
  assert.equal(countUpText(0.2, 0.453, '0.0%'), '20.0%')
  assert.equal(countUpText(-5, -100, '#,0'), '-5')
  assert.equal(countUpText(5, -100, '#,0'), '0')
})

test('Animated KPI strip: Margin % in the auto title does not percent-format every measure', () => {
  // Edit Animated, Acme Executive Summary cardVisual: auto title joins all
  // measures, so the % hint leaked and Total Sales read 45,733,333%.
  const csv = 'Total Sales,Order Count,Avg Order Value,Margin %,Active Customers\n457333.33,2024,226,0.453,374\n'
  const svg = renderAnimated('card', chartData(csv), {
    width: 613, height: 84,
    title: 'Total Sales and Order Count and Avg Order Value and Margin % and Active Customers',
    formats: { 'Total Sales': '\\$#,0.00', 'Order Count': '#,0', 'Avg Order Value': '\\$#,0.00', 'Margin %': '0.0%', 'Active Customers': '#,0' },
  })
  assert.ok(!svg.includes('45,733,333'), 'no percent-formatted sales')
  assert.ok(svg.includes('$457.3K'), 'sales as currency')
  assert.ok(svg.includes('45.3%'), 'margin still percent')
  assert.ok(!/data-format="[^"]*%[^"]*">\$/.test(svg), 'count-up format is not percent for currency')
})

test('YoY card keeps +122.9% and dynamic-format KPI keeps its $ and full title', () => {
  const yoy = renderAnimated('card', chartData('Total Sales\n1.229\n'), {
    width: 200, height: 100, title: 'Total Sales - YoY %',
    formats: { 'Total Sales': '\\$#,0.00' },
  })
  assert.ok(yoy.includes('+122.9%'), 'YoY percent with sign and %')
  const dyn = 'IF(ABS(SELECTEDMEASURE()) >= 1000000, "\\$#,0.00,,\\M", IF(ABS(SELECTEDMEASURE()) >= 1000, "\\$#,0.0,\\K", "\\$#,0.00"))'
  assert.equal(formatWithString(457432.15, dyn), '$457.4K')
  assert.equal(formatWithString(1234567, dyn), '$1.23M')
  assert.equal(formatWithString(789, dyn), '$789.00')
  const card = renderAnimated('card', chartData('Sales (Scaled)\n457432.15\n'), {
    width: 180, height: 100, title: 'Sales (dynamic format)',
    formats: { 'Sales (Scaled)': dyn },
  })
  assert.ok(card.includes('$457.4K'), 'dynamic KPI shows $')
  assert.ok(card.includes('SALES (DYNAMIC FORMAT)'), 'title not truncated')
  assert.ok(!card.includes('FORMA…'), 'no ellipsis truncation')
})

test('slicer panel: numeric Year list shows years, short rectangle fits', () => {
  const d = chartData('Year\n2024\n2025\n')
  assert.deepEqual(d.labels, ['2024', '2025'])
  assert.equal(d.series.length, 0)
  const svg = renderAnimated('slicerpanel', d, { width: 217, height: 39, title: 'Year' })
  assert.ok(svg.includes('2024') && svg.includes('2025'), 'years shown')
  assert.ok(!svg.includes('Multi-select panel'), 'no footer spill in a 39px slicer')
  const region = renderAnimated('slicerpanel', chartData('Region\nCentral\nEast\nOnline\nSouth\nWest\n'), { width: 180, height: 39, title: 'Region' })
  assert.ok(region.includes('Central'), 'region labels shown')
})

test('single-slice pie/donut draws a full circle, not a degenerate arc', () => {
  // Sessions by device (Acme Online) has one category after report
  // filters; a 2π arc back to its start point rendered nothing.
  const d = chartData('Device,Sessions\nMobile,678\n')
  for (const id of ['pie', 'ring']) {
    const svg = renderAnimated(id, d, { width: 320, height: 220, title: 'Sessions by device' })
    assert.ok(svg.includes('fill-rule="evenodd"'), `${id} full-circle path`)
    assert.ok((svg.match(/A[\d.]+,[\d.]+ 0 1 [01]/g) ?? []).length >= 2, `${id} two half arcs`)
  }
})
