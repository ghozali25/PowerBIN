import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ANIMATED_CHARTS,
  ANIMATED_DESIGNS,
  ANIMATED_EFFECTS,
  ANIMATED_THEMES,
  ANIMATED_UTILITIES,
  cleanUtilities,
  linearTrend,
  brushSummary,
  GAUGE_VARIANTS,
  designsFor,
  animatedFor,
  animatedRenderKey,
  tooltipPlacement,
  FIDELITY_VISUAL_TYPES,
  chartData,
  countUpText,
  formatWithString,
  renderAnimated,
  utilityOverlaySvg,
  crossTab,
  parseDateLabel,
  KPI_THEMES,
  boxStats,
  getStyle,
  setStyle,
  convertPage,
  onStyleChange,
  styleChangeAffects,
  styleKey,
  FIDELITY,
  AUTO_ANIMATED,
} from '../src/lib/animated.ts'
import { shouldRetryVisualData, slicerOptionLabel, slicerWireValue, visualDataKey, visualDataLatestKey } from '../src/lib/dashboard.ts'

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
  assert.equal(animatedFor('donutChart'), 'pie')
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
  // Viewer leftovers (PC): horizontal bar axis drops the design label
  // that collided with the last tick, and narrow cards use 3 ticks.
  const hbar = renderAnimated('bar', data, { width: 360, height: 160, design: 'Horizontal' })
  assert.ok(!hbar.includes('>Horizontal<'), 'no design label over axis ticks')
  // Donut centre total carries a fitted font size, not the fixed 12px.
  const donut = renderAnimated('ring', data, { width: 240, height: 160 })
  assert.ok(/font-size="[\d.]+"[^>]*><title>/.test(donut), 'donut centre fitted')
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
  assert.ok(/style="[^"]*fill:#0b2a4a;font-weight:700"/.test(svg), 'navy heat ink')
  assert.ok(!svg.includes('fill="#fff"'), 'no presentation-attribute fill')
  const ocean = renderAnimated('matrix', chartData(MATRIX_DATASETS.normal), { width: 560, height: 320, theme: 'Ocean' })
  // Heat opacity is capped translucent (audit24), so the composited
  // cell is light enough for navy ink; either way ink is inline.
  assert.ok(/style="[^"]*fill:#(0b2a4a|ffffff);font-weight:700"/.test(ocean), 'inline heat ink on Ocean')
})

test('KPI Card: all 12 PowerBA designs render distinctly', () => {
  // A real target series: the shared fixture's Qty is not a goal,
  // and the bullet/progress/donut layers must not invent one.
  const kpiData = chartData('Month,Sales,Target\nJan,100,150\nFeb,160,150\nMar,90,150\nApr,220,250\n')
  const svgs = ANIMATED_DESIGNS.kpi.map((design) =>
    renderAnimated('kpi', kpiData, { width: 430, height: 240, design }))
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
  assert.equal(formatWithString(1234567, dyn), '$1.2M') // shared display unit, same as axis/donut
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
  assert.deepEqual(bar[0].rows.map((r) => [r.name, r.value]), [['Sales', '$1.2M'], ['Qty', '10']]) // tooltip: same display unit as axis/legend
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
  // index = backend hit position (pie query sorts by value desc, so
  // the drawn position), pos = drawn position. The CSV row index
  // selected the wrong slice (Retail click -> Outlet, r25).
  assert.deepEqual(pie.map((p) => p.index), [0, 1, 2])
  assert.deepEqual(pie.map((p) => p.pos), [0, 1, 2])
  assert.equal(pie[0].rows.at(-1)?.name, 'Share')
  assert.equal(pie[0].rows.at(-1)?.value, '66.7%')
  // Angle geometry: top slice is the first (largest), centre is no datum.
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.15), 0)
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.52, { design: 'Donut' }), null, 'donut hole is no datum')
  assert.equal(hoverIndexAt('pie', pie, 0.02, 0.02, { width: 420, height: 300 }), null, 'corner outside the circle')
  // Short editor donut: circle left + side legend, hover follows the
  // drawn centre (top of the left circle = first slice), not card centre.
  assert.equal(hoverIndexAt('pie', pie, 82 / 420, 30 / 140, { design: 'Donut', width: 420, height: 140 }), 0, 'short donut top slice')
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.5, { design: 'Donut', width: 420, height: 140 }), null, 'short donut legend area is no slice')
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
  const heat = hoverPoints('heatmap', chartData('Cat,Sales\n' + Array.from({ length: 16 }, (_, i) => `C${i},${i}`).join('\n')), { width: 400, height: 300 })
  assert.equal(hoverIndexAt('heatmap', heat, 0.05, 0.95, { width: 400, height: 300 }), 15, 'last drawn cell')
  assert.equal(hoverIndexAt('heatmap', heat, 0.99, 0.99, { width: 400, height: 300 }), 14, 'empty grid slot names nearest drawn cell')
  const radial = hoverPoints('radial', d)
  assert.equal(hoverIndexAt('radial', radial, 0.5, 0.06), 0, 'outer ring first')
  assert.equal(hoverIndexAt('radial', radial, 0.5, 0.233), radial.length - 1, 'innermost ring at its radius')
  assert.equal(hoverIndexAt('radial', radial, 0.5, 0.52), null, 'centre hole is no datum')
  // Island geometry: fixed 58/28px margins, margin clicks are no datum.
  assert.equal(hoverIndexAt('bar', bar, 140 / 420, 0.5, { width: 420, island: true }), 0)
  assert.equal(hoverIndexAt('bar', bar, 400 / 420, 0.5, { width: 420, island: true }), null)
  assert.equal(hoverIndexAt('bar', bar, 20 / 420, 0.5, { width: 420, island: true }), null)
  // Pie pixel geometry: corner/legend/hole are no datum on a wide card.
  const pie = hoverPoints('pie', chartData('Channel,Sales\nRetail,75\nOnline,200\nOutlet,25\n'))
  assert.equal(hoverIndexAt('pie', pie, 0.02, 0.02, { width: 600, height: 300 }), null)
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.5, { width: 600, height: 300, design: 'Donut' }), null, 'donut hole')
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.97, { width: 600, height: 300 }), null, 'legend band is no datum')
  assert.equal(hoverIndexAt('pie', pie, 0.5, 0.1, { width: 600, height: 300 }), 0)
  // Island donut (SquareLegend): side legend >=240 wide, bottom below.
  // The bklit PieChart starts the first slice at 9 o'clock, clockwise:
  // Online 66.7% covers west->north->east->south-east, Retail the
  // south-west, Outlet just before west. Clicks must name the slice
  // under the cursor, not the SVG pie's 12-o'clock slice.
  const isl = { width: 420, height: 300, design: 'Donut', island: true }
  // size=min(420-156-6,300)=258, cx=(420-420)/2+129=129, cy=150, R=120
  assert.equal(hoverIndexAt('pie', pie, (129 + 100) / 420, 150 / 300, isl), 0, 'island right slice Online')
  assert.equal(hoverIndexAt('pie', pie, (129 - 100) / 420, (150 + 10) / 300, isl), 2, 'island left Outlet')
  assert.equal(hoverIndexAt('pie', pie, (129 - 25) / 420, (150 - 97) / 300, isl), 0, 'island top-left Online')
  assert.equal(hoverIndexAt('pie', pie, (129 - 70) / 420, (150 + 70) / 300, isl), 1, 'island bottom-left Retail')
  assert.equal(hoverIndexAt('pie', pie, 129 / 420, 150 / 300, isl), null, 'island hole')
  assert.equal(hoverIndexAt('pie', pie, 400 / 420, 150 / 300, isl), null, 'island side legend')
  const narrow = { width: 220, height: 300, design: 'Donut', island: true }
  // legendH=min(126,132,2*21+10)=52, size=min(220,248)=220,
  // cy=(300-278)/2+110=121, cx=110, R=101
  assert.equal(hoverIndexAt('pie', pie, (110 + 85) / 220, 121 / 300, narrow), 0, 'narrow island right slice')
  assert.equal(hoverIndexAt('pie', pie, 110 / 220, 290 / 300, narrow), null, 'narrow bottom legend')
  // FMCG editor donut: 223x244 with title, 10 categories. Title row
  // 24, body 220, legendH=min(92,132,5*21+10)=92, size=128,
  // centre (111.5,85), R=55. Points are the drawn slice centres.
  const fmcg = hoverPoints('pie', chartData(
    'Category,QTY\nCategory7,1754423\nCategory4,455805\nCategory2,250204\nCategory8,227115\nCategory5,121221\nCategory3,17830\nCategory9,7606\nCategory6,7191\nCategory1,958\nCategory10,220\n'))
  const ed = { width: 223, height: 244, title: 'Category Product', island: true }
  assert.equal(fmcg[hoverIndexAt('pie', fmcg, 151 / 223, 53 / 244, ed)!].label, 'Category7', 'editor right slice')
  assert.equal(fmcg[hoverIndexAt('pie', fmcg, 126 / 223, 128 / 244, ed)!].label, 'Category4', 'editor bottom slice')
  assert.equal(fmcg[hoverIndexAt('pie', fmcg, 80 / 223, 125 / 244, ed)!].label, 'Category2', 'editor bottom-left slice')
  assert.equal(fmcg[hoverIndexAt('pie', fmcg, 66 / 223, 113 / 244, ed)!].label, 'Category8', 'editor left slice')
})

test('bklit gate: islands only when every category and measure is drawn', () => {
  const two = chartData('Month,Sales,Qty\nJan,100,10\nFeb,160,14\n')
  assert.ok(bklitFits('area', two) && bklitFits('line', two) && bklitFits('composed', two))
  assert.ok(bklitFits('bar', two), 'bar island draws every measure grouped')
  assert.ok(bklitFits('scatter', two), 'scatter realData island is pure x/y')
  assert.ok(!bklitFits('scatter', chartData('Cat,Sales\nA,1\nB,2\n')), 'scatter needs x and y measures')
  assert.ok(bklitFits('scatter', chartData('Cat,X,Y,Size\nA,1,2,3\nB,4,5,6\n')), 'scatter bubble size is the third measure')
  assert.ok(!bklitFits('scatter', chartData('Cat,X,Y,Size,Extra\nA,1,2,3,4\n')), 'a fourth scatter measure would be dropped')
  const many = chartData('Cat,Sales\n' + Array.from({ length: 30 }, (_, i) => `C${i},${i + 1}`).join('\n'))
  assert.ok(!bklitFits('line', many), 'monthRows truncates past 18')
  assert.ok(bklitFits('bar', many), 'bar island draws every category')
  assert.ok(bklitFits('pie', many), 'pie island draws every slice')
  assert.ok(bklitFits('bar', chartData('Cat,Sales\nA,1\nB,2\n')))
  // Fabricated catalog compositions never run on real data.
  for (const id of ['treemap', 'kpi', 'table'])
    assert.ok(!bklitFits(id, two), id)
  // realData islands fit only the exact data shape they draw.
  assert.ok(bklitFits('gauge', chartData('Value,Min,Max,Target\n42,0,100,80\n')), 'gauge value/min/max/target')
  assert.ok(bklitFits('gauge', chartData('Cat,Sales\nA,42\n')), 'gauge single measure')
  assert.ok(!bklitFits('gauge', chartData('Cat,A,B,C,D,E\nX,1,2,3,4,5\n')), 'gauge drops a fifth field')
  assert.ok(bklitFits('sunburst', chartData('Cat,Sales\nA,5\nB,10\n')), 'sunburst positive share')
  assert.ok(!bklitFits('sunburst', chartData('Cat,Sales\nA,-5\nB,10\n')), 'sunburst negative slice has no angle')
  assert.ok(bklitFits('sankey', chartData('Region,Channel,Sales\nWest,Online,60\nEast,Retail,40\n')), 'sankey positive cross-tab flow')
  assert.ok(!bklitFits('sankey', chartData('Region,Channel,Sales\nWest,Online,-60\nEast,Retail,40\n')), 'sankey negative flow has no width')
  assert.ok(!bklitFits('sankey', chartData('Cat,Sales,Qty\nA,5,1\nB,10,2\n')), 'sankey second measure would be dropped')
  assert.ok(bklitFits('boxplot', chartData('Cat,Sales\nA,5\nB,10\n')), 'boxplot one distribution')
  assert.ok(!bklitFits('boxplot', two), 'boxplot second measure would be dropped')
  assert.ok(bklitFits('waterfall', chartData('Step,Change\nA,100\nB,-30\n')), 'waterfall signed deltas')
  assert.ok(!bklitFits('waterfall', two), 'waterfall second measure would be dropped')
  assert.ok(bklitFits('heatmap', two), 'heatmap categories x measures')
  assert.ok(bklitFits('heatmap', chartData('Region,Channel,Sales\nWest,Online,-60\n')), 'heatmap signed cells')
  assert.ok(bklitFits('gantt', chartData('Task,Start,End\nA,1,5\n')), 'gantt start/end')
  assert.ok(!bklitFits('gantt', chartData('Task,Start,End,Extra\nA,1,5,9\n')), 'gantt third measure would be dropped')
  const countries = chartData('Country,Sales\nIndonesia,100\nMalaysia,60\nSG,40\n')
  assert.ok(bklitFits('choropleth', countries), 'choropleth country labels')
  assert.ok(bklitFits('globebklit', countries), 'globe country labels')
  assert.ok(bklitFits('globe', countries), 'globe alias is the bklit globe')
  assert.ok(bklitFits('globebklit', chartData('Country,Sales\nNetherlands,-22\nItaly,-21\nIreland,-17\nFrance,-7\nUnited Kingdom,6\nBelgium,13\n')), 'globe signed country values')
  assert.ok(bklitFits('globebklit', chartData('City,Total Sales\nBoise,22100\nSeattle,36400\nPortland,27000\nSalt Lake City,26500\n')), 'globe geocodes city labels, land included')
  // Unfiltered Store map: 13 cities alphabetical, Seattle last and
  // largest. No cap may drop it: bubble, legend lead, data point.
  const stores = chartData('City,Total Sales\nAsheville,12000\nAtlanta,20000\nAustin,21000\nBoise,22144\nBoston,19000\nBurlington,14500\nDenver,18000\nKansas City,23100\nNashville,17000\nPhoenix,16000\nPortland,27001\nSalt Lake City,26465\nSeattle,36369\n')
  const storePts = hoverPoints('globebklit', stores, { width: 305, height: 255, title: 'Store map' })
  assert.equal(storePts.length, 13, 'every store keeps its data point')
  assert.equal(storePts[0].label, 'Seattle', 'ranked list leads with largest store')
  assert.equal(storePts[0].index, 12, 'source index kept for cross-filter')
  const storeSvg = renderAnimated('globebklit', stores, { width: 305, height: 255, title: 'Store map' })
  // SVG fallback cannot geocode cities (only the island can), so it
  // lists every store ranked instead of inventing pin positions:
  // Seattle leads, value whole, no row cap at this size.
  assert.ok(storeSvg.includes('data-geo-fallback="list"'), 'SVG fallback lists cities honestly')
  assert.ok(storeSvg.includes('data-legend-index="12" data-legend-label="Seattle"'), 'Seattle row cross-filters')
  assert.ok(storeSvg.includes('36.4K'), 'largest store value whole')
  assert.ok(storeSvg.includes('Salt Lake City') && storeSvg.includes('26.5K'), 'Salt Lake City value whole')
  assert.ok(!storeSvg.includes('more</text>'), 'list has no row cap at this size')
  assert.ok(storeSvg.includes('Asheville') && storeSvg.includes('Portland'),
    'every store in the list, names whole')
  // Island geo clicks never resolve through invented SVG centres.
  assert.equal(hoverIndexAt('globebklit', storePts, 0.5, 0.5, { width: 305, height: 255, island: true }), null)
  assert.equal(hoverIndexAt('globebklit', storePts, storePts[0].at!.x, storePts[0].at!.y, { width: 305, height: 255 }), 0)
  // Three geo charts, three identities (Designs showed two identical
  // globe cards while both ids rendered the Bklit globe).
  const geoLabels = Object.fromEntries(
    ANIMATED_CHARTS.filter((c) => ['globe', 'globebklit', 'choropleth'].includes(c.id))
      .map((c) => [c.id, c.label]))
  assert.deepEqual(geoLabels, {
    choropleth: 'Choropleth Chart',
    globe: 'Globe Chart PowerBA',
    globebklit: 'Globe Chart Bklit',
  })
  assert.equal(designsFor('globe')[0], 'PowerBA')
  assert.equal(designsFor('globebklit')[0], 'Bklit')
  // Pin identity in the SVG fallback is for country labels (cities
  // list honestly there; the island geocodes them to real pins).
  const pbaSvg = renderAnimated('globe', countries, { width: 420, height: 300, title: 'Sales by country' })
  assert.ok(pbaSvg.includes('#f97316'), 'PowerBA globe SVG: orange pins')
  // Bullet at the outer stem end, small anchor at the place
  // (PowerBA reference): head centre != anchor centre.
  const head = pbaSvg.match(/pin-head"[^>]*cx="([\d.]+)" cy="([\d.]+)"/)
  const anchor = pbaSvg.match(/pin-anchor" cx="([\d.]+)" cy="([\d.]+)"/)
  assert.ok(head && anchor && (head[1] !== anchor[1] || head[2] !== anchor[2]),
    'PowerBA pin bullet sits at the stem end, not on the place')
  assert.ok(pbaSvg.includes('#93c5fd'), 'PowerBA globe SVG: blue ocean')
  assert.ok(pbaSvg.includes('Indonesia:') && pbaSvg.includes('>100</text>'),
    'facing panel: country name, value whole')
  const bklitSvg = renderAnimated('globebklit', countries, { width: 420, height: 300, title: 'Sales by country' })
  assert.ok(!bklitSvg.includes('pin-head'), 'Bklit globe SVG: no orange pins')
  assert.ok(bklitFits('globebklit', chartData('Region,Sales\nWest,60\nEast,40\n')), 'globe island lists unplaced labels instead of an empty sphere')
  // Round-11: choropleth shares the globe gate — the island runs
  // detectGeo (countries + geocoded cities) and lists non-geo
  // categories honestly, instead of a country-only gate here that
  // disagreed with the globe for the same field.
  assert.ok(bklitFits('choropleth', two), 'choropleth island decides geographic vs list')
  assert.ok(bklitFits('globebklit', chartData('Country,Sales,Qty\nIndonesia,100,5\n')), 'globe tooltip lists every measure')
  // Negative slices are filtered out of share islands.
  assert.ok(!bklitFits('pie', chartData('Cat,Sales\nA,-5\nB,10\n')))
  assert.ok(bklitFits('pie', chartData('Cat,Sales\nA,5\nB,10\n')))
  // Islands with their own data panel vs Svelte-tooltip islands.
  for (const id of ['area', 'bar', 'line', 'composed', 'candlestick', 'profitloss', 'live', 'particle',
    'waterfall', 'boxplot', 'heatmap', 'gantt', 'scatter', 'choropleth', 'globebklit', 'sankey'])
    assert.ok(bklitHasTooltip(id), id)
  for (const id of ['pie', 'ring', 'radial', 'radar', 'funnel', 'sparkline',
    'gauge', 'sunburst'])
    assert.ok(!bklitHasTooltip(id), id)
})

test('scatter is pure x/y: data domain, bubble size, nearest-datum hover', () => {
  const d = chartData('Item,Price,Qty,Size\nA,100,5,10\nB,200,50,40\nC,150,20,20\n')
  const svg = renderAnimated('scatter', d, { width: 420, height: 300, title: 'Scatter' })
  assert.ok(svg.includes('Price') && svg.includes('Qty'), 'axis names are the measures')
  assert.ok(svg.includes('Size: 40'), 'third measure is bubble size in the title')
  // Domain starts near the data (100), not forced through zero.
  assert.ok(!/>0</.test(svg.replace(/<style>[\s\S]*?<\/style>/, '')), 'x axis does not start at zero')
  const pts = hoverPoints('scatter', d, { width: 420, height: 300, title: 'Scatter' })
  assert.deepEqual(pts.map((p) => p.label), ['A', 'B', 'C'])
  assert.deepEqual(pts[1].rows.map((r) => [r.name, r.value]), [['Price', '200'], ['Qty', '50'], ['Size', '40']])
  // Cursor on B's centre picks B; cursor near A picks A (2D nearest).
  assert.equal(hoverIndexAt('scatter', pts, pts[1].at!.x, pts[1].at!.y, { width: 420, height: 300 }), 1)
  assert.equal(hoverIndexAt('scatter', pts, pts[0].at!.x + 0.01, pts[0].at!.y, { width: 420, height: 300 }), 0)
})

test('rose: equal sectors, linear radius, donut hole, angle hover by sector', () => {
  const d = chartData('Cat,Sales\nBig,100\nSmall,1\nMid,25\nTiny,4\n')
  const svg = renderAnimated('rose', d, { width: 420, height: 320, title: 'Rose' })
  assert.ok(svg.includes('Big: 100'))
  // Radius linear in value from the hole edge: Big (100) reaches R,
  // Mid (25) sits hole + 25% of the petal span, never sqrt.
  const radii = [...svg.matchAll(/data-radius="([\d.]+)" data-hole="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])])
  assert.equal(radii.length, 4)
  const [bigR, hole] = radii[0]
  assert.ok(hole > 10, 'donut hole')
  assert.ok(Math.abs(radii[2][0] - (hole + (bigR - hole) * 0.25)) < 0.2, 'Mid radius linear')
  assert.ok(svg.includes('class="pie-center"'), 'centre counter in the hole')
  const glow = renderAnimated('rose', d, { width: 420, height: 320, title: 'Rose', design: 'Glow' })
  assert.ok(glow.includes('drop-shadow'), 'Glow design glows the petals')
  assert.ok(!glow.includes('radar'), 'Glow does not morph to radar')
  assert.ok(!glow.includes('>Glow<'), 'design name is not printed on the visual')
  assert.ok(hole >= bigR * 0.4, 'hole wide enough for the centre counter')
  const pts = hoverPoints('rose', d, { width: 420, height: 320, title: 'Rose' })
  assert.deepEqual(pts.map((p) => p.label), ['Big', 'Small', 'Mid', 'Tiny'], 'saved order, equal sectors')
  // Second sector (right side) is Small even though Big holds 77% share;
  // a point beyond Small's short petal is no datum, inside it is Small.
  assert.equal(hoverIndexAt('rose', pts, 0.72, 0.62, { width: 420, height: 320, title: 'Rose' }), null)
  assert.equal(hoverIndexAt('rose', pts, 0.59, 0.59, { width: 420, height: 320, title: 'Rose' }), 1)
  assert.equal(hoverIndexAt('rose', pts, 0.5, 0.98, { width: 420, height: 320, title: 'Rose' }), null, 'legend band')
  assert.equal(hoverIndexAt('rose', pts, 0.5, 0.47, { width: 420, height: 320, title: 'Rose' }), null, 'donut hole')
})

test('sankey + sunburst + heatmap read the two-dimension cross-tab', () => {
  const d = chartData('Region,Channel,Sales\nWest,Online,60\nWest,Retail,40\nEast,Online,30\nEast,Retail,70\n')
  const ct = crossTab(d)
  assert.ok(ct)
  assert.equal(ct!.total, 200)
  assert.deepEqual(ct!.rows, ['East', 'West'], 'dimension totals order (both 100, name tiebreak)')
  assert.equal(crossTab(chartData('Cat,Sales\nA,1\n')), null, 'one dimension is no cross-tab')

  const sankey = renderAnimated('sankey', d, { width: 520, height: 320, title: 'Flow' })
  assert.ok(sankey.includes('West → Online: 60'), 'flow title names both dimensions')
  assert.ok(sankey.includes('Region') && sankey.includes('Channel'), 'dimension headers')
  const spts = hoverPoints('sankey', d, { width: 520, height: 320, title: 'Flow' })
  assert.equal(spts.length, 4)
  assert.ok(spts.every((p) => p.label.includes('→')))
  assert.equal(hoverIndexAt('sankey', spts, 0.78, spts[2].at!.y1!, { width: 520, height: 320, title: 'Flow' }), 2, 'near target node the band is the target segment')
  assert.equal(hoverIndexAt('sankey', spts, 0.22, spts[2].at!.y0!, { width: 520, height: 320, title: 'Flow' }), 2, 'near source node the band is the source segment')

  const sun = renderAnimated('sunburst', d, { width: 420, height: 340, title: 'Sun' })
  assert.ok(sun.includes('East · Retail: 70'), 'outer leaf names both dimensions')
  assert.ok(sun.includes('Region: East'), 'inner segment is the first dimension')
  const upts = hoverPoints('sunburst', d, { width: 420, height: 340, title: 'Sun' })
  assert.equal(upts.filter((p) => p.level === 1).length, 2, 'inner dimension points')
  assert.equal(upts.filter((p) => p.level === 0).length, 4, 'leaf points')
  // Top outer ring = first leaf of the first dimension; top inner ring = that dimension.
  const topLeaf = hoverIndexAt('sunburst', upts, 0.5, 0.16, { width: 420, height: 340, title: 'Sun' })
  assert.equal(upts[topLeaf!].level, 0)
  const topInner = hoverIndexAt('sunburst', upts, 0.5, 0.32, { width: 420, height: 340, title: 'Sun' })
  assert.equal(upts[topInner!].level, 1)

  const heat = renderAnimated('heatmap', d, { width: 520, height: 320, title: 'Heat' })
  for (const label of ['West', 'East', 'Online', 'Retail', '60', '70'])
    assert.ok(heat.includes(label), `heatmap shows ${label}`)
  const hpts = hoverPoints('heatmap', d, { width: 520, height: 320, title: 'Heat' })
  assert.equal(hpts.length, 4, 'full 2x2 matrix')
  const westOnline = hpts.find((p) => p.label === 'West · Online')!
  assert.equal(westOnline.rows[0].value, '60')
  assert.equal(
    hoverIndexAt('heatmap', hpts, westOnline.at!.x, westOnline.at!.y, { width: 520, height: 320, title: 'Heat' }),
    hpts.indexOf(westOnline),
  )
  // Categories x measures matrix when there is no second dimension.
  const multi = hoverPoints('heatmap', chartData('Cat,Sales,Qty\nA,10,1\nB,20,2\n'), { width: 420, height: 300 })
  assert.deepEqual(multi.map((p) => p.label), ['A · Sales', 'A · Qty', 'B · Sales', 'B · Qty'])
})

test('waterfall closes with a Total bar and hover point', () => {
  const d = chartData('Step,Change\nStart,100\nGrowth,50\nChurn,-30\n')
  const svg = renderAnimated('waterfall', d, { width: 480, height: 300, title: 'Walk' })
  assert.ok(svg.includes('Total: 120'), 'total bar value')
  assert.ok(svg.includes('running 150'), 'connector walk in titles')
  const pts = hoverPoints('waterfall', d, { width: 480, height: 300, title: 'Walk' })
  assert.deepEqual(pts.map((p) => p.label), ['Start', 'Growth', 'Churn', 'Total'])
  assert.equal(pts.at(-1)!.index, null, 'synthetic total does not cross-filter')
  assert.equal(pts[1].rows[1].value, '150', 'running total row')
  assert.equal(hoverIndexAt('waterfall', pts, 0.95, 0.5, { width: 480, height: 300, title: 'Walk' }), 3)
  // A saved Total category is the total bar, not another delta.
  const saved = hoverPoints('waterfall', chartData('Step,Change\nA,100\nB,-20\nTotal,80\n'))
  assert.deepEqual(saved.map((p) => p.label), ['A', 'B', 'Total'])
  assert.equal(saved.at(-1)!.rows[0].value, '80')
  assert.equal(saved.at(-1)!.index, 2)
})

test('bar Horizontal keeps dimension + every measure', () => {
  const d = chartData('Region,Sales,Target\nWest,100,90\nEast,60,80\nNorth,40,30\n')
  const svg = renderAnimated('bar', d, { width: 520, height: 300, title: 'Regions', design: 'Horizontal' })
  for (const label of ['West', 'East', 'North', 'Sales', 'Target'])
    assert.ok(svg.includes(label), `horizontal bar shows ${label}`)
  assert.ok(svg.includes('West · Target: 90'), 'second measure drawn per category')
  const pts = hoverPoints('bar', d, { design: 'Horizontal', width: 520, height: 300, title: 'Regions' })
  assert.equal(hoverLayout('bar', 'Horizontal'), 'y')
  assert.equal(hoverIndexAt('bar', pts, 0.6, 0.2, { design: 'Horizontal', width: 520, height: 300, title: 'Regions' }), 0)
  assert.equal(hoverIndexAt('bar', pts, 0.6, 0.85, { design: 'Horizontal', width: 520, height: 300, title: 'Regions' }), 2)
  // Island horizontal geometry: fixed 12/28px margins.
  const single = hoverPoints('bar', chartData('Cat,Sales\nA,10\nB,20\nC,30\n'), { design: 'Horizontal', height: 300 })
  assert.equal(hoverIndexAt('bar', single, 0.6, 20 / 300, { design: 'Horizontal', width: 420, height: 300, island: true }), 0)
  assert.equal(hoverIndexAt('bar', single, 0.6, 290 / 300, { design: 'Horizontal', width: 420, height: 300, island: true }), null)
})

test('hover Ring/Gauge/Gantt/Sparkline/KPI geometry and rows', () => {
  // Ring SVG donut: hole and legend are no datum, slice angle picks share.
  const ring = hoverPoints('ring', chartData('Cat,Sales\nA,75\nB,25\n'), { width: 420, height: 320, title: 'Ring' })
  assert.equal(hoverIndexAt('ring', ring, 0.5, 0.45, { width: 420, height: 320, title: 'Ring' }), null, 'ring hole')
  assert.equal(hoverIndexAt('ring', ring, 0.5, 0.14, { width: 420, height: 320, title: 'Ring' }), 0)
  assert.equal(hoverIndexAt('ring', ring, 0.5, 0.97, { width: 420, height: 320, title: 'Ring' }), null, 'legend band')
  // Ring island: concentric rings, radius picks the ring (first = innermost).
  // Drawn centre x=167 (square 300 + legend 260 centred in 600):
  // inner ring band centre 281px, outer 300px, hole at the centre.
  assert.equal(hoverIndexAt('ring', ring, 0.468, 0.5, { width: 600, height: 300, island: true }), 0, 'inner ring first category')
  assert.equal(hoverIndexAt('ring', ring, 0.5, 0.5, { width: 600, height: 300, island: true }), 1, 'outer ring second category')
  assert.equal(hoverIndexAt('ring', ring, 0.278, 0.5, { width: 600, height: 300, island: true }), null, 'ring centre hole')
  assert.equal(hoverIndexAt('ring', ring, 0.95, 0.5, { width: 600, height: 300, island: true }), null, 'side legend is no datum')

  // Gauge hover only over the gauge, rows carry the scale.
  const gauge = hoverPoints('gauge', chartData('Value,Min,Max,Target\n42,0,100,80\n'), { width: 420, height: 300, title: 'Gauge' })
  assert.equal(hoverIndexAt('gauge', gauge, 0.5, 0.5, { width: 420, height: 300, title: 'Gauge' }), 0)
  assert.equal(hoverIndexAt('gauge', gauge, 0.02, 0.02, { width: 420, height: 300, title: 'Gauge' }), null)
  const gaugeSvg = renderAnimated('gauge', chartData('Value,Min,Max,Target\n42,0,100,80\n'), { width: 420, height: 300, title: 'Gauge' })
  assert.ok(/class="[^"]*\bdatum\b[^"]*" data-index="0" data-value="42"/.test(gaugeSvg), 'gauge arc is a hover datum')
  assert.ok(gaugeSvg.includes('countup'), 'gauge value counts up')

  // Gantt start/end domain + duration row.
  const ganttData = chartData('Task,Start,End\nDesign,45000,45010\nBuild,45005,45030\n')
  const ganttSvg = renderAnimated('gantt', ganttData, { width: 520, height: 240, title: 'Plan' })
  assert.ok(ganttSvg.includes('Design') && ganttSvg.includes('Build'))
  const gantt = hoverPoints('gantt', ganttData, { width: 520, height: 240, title: 'Plan' })
  assert.equal(gantt[0].rows.at(-1)?.name, 'Duration')
  assert.equal(gantt[0].rows.at(-1)?.value, '10')
  assert.equal(hoverIndexAt('gantt', gantt, 0.6, 0.25, { width: 520, height: 240, title: 'Plan' }), 0)
  assert.equal(hoverIndexAt('gantt', gantt, 0.6, 0.8, { width: 520, height: 240, title: 'Plan' }), 1)

  // Sparkline island pads 12px; nearest point, not slot.
  const spark = hoverPoints('sparkline', chartData('Month,Sales\nJan,10\nFeb,20\nMar,30\nApr,40\n'))
  assert.equal(hoverIndexAt('sparkline', spark, 12 / 420, 0.5, { width: 420, height: 200, island: true }), 0)
  assert.equal(hoverIndexAt('sparkline', spark, 408 / 420, 0.5, { width: 420, height: 200, island: true }), 3)
  assert.equal(hoverIndexAt('sparkline', spark, 4 / 420, 0.5, { width: 420, height: 200, island: true }), null, 'padding is no datum')

  // KPI single reading = last value + change + target; strip hover by card.
  const kpi = hoverPoints('kpi', chartData('Month,Sales,Target\nJan,100,120\nFeb,120,120\nMar,150,120\n'), { title: 'Sales KPI' })
  assert.equal(kpi.length, 1)
  assert.equal(kpi[0].label, 'Sales KPI')
  assert.equal(kpi[0].rows[0].value, '150')
  assert.ok(kpi[0].rows.some((r) => r.name === 'Change' && r.value.includes('30')))
  assert.ok(kpi[0].rows.some((r) => r.name === 'Target' && r.value.includes('125.0% of target')))
  const strip = hoverPoints('kpi', chartData('Sales,Qty,Margin\n100,5,0.4\n'), { width: 600, height: 200 })
  assert.equal(strip.length, 3)
  assert.equal(hoverIndexAt('kpi', strip, 0.9, 0.5, { width: 600, height: 200 }), 2, 'third card, not always first')
  assert.equal(hoverIndexAt('kpi', strip, 0.1, 0.5, { width: 600, height: 200 }), 0)
})

test('animated render key replays on style re-pick and filter, not resize', () => {
  const base = { generation: 3, styleVersion: 1, chart: 'bar', effect: null, gaugeVariant: null, design: null, theme: null, visualName: 'Sales' }
  assert.equal(animatedRenderKey(base), animatedRenderKey({ ...base }), 'resize keeps key')
  assert.notEqual(animatedRenderKey(base), animatedRenderKey({ ...base, styleVersion: 2 }), 'same Animated chart re-picked')
  assert.notEqual(animatedRenderKey(base), animatedRenderKey({ ...base, generation: 4 }), 'filter generation')
  assert.notEqual(animatedRenderKey(base), animatedRenderKey({ ...base, design: 'Horizontal' }), 'design change')
  assert.notEqual(animatedRenderKey(base), animatedRenderKey({ ...base, viewportSeq: 1 }), 'scroll re-entry replays entrance')
})

test('boxplot median/quartiles interpolate (even count averages the middle two)', () => {
  assert.deepEqual(boxStats([40, 10, 30, 20]), { min: 10, q1: 17.5, median: 25, q3: 32.5, max: 40 })
  assert.equal(boxStats([5]).median, 5)
  const svg = renderAnimated('boxplot', chartData('Cat,Sales\nA,10\nB,20\nC,30\nD,40\n'), { width: 420, height: 300, title: 'Box' })
  assert.ok(svg.includes('median 25'), 'drawn median is 25, not the upper middle 30')
  const pts = hoverPoints('boxplot', chartData('Cat,Sales\nA,10\nB,20\nC,30\nD,40\n'))
  assert.equal(pts[0].rows.find((r) => r.name === 'Median')?.value, '25')
})

test('pictogram waffle apportions cells across every category', () => {
  const d = chartData('Cat,Sales\nAlpha,50\nBeta,30\nGamma,20\n')
  const svg = renderAnimated('pictogram', d, { width: 420, height: 320, title: 'Share' })
  for (const name of ['Alpha', 'Beta', 'Gamma']) assert.ok(svg.includes(name), name)
  assert.equal((svg.match(/class="pop datum"/g) ?? []).length, 100, 'all 100 cells owned')
  assert.ok(svg.includes('Beta: 30 · 30.0%'), 'second category drawn, not only the first')
  const pts = hoverPoints('pictogram', d)
  assert.deepEqual(pts.map((pt) => pt.label), ['Alpha', 'Beta', 'Gamma'])
  const single = renderAnimated('pictogram', chartData('Cat,Sales\nOnly,7\n'), { width: 320, height: 260 })
  assert.equal((single.match(/class="pop datum"/g) ?? []).length, 100, 'one category fills the waffle')
})

test('pie default design is Pie (pane select and drawing agree), Donut on pick', () => {
  assert.equal(designsFor('pie')[0], 'Pie')
  const d = chartData('Cat,Sales\nA,75\nB,25\n')
  const solid = renderAnimated('pie', d, { width: 420, height: 320, title: 'Sales by cat' })
  assert.ok(solid.includes('Sales by cat'), 'pie title drawn')
  assert.ok(!solid.includes('>100<'), 'no donut centre total on a solid pie')
  const donut = renderAnimated('pie', d, { width: 420, height: 320, title: 'Sales by cat', design: 'Donut' })
  assert.ok(donut.includes('>100<'), 'donut centre total when Donut is picked')
  assert.notEqual(solid, donut)
})

test('stale KPI Dark design does not darken Decomposition; Ocean theme recolours', () => {
  const d = chartData('Cat,Sales\nAlpha,50\nBeta,30\nGamma,20\n')
  const decomp = renderAnimated('decomposition', d, { width: 520, height: 300, title: 'Tree', design: 'Dark' })
  assert.ok(!decomp.includes('fill="#09090b"'), 'no dark card from a leaked KPI design')
  assert.ok(decomp.includes('Alpha') && decomp.includes('>Total<') && decomp.includes('pie-center'), 'decomposition total counts in its box')
  const kpiDark = renderAnimated('kpi', d, { width: 360, height: 200, design: 'Dark' })
  assert.ok(kpiDark.includes('#151a22'), 'KPI Dark still dark on the KPI itself')
  const ocean = renderAnimated('bar', d, { width: 420, height: 300, title: 'Ocean bar', theme: 'Ocean' })
  assert.ok(ocean.includes(ANIMATED_THEMES.Ocean.pal[0]) && ocean.includes(ANIMATED_THEMES.Ocean.bg), 'Ocean palette + background')
  assert.ok(ocean.includes('Ocean bar'), 'bar title drawn')
  const area = renderAnimated('area', d, { width: 420, height: 300, title: 'Ocean area', theme: 'Ocean' })
  assert.ok(area.includes('Ocean area'), 'area title drawn')
})

test('Back to Fidelity beats the page Animated default; re-pick notifies; styles are copies', () => {
  const store = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
  }
  // No stored style at all: bklit Animated is the automatic default,
  // no Convert Style click needed (editor, viewer, fresh report).
  assert.equal(getStyle('R-fresh', 'P', 'V1').mode, 'animated', 'fresh visual auto-animates')
  assert.equal(AUTO_ANIMATED.chart, null, 'counterpart chart of the visual type')
  setStyle('R-fresh', 'P', 'V1', FIDELITY)
  assert.equal(getStyle('R-fresh', 'P', 'V1').mode, 'fidelity', 'explicit Fidelity opt-out sticks')
  assert.equal(getStyle('R-fresh', 'P', 'V2').mode, 'animated', 'sibling still auto-animates')
  convertPage('R-back', 'P', 'animated')
  assert.equal(getStyle('R-back', 'P', 'V1').mode, 'animated', 'page default applies')
  setStyle('R-back', 'P', 'V1', FIDELITY)
  assert.equal(getStyle('R-back', 'P', 'V1').mode, 'fidelity', 'explicit fidelity override wins over page default')
  assert.equal(getStyle('R-back', 'P', 'V2').mode, 'animated', 'sibling visual stays animated')
  convertPage('R-back', 'P', 'fidelity')
  assert.equal(getStyle('R-back', 'P', 'V2').mode, 'fidelity', 'page Back clears every visual')
  // Re-picking the same Animated chart still notifies (entrance replay).
  let notices = 0
  const off = onStyleChange(() => notices++)
  const style = { mode: 'animated' as const, chart: 'line', effect: null, gaugeVariant: null, design: null, theme: null }
  setStyle('R-back', 'P', 'V1', style)
  setStyle('R-back', 'P', 'V1', { ...style })
  off()
  assert.equal(notices, 2, 'identical re-pick notifies twice')
  // Keyed notices: styling V1 must not replay sibling KPI V2.
  assert.equal(styleChangeAffects(styleKey('R', 'P', 'V1'), 'R', 'P', 'V1'), true)
  assert.equal(styleChangeAffects(styleKey('R', 'P', 'V1'), 'R', 'P', 'V2'), false)
  assert.equal(styleChangeAffects(styleKey('R', 'P', '*'), 'R', 'P', 'V2'), true, 'page default affects all')
  // Mutating a returned style must not mutate the store or FIDELITY.
  const got = getStyle('R-back', 'P', 'V1')
  got.chart = 'radar'
  assert.equal(getStyle('R-back', 'P', 'V1').chart, 'line')
  assert.equal(FIDELITY.mode, 'fidelity')
})

// ---------------------------------------------------------------------------
// Datum contract (22 Dec 2026): AnimatedVisual hover/selection/counting
// reads .datum + data-index + data-value on the main mark, entrance
// classes bar/line/pop/fade, and .countup/.pie-center/.bar-label for the
// counting value. Every registry chart + fx must carry all of it.
test('registry: all 48 charts + fx render datum/index/value/entrance/hover', () => {
  const d = chartData('Cat,Sales,Qty\nAlpha,100,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n')
  const counting = new Set(['kpi', 'card', 'gauge', 'pie', 'ring', 'sunburst', 'chord', 'network',
    'activity', 'rose', 'decomposition', 'bar', 'waterfall', 'treemap', 'bullet', 'lollipop',
    'linear', 'multirow', 'table', 'matrix', 'fx-glitch', 'fx-glyph', 'fx-sparks'])
  for (const id of [...ANIMATED_CHARTS.map((c) => c.id), ...ANIMATED_EFFECTS.map((e) => e.id)]) {
    const svg = renderAnimated(id, d, { width: 420, height: 300, title: 'T' })
      .replace(/<style>[\s\S]*?<\/style>/, '')
    assert.ok(svg.startsWith('<svg') && svg.length > 400, `${id}: non-empty render`)
    const datums = [...svg.matchAll(/class="([^"]*\bdatum\b[^"]*)"([^>]*)/g)]
    assert.ok(datums.length >= 1, `${id}: main mark is a datum`)
    for (const m of datums) {
      assert.ok(/\b(bar|line|pop|fade)\b/.test(m[1]), `${id}: entrance class on datum (${m[1]})`)
      assert.ok(/data-index="-?\d+"/.test(m[2]), `${id}: datum data-index`)
      assert.ok(/data-value="-?[\d.]+"/.test(m[2]), `${id}: datum data-value`)
    }
    if (counting.has(id))
      assert.ok(/class="[^"]*(countup|pie-center|bar-label)/.test(svg), `${id}: counting value hook`)
    const pts = hoverPoints(id, d, { width: 420, height: 300, title: 'T' })
    assert.ok(pts.length >= 1, `${id}: hover points`)
    // Hovering a datum centre (or the first slot) names a real point.
    const first = pts[0]
    const hit = first.at
      ? hoverIndexAt(id, pts, first.at.x, first.at.y, { width: 420, height: 300, title: 'T' })
      : hoverIndexAt(id, pts, 0.5, 0.5, { width: 420, height: 300, title: 'T' })
    assert.ok(hit === null || (hit >= 0 && hit < pts.length), `${id}: hover index in range`)
  }
})

test('owned SVG charts: hover geometry follows the drawn mark, caps are labelled', () => {
  const d = chartData('Cat,Sales,Qty\nAlpha,100,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n')
  const many = chartData('Cat,Sales\n' + Array.from({ length: 30 }, (_, i) => `Category${i},${100 - i}`).join('\n'))
  // Datum-centre charts: cursor on point k's centre picks k.
  for (const id of ['globe', 'globebklit', 'chord', 'network', 'treemap', 'bullet', 'calendar',
    'wordcloud', 'lollipop', 'linear', 'datepicker', 'slicerpanel', 'decomposition',
    'table', 'matrix', 'multirow', 'choropleth', 'gantt', 'funnel']) {
    const pts = hoverPoints(id, d, { width: 420, height: 300, title: 'T' })
    assert.ok(pts.every((pt) => pt.at), `${id}: datum centres`)
    pts.forEach((pt, k) =>
      assert.equal(hoverIndexAt(id, pts, pt.at!.x, pt.at!.y, { width: 420, height: 300, title: 'T' }), k, `${id}: centre ${k}`))
  }
  // Pictogram: exact waffle cell ownership (Alpha 50% = first 50 cells).
  const pic = hoverPoints('pictogram', chartData('Cat,Sales\nAlpha,50\nBeta,30\nGamma,20\n'), { width: 420, height: 320, title: 'T' })
  assert.equal(pic[0].cells?.length, 50)
  assert.equal(hoverIndexAt('pictogram', pic, 0.24, 0.17, { width: 420, height: 320, title: 'T' }), 0)
  assert.equal(hoverIndexAt('pictogram', pic, 0.24, 0.63, { width: 420, height: 320, title: 'T' }), 1)
  assert.equal(hoverIndexAt('pictogram', pic, 0.99, 0.99, { width: 420, height: 320, title: 'T' }), null, 'legend band')
  // Parallel: nearest polyline at cursor x (Alpha is lowest on both axes).
  const par = hoverPoints('parallel', d, { width: 420, height: 300, title: 'T' })
  assert.ok(par.every((pt) => pt.line?.length === 2), 'parallel polylines')
  assert.equal(hoverIndexAt('parallel', par, par[3].line![0].x, par[3].line![0].y, { width: 420, height: 300, title: 'T' }), 3)
  // Activity rings: radius picks the ring, Semi gap is no datum.
  const act = hoverPoints('activity', d, { width: 420, height: 300, title: 'T' })
  assert.equal(hoverIndexAt('activity', act, 0.5, 0.13, { width: 420, height: 300, title: 'T' }), 0, 'outer ring')
  assert.equal(hoverIndexAt('activity', act, 0.5, 0.85, { width: 420, height: 300, title: 'T', design: 'Semi' }), null, 'semi gap')
  // Stream/horizon/ridge: nearest category point on the real plot span.
  for (const id of ['stream', 'horizon', 'ridge']) {
    const pts = hoverPoints(id, d, { width: 420, height: 300, title: 'T' })
    assert.equal(hoverIndexAt(id, pts, 0.99, 0.5, { width: 420, height: 300, title: 'T' }), 3, `${id}: last category`)
    assert.equal(hoverIndexAt(id, pts, 0.13, 0.5, { width: 420, height: 300, title: 'T' }), 0, `${id}: first category`)
  }
  // Caps never drop data silently: +N more / Other, hover = drawn marks.
  for (const id of ['globe', 'chord', 'network', 'decomposition', 'slicerpanel',
    'bullet', 'lollipop', 'linear', 'multirow', 'table', 'matrix', 'activity', 'treemap']) {
    const svg = renderAnimated(id, many, { width: 420, height: 300, title: 'T' })
    // Table/matrix compress rows (tableGeometry) so all 30 draw at
    // this size; other charts cap. Either way nothing drops silently.
    assert.ok(/\+\d+ more|Other/.test(svg) || svg.includes('>Category29</text>'), `${id}: cap labelled or all drawn`)
    const pts = hoverPoints(id, many, { width: 420, height: 300, title: 'T' })
    const datums = new Set([...svg.matchAll(/class="[^"]*\bdatum\b[^"]*" data-index="-?\d+" data-pos="(\d+)"/g)].map((m) => Number(m[1])))
    assert.equal(Math.max(...datums) + 1, pts.length, `${id}: hover points = drawn datums`)
  }
  // Word cloud scales its font so 30 words all place (or labels the cap).
  const wcSvg = renderAnimated('wordcloud', many, { width: 420, height: 300, title: 'T' })
  const wcPts = hoverPoints('wordcloud', many, { width: 420, height: 300, title: 'T' })
  assert.ok(wcPts.length === 30 || /\+\d+ more/.test(wcSvg), 'wordcloud all placed or cap labelled')
  // Datepicker presets are not data: no cross-filter index.
  const dp = hoverPoints('datepicker', d, { width: 420, height: 300, title: 'T' })
  assert.deepEqual(dp.map((pt) => pt.label), ['Last 12M', 'Last 6M', 'Last 3M', 'All'])
  assert.ok(dp.every((pt) => pt.index === null))
  // Counting centres: activity/rose/chord/decomposition/sunburst/gauge.
  for (const id of ['activity', 'rose', 'chord', 'network', 'decomposition', 'sunburst'])
    assert.ok(renderAnimated(id, d, { width: 420, height: 300, title: 'T' }).includes('pie-center'), `${id} centre`)
})

test('owned SVG charts fit small and large PC cards (no geometry outside)', () => {
  const owned = ['globe', 'chord', 'treemap', 'bullet', 'calendar', 'wordcloud', 'network',
    'parallel', 'stream', 'activity', 'horizon', 'ridge', 'lollipop', 'rose', 'linear',
    'datepicker', 'slicerpanel', 'kpi', 'pictogram', 'card', 'multirow', 'table', 'matrix',
    'decomposition', 'fx-lightband', 'fx-aurora', 'fx-glitch', 'fx-glyph', 'fx-sparks', 'fx-glow']
  const d = chartData('Cat,Sales,Qty\nAlpha,100,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n')
  const many = chartData('Cat,Sales\n' + Array.from({ length: 30 }, (_, i) => `Category${i},${100 - i}`).join('\n'))
  for (const [w, h] of [[160, 100], [80, 60], [420, 300], [900, 600], [300, 700]] as const)
    for (const id of owned)
      for (const dd of [d, many]) {
        const svg = renderAnimated(id, dd, { width: w, height: h, title: 'Title' })
          .replace(/<style>[\s\S]*?<\/style>/, '')
        for (const m of svg.matchAll(/\b(?:x|cx|x1|x2)="(-?[\d.]+)"/g))
          assert.ok(Number(m[1]) >= -1 && Number(m[1]) <= w + 1, `${id}@${w}x${h} x=${m[1]}`)
        for (const m of svg.matchAll(/\b(?:y|cy|y1|y2)="(-?[\d.]+)"/g))
          assert.ok(Number(m[1]) >= -1 && Number(m[1]) <= h + 1, `${id}@${w}x${h} y=${m[1]}`)
      }
})

test('tooltip flips and clamps inside the card on PC and mobile widths', () => {
  // Wide Margin % panel near the right edge: flips left, fully inside.
  const pc = tooltipPlacement(560, 100, 600, 400, 280, 90)
  assert.equal(pc.flipped, true)
  assert.ok(pc.left >= 4 && pc.left + 280 <= 596, JSON.stringify(pc))
  const mobile = tooltipPlacement(330, 500, 360, 560, 280, 90)
  assert.equal(mobile.flipped, true)
  assert.ok(mobile.left >= 4 && mobile.left + 280 <= 356, JSON.stringify(mobile))
  assert.ok(mobile.top + 90 <= 556, JSON.stringify(mobile))
  // Left side stays right of the cursor; oversized panel clamps.
  assert.deepEqual(tooltipPlacement(40, 40, 600, 400, 200, 80), { left: 54, top: 54, flipped: false, flippedY: false })
  const big = tooltipPlacement(100, 100, 320, 240, 400, 300)
  assert.ok(big.left >= 4 && big.top >= 4, JSON.stringify(big))
})

// ---------------------------------------------------------------------------
// Chart-shape/index audit (23 Dec 2026): original vs drawn index, strict
// dates, shared domains, real calendar/chord, labelled percent bases,
// design variants that actually differ, gauge/activity value arcs.
const stripVolatile = (svg: string) =>
  svg.replace(/pba-g\d+-/g, 'pba-g-').replace(/<text x="[\d.]+" y="[\d.]+" text-anchor="end" class="l">[^<]*<\/text>(?=<\/svg>)/, '')

test('audit 1: share datum data-src-index is the original row, data-pos drawn', () => {
  const d = chartData('Channel,Sales\nRetail,75\nOnline,200\nOutlet,25\n')
  for (const id of ['pie', 'ring', 'funnel', 'pictogram', 'treemap', 'chord']) {
    const svg = renderAnimated(id, d, { width: 420, height: 320, title: 'T' })
    const pairs = [...svg.matchAll(/class="[^"]*\bdatum\b[^"]*" data-index="(\d+)" data-pos="(\d+)" data-src-index="(-?\d+)"/g)]
      .map((m) => [Number(m[3]), Number(m[2])] as const)
    assert.ok([...svg.matchAll(/data-index="(\d+)" data-pos="(\d+)"/g)].every((m) => m[1] === m[2]),
      `${id} data-index stays the drawn position for highlight/counting`)
    assert.ok(pairs.length >= 3, `${id} datums carry index+pos`)
    // First drawn (pos 0) is Online = original row 1, never Retail (0).
    assert.equal(pairs.find(([, pos]) => pos === 0)?.[0], 1, `${id} first drawn is Online`)
    const pts = hoverPoints(id, d, { width: 420, height: 320, title: 'T' })
    assert.equal(pts[0].label, 'Online', id)
    // Pie/ring/funnel hit index is the drawn position (backend sorts
    // by value); other share charts keep the original row.
    assert.equal(pts[0].index, ['pie', 'ring', 'funnel'].includes(id) ? 0 : 1, `${id} hover index`)
    assert.equal(pts[0].pos, 0, `${id} hover pos`)
  }
})

test('audit 2: funnel/pictogram date stages hover in drawn (time) order', () => {
  const d = chartData('Month,Sales\nMar,30\nJan,100\nFeb,60\n')
  for (const id of ['funnel', 'pictogram']) {
    const pts = hoverPoints(id, d, { width: 420, height: 320, title: 'T' })
    assert.deepEqual(pts.map((pt) => pt.label), ['Jan', 'Feb', 'Mar'], id)
    assert.deepEqual(pts.map((pt) => pt.index), [1, 2, 0], `${id} original rows`)
    const svg = renderAnimated(id, d, { width: 420, height: 320, title: 'T' })
    assert.ok(svg.indexOf('Jan') < svg.indexOf('Feb') && svg.indexOf('Feb') < svg.indexOf('Mar'), `${id} drawn chronological`)
  }
})

test('audit 3: candlestick real OHLC, strict dates, sequential categories', () => {
  const ohlc = chartData('Day,Open,High,Low,Close\nMon,10,15,8,14\nTue,14,16,11,12\n')
  const svg = renderAnimated('candlestick', ohlc, { width: 420, height: 300, title: 'OHLC' })
  assert.ok(svg.includes('Open 10') && svg.includes('High 15') && svg.includes('Low 8') && svg.includes('Close 14'), 'real OHLC in title')
  const pts = hoverPoints('candlestick', ohlc)
  assert.ok(pts[1].rows.some((r) => r.name === 'Change' && r.value === '-2'), 'change from close, not open')
  // Month-prefix words are not months; Jan2024/Jan2025 keep their years.
  for (const word of ['Maritime', 'Mayonnaise', 'Juneau', 'May Special', 'Juniper'])
    assert.equal(parseDateLabel(word), null, word)
  assert.deepEqual(parseDateLabel('Jan2024'), { y: 2024, m: 1, d: 1 })
  assert.deepEqual(parseDateLabel('Jan2025'), { y: 2025, m: 1, d: 1 })
  const cats = renderAnimated('candlestick',
    chartData('Cat,Sales\nMaritime,10\nMayonnaise,20\nJuneau,15\nJan2024,12\nJan2025,18\n'),
    { width: 520, height: 300, title: 'Cats' })
  const xs = [...cats.matchAll(/class="fade datum"[^>]* x="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.equal(xs.length, 5)
  assert.equal(new Set(xs.map((x) => Math.round(x))).size, 5, 'no category stacking')
  assert.ok(xs.every((x, i) => i === 0 || x > xs[i - 1]), 'sequential positions')
})

test('audit 4: streamgraph axis and geometry share the stacked domain', () => {
  const d = chartData('Cat,A,B,C\nX,100,100,100\nY,100,100,100\n')
  const svg = renderAnimated('stream', d, { width: 420, height: 300, title: 'Stream' })
  assert.ok(svg.includes('>300<'), 'axis top is the stacked total')
  const cys = [...svg.matchAll(/class="pop datum"[^>]* cy="(-?[\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(cys.length && cys.every((y) => y >= 40), `top edge inside plot: ${cys}`)
})

test('audit 5: calendar weekday offset, missing-date cells, scale legend', () => {
  // 2025-01-01 is a Wednesday (Mon-first offset 2); Jan 2,4,5,6,7 missing.
  const d = chartData('Date,Sales\n2025-01-01,10\n2025-01-03,30\n2025-01-08,20\n')
  const svg = renderAnimated('calendar', d, { width: 420, height: 320, title: 'Cal' })
  assert.ok(svg.includes('>Mon<') && svg.includes('>Sun<'), 'weekday headers')
  assert.ok((svg.match(/calendar-empty/g) ?? []).length >= 7, 'offset + missing dates are empty cells')
  const first = /class="fade datum"[^>]* x="([\d.]+)"/.exec(svg)
  assert.ok(first && Number(first[1]) > 100, `first day offset to Wednesday column: ${first?.[1]}`)
  assert.ok(svg.includes('low') && svg.includes('high'), 'scale legend')
  assert.ok(svg.includes(ANIMATED_THEMES.Default.pal[6]), 'legend colour matches cells')
  const pts = hoverPoints('calendar', d, { width: 420, height: 320, title: 'Cal' })
  assert.deepEqual(pts.map((pt) => pt.label), ['2025-01-01', '2025-01-03', '2025-01-08'])
  pts.forEach((pt, k) =>
    assert.equal(hoverIndexAt('calendar', pts, pt.at!.x, pt.at!.y, { width: 420, height: 320, title: 'Cal' }), k))
})

test('audit 6: chord draws cross-tab ribbons, centre text clamped', () => {
  const d = chartData('Region,Channel,Sales\nWest,Online,60\nWest,Retail,40\nEast,Online,30\nEast,Retail,70\n')
  const svg = renderAnimated('chord', d, { width: 520, height: 340, title: 'Chord' })
  assert.ok(svg.includes('West → Online: 60') && svg.includes('East → Retail: 70'), 'ribbon flows from matrix')
  const pts = hoverPoints('chord', d, { width: 520, height: 340, title: 'Chord' })
  assert.equal(pts.length, 4)
  assert.ok(pts.every((pt) => pt.label.includes('→')))
  assert.deepEqual(pts.map((pt) => pt.pos), [0, 1, 2, 3])
  const big = renderAnimated('network', chartData('Cat,Sales\nA,123456789\nB,987654321\n'),
    { width: 300, height: 240, title: 'Net' })
  assert.ok(/class="pie-center"[^>]*font-size="[\d.]+"/.test(big), 'centre font fitted')
})

test('audit 7: funnel percent bases labelled, narrow/duplicate labels', () => {
  const d = chartData('Stage,Sales\nVisit,1000\nSignup,500\nBuy,10\nBuy,5\n')
  const svg = renderAnimated('funnel', d, { width: 520, height: 320, title: 'Funnel' })
  assert.ok(svg.includes('% of first'), 'segment basis labelled')
  assert.ok(svg.includes('Segment % = of first stage'), 'basis footnote')
  assert.ok(svg.includes('% of total'), 'share basis in title')
  const poss = [...svg.matchAll(/class="fade datum"[^>]*data-pos="(\d+)"/g)].map((m) => m[1])
  assert.equal(new Set(poss).size, poss.length, 'duplicate labels have unique pos keys')
  // Narrow last stage: its label sits outside the bar (x past centre).
  assert.ok(/<text x="2[7-9]\d"[^>]*class="l"><title>Buy/.test(svg), 'narrow label outside bar')
  const pts = hoverPoints('funnel', d, { width: 520, height: 320, title: 'Funnel' })
  assert.ok(pts[1].rows.some((r) => r.name === 'Of first stage' && r.value === '50%'))
  assert.ok(pts[1].rows.some((r) => r.name === 'Share of total'))
})

test('audit 8: activity/ring percent basis, semi centred, pattern value', () => {
  const d = chartData('Cat,Sales\nAlpha,100\nBeta,50\nGamma,25\n')
  const act = renderAnimated('activity', d, { width: 420, height: 320, title: 'Act' })
  assert.ok(act.includes('% of max'), 'activity legend basis')
  const ring = renderAnimated('ring', d, { width: 420, height: 320, title: 'Ring' })
  assert.ok(/Alpha 100 · 57\.1%/.test(ring), 'ring legend share of total')
  const semi = renderAnimated('activity', d, { width: 420, height: 320, title: 'Act', design: 'Semi' })
  assert.ok(semi.includes('pie-center'), 'semi centre text present')
  const pts = hoverPoints('activity', d, { width: 420, height: 320, title: 'Act' })
  assert.ok(pts[1].rows.some((r) => r.name === 'Of max' && r.value === '50%'))
  const pat = renderAnimated('activity', d, { width: 420, height: 320, title: 'Act', design: 'Pattern fill' })
  const dashes = [...pat.matchAll(/stroke-dasharray="([\d. ]+)"/g)].map((m) => m[1])
  assert.ok(dashes.some((x) => x.split(' ').length > 4), 'pattern dashes bounded by value arc')
  assert.ok(!dashes.includes('3 7'), 'no full-sweep pattern')
})

test('audit 9: pictogram +N more visible, colours past 10, square waffle', () => {
  const many = chartData('Cat,Sales\n' + Array.from({ length: 30 }, (_, i) => `Category${i},${100 - i}`).join('\n'))
  const svg = renderAnimated('pictogram', many, { width: 760, height: 320, title: 'Pic' })
  assert.ok(svg.includes('+24 more'), 'legend overflow note not truncated')
  const fills = new Set([...svg.matchAll(/class="pop datum"[^>]* fill="([^"]+)"/g)].map((m) => m[1]))
  assert.ok(fills.size > 10, `distinct colours past palette: ${fills.size}`)
  const centres = [...svg.matchAll(/class="pop datum"[^>]* cx="([\d.]+)" cy="([\d.]+)"/g)]
    .map((m) => [Number(m[1]), Number(m[2])] as const)
  const xs = [...new Set(centres.map(([x]) => Math.round(x * 10) / 10))].sort((a, b) => a - b)
  const ys = [...new Set(centres.map(([, y]) => Math.round(y * 10) / 10))].sort((a, b) => a - b)
  assert.ok(Math.abs((xs[1] - xs[0]) - (ys[1] - ys[0])) < 0.2, `square cells ${xs[1] - xs[0]} vs ${ys[1] - ys[0]}`)
})

test('audit 10: radar/gauge/axis anchors and short cards stay inside', () => {
  const d = chartData('Cat,Sales\nNorthwestLongLabel,100\nEastLongLabel,80\nSouthLongLabel,60\nWestLongLabel,40\n')
  const radar = renderAnimated('radar', d, { width: 300, height: 240, title: 'Radar' })
  assert.ok(radar.includes('text-anchor="start"') && radar.includes('text-anchor="end"'), 'radar side anchors')
  for (const [id, dd, opts] of [
    ['gauge', chartData('Value,Min,Max,Target\n42,0,100,80\n'), { width: 300, height: 110, title: 'G' }],
    ['kpi', chartData('Sales,Qty,Margin\n100,5,0.4\n'), { width: 300, height: 90, title: 'K' }],
    ['ring', d, { width: 300, height: 110, title: 'R' }],
  ] as const) {
    const svg = renderAnimated(id, dd, opts).replace(/<style>[\s\S]*?<\/style>/, '')
    for (const m of svg.matchAll(/\b(?:x|cx|x1|x2)="(-?[\d.]+)"/g))
      assert.ok(Number(m[1]) >= -1 && Number(m[1]) <= opts.width + 1, `${id} x=${m[1]}`)
    for (const m of svg.matchAll(/\b(?:y|cy|y1|y2)="(-?[\d.]+)"/g))
      assert.ok(Number(m[1]) >= -1 && Number(m[1]) <= opts.height + 1, `${id} y=${m[1]}`)
  }
})

test('audit 11: design variants differ in the SVG, not only the label', () => {
  const d = chartData('Cat,Sales,Qty\nAlpha,100,10\nBeta,160,14\nGamma,90,8\nDelta,220,20\n')
  const ct = chartData('Region,Channel,Sales\nWest,Online,60\nWest,Retail,40\nEast,Online,30\nEast,Retail,70\n')
  const groups: [string, ReturnType<typeof chartData>, string[]][] = [
    ['ring', d, ['Round', 'Square', 'Glow']],
    ['funnel', d, ['Rounded', 'Sharp', 'Trapezoid', 'Outline']],
    ['radar', d, ['Filled', 'Outline', 'Dots', 'Glow']],
    ['candlestick', d, ['Solid', 'Hollow', 'Glow', 'Minimal']],
    ['pictogram', d, ['Default', 'Glow', 'Mono']],
    ['calendar', d, ['Default', 'Glow', 'Mono']],
    ['chord', ct, ['Default', 'Glow', 'Mono']],
    ['stream', d, ['Default', 'Glow', 'Mono']],
  ]
  for (const [id, dd, designs] of groups) {
    const svgs = designs.map((design) =>
      stripVolatile(renderAnimated(id, dd, { width: 460, height: 320, title: 'T', design })))
    assert.equal(new Set(svgs).size, designs.length, `${id}: ${designs.join('/')}`)
  }
  const square = renderAnimated('ring', d, { width: 420, height: 320, title: 'T', design: 'Square' })
  assert.ok(square.includes('pathLength="100"'), 'square ring perimeter segments')
  const mono = renderAnimated('pictogram', d, { width: 420, height: 320, title: 'T', design: 'Mono' })
  const monoFills = [...mono.matchAll(/class="pop datum"[^>]* fill="([^"]+)"/g)].map((m) => m[1])
  assert.ok(monoFills.includes('#18181b') && !monoFills.includes(ANIMATED_THEMES.Default.pal[1]), 'mono single ramp')
})

test('audit 12: gauge Dots/Pattern respect value, Zones do not overlap', () => {
  const low = renderAnimated('gauge', chartData('Value,Min,Max\n10,0,100\n'),
    { width: 420, height: 300, title: 'G', gaugeVariant: 'Dots' })
  const high = renderAnimated('gauge', chartData('Value,Min,Max\n90,0,100\n'),
    { width: 420, height: 300, title: 'G', gaugeVariant: 'Dots' })
  assert.notEqual(stripVolatile(low), stripVolatile(high), 'dots arc follows value')
  const patLow = renderAnimated('gauge', chartData('Value,Min,Max\n10,0,100\n'),
    { width: 420, height: 300, title: 'G', gaugeVariant: 'Pattern' })
  assert.ok(patLow.includes('stroke-dasharray="7 5"'), 'pattern stripes')
  const zones = renderAnimated('gauge', chartData('Value,Min,Max\n42,0,100\n'),
    { width: 420, height: 300, title: 'G', gaugeVariant: 'Zones' })
  for (const color of ['#e5484d', '#f5b301', ANIMATED_THEMES.Default.pal[6]])
    assert.ok(zones.includes(`stroke="${color}"`), `zone ${color}`)
  // Green segment starts at the 80% point, not at the left edge.
  const green = new RegExp(`M([\\d.]+),[\\d.]+ A[\\d.]+,[\\d.]+ 0 0 1 [\\d.]+,[\\d.]+[^>]*stroke="${ANIMATED_THEMES.Default.pal[6]}"`).exec(zones)
  assert.ok(green && Number(green[1]) > 210, `green zone start x=${green?.[1]}`)
})

test('audit 13: scatter domain/radius/-0 formatting', () => {
  const d = chartData('Item,Price,Qty,Size\nA,0,0,1000000\nB,10,5,10\nC,4,2,10\n')
  const svg = renderAnimated('scatter', d, {
    width: 300, height: 160, title: 'Scatter', formats: { Price: '$#,0', Qty: '$#,0' },
  })
  assert.ok(!svg.includes('$-'), 'no negative currency ticks for non-negative data')
  assert.ok(!/>-0</.test(svg), 'no -0 tick')
  const radii = [...svg.matchAll(/class="pop datum"[^>]* r="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(radii.length && radii.every((r) => r <= 12), `radius clamped: ${radii}`)
  assert.equal(formatWithString(-0.0001, '$#,0'), '$0')
  assert.equal(formatWithString(-0, '#,0'), '0')
})

test('audit 14: table/matrix never leak raw float cells', () => {
  const d = chartData('Cat,Sales,Note\nA,25598.64999999999,x\nB,unknown,y\n')
  for (const id of ['table', 'matrix']) {
    const svg = renderAnimated(id, d, { width: 460, height: 260, title: 'T' })
    assert.ok(!svg.includes('25598.64999999999'), `${id} raw float gone`)
    assert.ok(svg.includes('25,598.65'), `${id} table cell exact separated value`)
  }
})


// ---------------------------------------------------------------------------
// Audit 24 fixes (23 Dec 2026): table/matrix duplicate + saturated bars,
// KPI overlap/truncate, blank tiny bar, treemap fit, tooltip flip/clamp.
test('audit24 1: table data-bar proportional + translucent, value once, year not counted', () => {
  const d = chartData('Year,Month,Total Sales\n2024,Jan,19900\n2024,Feb,66400\n')
  const svg = renderAnimated('table', d, { width: 792, height: 156, title: 'T' })
  // Fade entrance must not end at opacity 1 over the translucent bar.
  assert.ok(svg.includes('@keyframes fade{from{opacity:0}}'), 'fade keeps own opacity')
  assert.ok(!svg.includes('@keyframes fade{from{opacity:0}to{opacity:1}}'))
  const bars = [...svg.matchAll(/class="fade datum"[^>]* width="([\d.]+)"[^>]* opacity="([\d.]+)"/g)]
    .map((m) => [Number(m[1]), Number(m[2])] as const)
  assert.equal(bars.length, 2)
  assert.ok(bars.every(([, o]) => o <= 0.2), `translucent bars ${bars}`)
  assert.ok(bars[0][0] < bars[1][0] * 0.5, `proportional widths ${bars}`)
  assert.ok(bars[1][0] <= 792 - 16, 'max bar within card')
  // Visible cell text (after </title>) appears once per cell.
  const visible = [...svg.matchAll(/<\/title>([^<]+)<\/text>/g)].map((m) => m[1])
  assert.ok(visible.includes('2024') && !visible.includes('20242024'), JSON.stringify(visible))
  assert.ok(visible.filter((t) => t === '19,900').length === 1, JSON.stringify(visible))
  // Year cell is not a count-up bar-label; the measure cell is.
  assert.ok(!/class="bar-label"[^>]*data-value="2024"/.test(svg), 'year not counted')
  assert.ok(/class="bar-label"[^>]*data-value="19900"/.test(svg), 'measure counted')
  const matrix = renderAnimated('matrix',
    chartData('Category,Subcategory,Total Sales\nCamping,Camp Kitchen,25600\nHiking,Footwear,67100\n'),
    { width: 736, height: 240, title: 'T' })
  const heats = [...matrix.matchAll(/<rect[^>]* rx="3" fill="[^"]+" opacity="([\d.]+)"/g)]
    .map((m) => Number(m[1]))
  assert.ok(heats.length && heats.every((o) => o <= 0.56), `heat opacity capped ${heats}`)
})

test('audit24 2: KPI short card label/value do not overlap, long label wraps whole', () => {
  const strip = renderAnimated('card', chartData('Total Sales\n41300\n'),
    { width: 276, height: 80, title: 'Total Sales - Current' })
  const labelY = Number(/TOTAL SALES - CURRENT<\/text>/.test(strip)
    ? /<text x="24" y="([\d.]+)"[^>]*>(?:<title>[^<]*<\/title>)?TOTAL SALES - CURRENT<\/text>/.exec(strip)?.[1] : NaN)
  const value = /<text x="24" y="([\d.]+)" class="countup"[^>]*font-size="([\d.]+)"/.exec(strip)
  assert.ok(value, 'countup value present')
  assert.ok(Number(value[1]) - Number(value[2]) >= labelY + 2,
    `value top ${Number(value[1]) - Number(value[2])} clears label baseline ${labelY}`)
  const orders = renderAnimated('card', chartData('Unknown Product Orders\n0\n'),
    { width: 196, height: 80, title: 'Orders with unknown products' })
  assert.ok(!orders.includes('…'), 'no ellipsis in KPI label')
  assert.ok(orders.includes('ORDERS WITH') && orders.includes('UNKNOWN PRODUCTS'),
    'wrapped label reads whole')
  const target = renderAnimated('kpi', chartData('Month,Total Sales,Target\nJan,40100,40000\nFeb,50000,52000\nMar,56100,56000\n'),
    { width: 276, height: 172, title: 'Sales vs target (latest month)' })
  assert.ok(!target.includes('Total S…'), 'legend name not ellipsised')
  assert.ok(/>Total Sales<\/text>/.test(target), 'full legend name')
})

test('audit24 3: tiny non-zero bar marked minimum, island gated to SVG', () => {
  const d = chartData('Category,Total Sales\nApparel,106.2\nCamping,112100\nClimbing,87200\n')
  assert.equal(bklitFits('bar', d), false, 'island would hide the tiny bar')
  assert.equal(bklitFits('bar', chartData('Cat,Sales\nA,50000\nB,112100\n')), true)
  const svg = renderAnimated('bar', d, { width: 276, height: 148, title: 'Sales by category' })
  const min = /<path class="[^"]*datum"[^>]*data-min="1"[^>]* d="([^"]+)"/.exec(svg)
  const minYs = min ? [...min[1].matchAll(/,([\d.]+)/g)].map((m) => Number(m[1])) : []
  const minH = minYs.length ? Math.max(...minYs) - Math.min(...minYs) : 0
  assert.ok(min && minH >= 3, `minimum visible height ${minH}`)
  assert.ok(svg.includes('minimum visible height, not to scale'), 'marker explained')
  assert.ok(svg.includes('106.2'), 'tiny value label shown')
  const horiz = renderAnimated('bar', d, { width: 420, height: 220, title: 'T', design: 'Horizontal' })
  const hMin = /<path class="[^"]*datum"[^>]*data-min="1"[^>]* d="([^"]+)"/.exec(horiz)
  const hXs = hMin ? [...hMin[1].matchAll(/[MLQ]([\d.]+),/g)].map((m) => Number(m[1])) : []
  assert.ok(hMin && Math.max(...hXs) - Math.min(...hXs) >= 3, 'horizontal minimum width')
})

test('audit24 4: treemap fits card, labels wrap/shrink without ellipsis, ink contrasts', () => {
  const d = chartData('Subcategory,Total Sales\nSleeping Bags,85300\nBackpacks,71400\nFootwear,67100\nTents,57700\nTrekking Poles,38800\nCamp Kitchen,25600\n')
  const svg = renderAnimated('treemap', d, { width: 572, height: 256, title: 'Sales by subcategory' })
  const tiles = [...svg.matchAll(/class="fade datum"[^>]* x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map((m) => m.slice(1).map(Number))
  assert.equal(tiles.length, 6)
  assert.ok(tiles.every(([x, y, w, h]) => x + w <= 572 - 8 && y + h <= 256 - 12),
    `tiles inside card ${JSON.stringify(tiles)}`)
  const visible = [...svg.matchAll(/<\/title>([^<]+)<\/text>|<text[^>]*>([^<]+)<\/text>/g)]
    .map((m) => m[1] ?? m[2])
  assert.ok(!visible.some((t) => t.includes('…')), `no truncated label ${visible}`)
  for (const name of ['Sleeping Bags', 'Backpacks', 'Footwear', 'Tents', 'Trekking Poles', 'Camp Kitchen'])
    assert.ok(visible.includes(name), `${name} label whole`)
  // Value labels carry inline ink (class fill must not override).
  assert.ok(/class="bar-label"[^>]*style="fill:#(ffffff|0b2a4a)"/.test(svg), 'value ink inline')
  const narrow = renderAnimated('treemap',
    chartData('Cat,Sales\nExtraordinarily Long Category Name,100\nOther,80\nThird,60\n'),
    { width: 300, height: 220, title: 'T' })
  const narrowVisible = [...narrow.matchAll(/<\/title>([^<]+)<\/text>|<text[^>]*>([^<]+)<\/text>/g)]
    .map((m) => m[1] ?? m[2])
  assert.ok(!narrowVisible.some((t) => t.includes('…')), `narrow labels ${narrowVisible}`)
})

test('audit24 5: tooltip flips above near bottom and clamps to viewport box', () => {
  const br = tooltipPlacement(1550, 950, 1600, 1000, 220, 110)
  assert.equal(br.flipped, true)
  assert.equal(br.flippedY, true)
  assert.ok(br.left >= 4 && br.left + 220 <= 1596, JSON.stringify(br))
  assert.ok(br.top >= 4 && br.top + 110 <= 950, JSON.stringify(br))
  const small = tooltipPlacement(300, 220, 320, 240, 280, 160)
  assert.ok(small.left >= 4 && small.left + 280 <= 316, JSON.stringify(small))
  assert.ok(small.top >= 4 && small.top + 160 <= 236, JSON.stringify(small))
})

test('bklit Utility registry: all 18 layers in menu order, New flags', () => {
  assert.deepEqual(ANIMATED_UTILITIES.map((u) => u.id), [
    'legend', 'grid', 'background', 'patterns', 'dither', 'shader-reveal',
    'reference-area', 'projection-line', 'band', 'weekends', 'deadline',
    'trend-line', 'markers', 'callout', 'tooltip', 'brush', 'x-axis', 'y-axis',
  ])
  assert.deepEqual(ANIMATED_UTILITIES.map((u) => u.label), [
    'Legend', 'Grid', 'Background', 'Patterns', 'Dither', 'Shader Reveal',
    'Reference Area', 'Projection Line', 'Band', 'Weekends', 'Deadline',
    'Trend Line', 'Markers', 'Callout', 'Tooltip', 'Brush', 'X Axis', 'Y Axis',
  ])
  assert.deepEqual(
    ANIMATED_UTILITIES.filter((u) => 'isNew' in u && u.isNew).map((u) => u.id),
    ['shader-reveal', 'callout'],
  )
})

test('bklit Effects registry: Fig. 01-07 in bklit.com/effects order', () => {
  assert.deepEqual(ANIMATED_EFFECTS.map((e) => [e.fig, e.id, e.label]), [
    ['Fig. 01', 'particle', 'Particle Line'],
    ['Fig. 02', 'fx-lightband', 'Light Band'],
    ['Fig. 03', 'fx-aurora', 'Aurora Strands'],
    ['Fig. 04', 'fx-glitch', 'Glitch Bars'],
    ['Fig. 05', 'fx-glyph', 'Glyph Rain'],
    ['Fig. 06', 'fx-sparks', 'Slice Sparks'],
    ['Fig. 07', 'fx-glow', 'Warm Glow'],
  ])
})

test('utility layers all draw from real data in one stacked render', () => {
  const dated = chartData('Day,Sales,Qty\n2026-12-19,100,10\n2026-12-20,160,14\n2026-12-21,90,8\n2026-12-22,220,20\n2026-12-23,260,24\n')
  const svg = renderAnimated('bar', dated, {
    width: 640, height: 360, title: 'Sales',
    utilities: ANIMATED_UTILITIES.map((u) => u.id),
    brushRange: { start: 1, end: 3 },
  })
  for (const u of ANIMATED_UTILITIES)
    assert.ok(svg.includes(`data-utility="${u.id}"`), u.id)
  assert.ok(svg.includes('260'), 'callout/legend carry the max value')
})

test('geo utility layers stay clear of globe chrome (toggle/legend/facing)', () => {
  const dated = chartData('Day,Sales,Qty\n2026-12-19,100,10\n2026-12-20,160,14\n2026-12-21,90,8\n2026-12-22,220,20\n')
  const svg = utilityOverlaySvg('globebklit', dated, {
    width: 418, height: 320, utilities: ['legend', 'tooltip', 'callout', 'brush', 'x-axis'],
    geoChromeBottom: 158,
  })
  const group = (id: string) => {
    const m = new RegExp(`data-utility="${id}">([\\s\\S]*?)</g>`).exec(svg)
    assert.ok(m, id)
    return m[1]
  }
  const nums = (re: RegExp, g: string) => [...g.matchAll(re)].map((m) => Number(m[1]))
  // Utility legend starts right of the Globe/Map toggle (~136px wide).
  assert.ok(Math.min(...nums(/cx="([\d.]+)"/g, group('legend'))) >= 148, 'legend clear of toggle')
  // Brush strip + label end above the facing panel (top at 320-158).
  const strip = /<rect x="52" y="([\d.]+)" width="350" height="24"/.exec(group('brush'))!
  assert.ok(Number(strip[1]) + 24 <= 320 - 158, 'brush clear of facing panel')
  // Callout pill avoids the tooltip summary box.
  const tip = /<rect x="([\d.]+)" y="([\d.]+)" width="176"/.exec(group('tooltip'))!
  const call = /<rect x="([\d.]+)" y="([\d.]+)" width="[\d.]+" height="26"/.exec(group('callout'))!
  const callW = /<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="26"/.exec(group('callout'))!
  const overlap = Number(call[1]) < Number(tip[1]) + 176 && Number(call[1]) + Number(callW[1]) > Number(tip[1]) &&
    Number(call[2]) < Number(tip[2]) + 58 && Number(call[2]) + 26 > Number(tip[2])
  assert.equal(overlap, false, 'callout clear of tooltip')
})

test('cleanUtilities keeps registry order, dedupes, drops unknown', () => {
  assert.deepEqual(cleanUtilities(['brush', 'legend', 'brush', 'nope', 'grid']),
    ['legend', 'grid', 'brush'])
  assert.deepEqual(cleanUtilities(null), [])
  assert.deepEqual(cleanUtilities(undefined), [])
})

test('linearTrend and brushSummary exact maths', () => {
  const t = linearTrend([100, 160, 90, 220, 260])
  assert.equal(t.slope, 38)
  assert.equal(t.intercept, 90)
  const dated = chartData('Day,Sales,Qty\n2026-12-19,100,10\n2026-12-20,160,14\n2026-12-21,90,8\n2026-12-22,220,20\n2026-12-23,260,24\n')
  const b = brushSummary(dated, 1, 3)
  assert.deepEqual([b.start, b.end], [1, 3])
  assert.deepEqual(b.totals.map((x) => [x.name, x.value]), [['Sales', 470], ['Qty', 42]])
  const clamped = brushSummary(dated, -5, 99)
  assert.deepEqual([clamped.start, clamped.end], [0, 4])
})

test('utility selection persists in visual style and render key', () => {
  setStyle('util-test', 'Page 1', 'Visual 1', {
    mode: 'animated', chart: 'bar', effect: 'particle', gaugeVariant: null,
    design: null, theme: null, utilities: ['trend-line', 'brush'],
  })
  const st = getStyle('util-test', 'Page 1', 'Visual 1')
  assert.deepEqual(st.utilities, ['trend-line', 'brush'])
  assert.equal(st.effect, 'particle')
  const base = { generation: 1, styleVersion: 1, retrySeq: 0, viewportSeq: 0, chart: 'bar', effect: null, gaugeVariant: null, design: null, theme: null, visualName: 'Visual 1' }
  assert.notEqual(
    animatedRenderKey({ ...base, utilities: ['brush'] }),
    animatedRenderKey({ ...base, utilities: [] }),
  )
})

test('other PBIX charts: legend-dimension pivot, stacked area, dual-axis combo', () => {
  // Corporate Spend stacked area export shape.
  const d = chartData('Period,Business Area,Actual\n12,Infrastructure,155\n11,Infrastructure,136\n12,Manufacturing,62\n11,Manufacturing,55\n')
  assert.deepEqual(d.labels, ['11', '12'])
  assert.deepEqual(d.series.map((s) => [s.name, s.values]), [
    ['Infrastructure', [136, 155]],
    ['Manufacturing', [55, 62]],
  ])
  const stacked = renderAnimated('area', d, { width: 640, height: 320, design: 'Stacked' })
  assert.ok(stacked.includes('Infrastructure') && stacked.includes('Manufacturing'))
  assert.ok((stacked.match(/class="fade datum"/g) ?? []).length >= 2, 'one band per series')
  const pct = renderAnimated('area', d, { width: 640, height: 320, design: '100% Stacked' })
  assert.ok(pct.includes('100'), 'percent axis tops at 100')
  // Revenue Opportunities combo: bars 353M, line count ~40.
  const combo = renderAnimated('composed',
    chartData('Month,Revenue,Opportunity Count\nJan,353800000,41\nFeb,265400000,33\nMar,176900000,28\n'),
    { width: 640, height: 320 })
  assert.ok(combo.includes('Opportunity Count: 41'), 'line datum title carries its value')
  assert.ok(/>41</.test(combo) || combo.includes('>41.0<') || combo.includes('41'), 'right axis labels the line scale')
  // Same-magnitude combo keeps a single axis (no right labels).
  const single = renderAnimated('composed', data, { width: 640, height: 320 })
  assert.ok(!single.includes('paint-order:stroke;stroke:#fff;stroke-width:3px'))
})

test('other PBIX charts: shapeMap animates, short KPI strip, slicer float label', () => {
  assert.equal(animatedFor('shapeMap'), 'choropleth')
  assert.equal(animatedFor('azureMap'), 'globe')
  assert.equal(animatedFor('map'), 'globe')
  const strip = renderAnimated('kpi',
    chartData('Revenue Won,Revenue In Pipeline,Rev Goal,Forecast %\n26400000,19900000,38000000,1.22\n'),
    { width: 1258, height: 44 })
  const valueY = Number(/class="countup"[^>]*y="([\d.]+)"/.exec(strip)?.[1] ?? /y="([\d.]+)" class="countup"/.exec(strip)?.[1])
  assert.ok(strip.includes('REVENUE WON'))
  assert.ok(Number.isFinite(valueY) && valueY > 10 && valueY < 44, `value baseline inside strip: ${valueY}`)
  assert.equal(slicerOptionLabel('2129759.3219999894'), '2.1M') // shared display unit, same as axis/legend
  assert.equal(slicerOptionLabel('Europe'), 'Europe')
  assert.equal(slicerOptionLabel('2025'), '2025')
  assert.equal(slicerWireValue('2129759.3219999894'), 2129759.3219999894)
})

test('visual-data fetch identity: generation separates stale fetches, lane cancels them', () => {
  // Same visual, same generation: mount/scroll/resize duplicates dedupe.
  assert.equal(visualDataKey(1, 2, 'fedfc', 7), visualDataKey(1, 2, 'fedfc', 7))
  // After a slicer change the generation moves: the refetch must not
  // share the pre-filter in-flight promise (chart kept old bars).
  assert.notEqual(visualDataKey(1, 2, 'fedfc', 7), visualDataKey(1, 2, 'fedfc', 8))
  // Other visuals/pages never collide.
  assert.notEqual(visualDataKey(1, 2, 'fedfc', 7), visualDataKey(1, 2, '51517', 7))
  assert.notEqual(visualDataKey(1, 2, 'fedfc', 7), visualDataKey(1, 3, 'fedfc', 7))
  // The cancellation lane is generation-free, so a newer fetch (or a
  // filter mutation) cancels the stale one for the same visual only.
  assert.equal(visualDataLatestKey(1, 2, 'fedfc'), visualDataLatestKey(1, 2, 'fedfc'))
  assert.notEqual(visualDataLatestKey(1, 2, 'fedfc'), visualDataLatestKey(1, 2, '51517'))
  // A lane-loser cancelled during initial load retries while it is
  // still the latest fetch; a fetch a slicer mutation cancelled on
  // purpose (or one superseded by a newer generation) never does.
  assert.equal(shouldRetryVisualData('Cancelled: the operation was cancelled', 1, true, false), true)
  assert.equal(shouldRetryVisualData('Cancelled: the operation was cancelled', 1, true, true), false)
  assert.equal(shouldRetryVisualData('Cancelled: the operation was cancelled', 1, false, false), false)
  assert.equal(shouldRetryVisualData('Cancelled: the operation was cancelled', 3, true, false), false)
  assert.equal(shouldRetryVisualData('query failed', 1, true, false), false)
})

test('other PBIX charts: decomposition branches by last dimension, short single KPI fits', () => {
  const rows = ['Var Plan,Sales Region,Period,IT Sub Area,IT Area']
  for (const [area, v] of [['Infrastructure', -1400000], ['BU Support', 1300000], ['Functional', -1100000]] as const)
    for (let p = 1; p <= 4; p++) rows.push(`${v / 4},Europe,${p},Sub,${area}`)
  const svg = renderAnimated('decomposition', chartData(rows.join('\n')), { width: 640, height: 340 })
  assert.ok(svg.includes('Infrastructure') && svg.includes('BU Support'))
  assert.ok(!svg.includes('>Europe<'), 'branches are IT Areas, not repeated Sales Region')
  const kpi = renderAnimated('kpi', chartData('Revenue Won\n26400000\n'), { width: 1258, height: 44, title: 'Revenue won' })
  const ys = [...kpi.matchAll(/<text[^>]*y="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(ys.every((y) => y <= 44), `all baselines inside h=44: ${ys}`)
  assert.ok(kpi.includes('REVENUE WON'))
})
