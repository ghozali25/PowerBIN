import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  chartData,
  defaultDesignFor,
  designsFor,
  hoverLayout,
  hoverPoints,
  renderAnimated,
  slicerLayout,
} from '../src/lib/animated.ts'
import { barEnd, barPath, barRadius } from '../src/lib/barGeometry.ts'
import { chromeScale, chromeVisible } from '../src/lib/canvasEdit.ts'
import { slicerControlScale } from '../src/lib/dashboard.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('column pill: only the value end rounds, baseline stays square', () => {
  // Positive column: top corners curved (Q), bottom corners square —
  // the path reaches both bottom corners with straight lines.
  const col = barPath(10, 20, 40, 100, 8, 'top')
  assert.ok(col.includes('L50,120'), col)
  assert.ok(col.includes('L10,120'), col)
  // Baseline corners are degenerate curves (control == endpoint):
  // square on screen, same command shape for the tween.
  assert.ok(col.includes('Q50,120 50,120'), 'bottom-right square')
  assert.ok(col.includes('Q10,120 10,120'), 'bottom-left square')
  assert.ok(col.includes('Q50,20 50,28'), 'top-right rounded')
  // Negative column rounds the bottom, horizontal bar the right,
  // floating range bars both ends, inner stack segment neither.
  assert.ok(barPath(10, 20, 40, 100, 8, 'bottom').includes('Q50,120 42,120'))
  assert.ok(barPath(10, 20, 40, 100, 8, 'bottom').includes('Q50,20 50,20'))
  assert.equal(barEnd(5, false), 'top')
  assert.equal(barEnd(-5, false), 'bottom')
  assert.equal(barEnd(5, true), 'right')
  assert.equal(barEnd(-5, true), 'left')
  assert.equal(barEnd(5, false, false), 'none')
  // Radius clamps to the bar: a narrow/short mark never becomes a pill.
  assert.equal(barRadius(8, 10, 100), 5)
  assert.equal(barRadius(8, 40, 3), 3)
  assert.equal(barRadius(0, 40, 100), 0)
  // Same command structure for every end: Motion can tween `d`.
  const shapes = (['top', 'bottom', 'left', 'right', 'both', 'none'] as const)
    .map((end) => barPath(0, 0, 40, 80, 6, end).replace(/-?[\d.]+/g, '#'))
  assert.ok(shapes.every((shape) => shape === shapes[0]))
})

test('animated column SVG: path marks, Rounded/Sharp/default identity', () => {
  const data = chartData('Category,Sales\nA,90\nB,60\nC,30\n')
  for (const design of [null, 'Rounded', 'Sharp']) {
    const svg = renderAnimated('bar', data, { width: 420, height: 300, title: 'Sales', design })
    assert.ok(svg.includes('<path class="bar datum"'), `${design} path marks`)
    assert.ok(!/<rect class="bar datum"/.test(svg), `${design} no pill rects`)
  }
  const rounded = renderAnimated('bar', data, { width: 420, height: 300, design: 'Rounded' })
  const sharp = renderAnimated('bar', data, { width: 420, height: 300, design: 'Sharp' })
  assert.notEqual(rounded, sharp, 'Rounded and Sharp differ')
  // Island wiring: Bar/SeriesBar/selection all draw the shared path.
  for (const file of ['../src/bklit/bklit-src/charts/bar.tsx', '../src/bklit/bklit-src/charts/series-bar.tsx', '../src/bklit/bklit-group-a.tsx']) {
    const code = src(file)
    assert.ok(code.includes('barPath('), `${file} uses barPath`)
    assert.ok(!code.includes('<m.rect'), `${file} no rect marks`)
  }
  const bar = src('../src/bklit/bklit-src/charts/bar.tsx')
  assert.ok(!bar.includes('barWidth / 2'), 'no capsule radius')
  assert.ok(bar.includes('isRange ? "both" : barEnd('), 'range bars round both ends only')
})

test('visual identity: stacked and 100% stacked keep their meaning', () => {
  assert.equal(defaultDesignFor('bar', 'barChart'), 'Horizontal Stacked')
  assert.equal(defaultDesignFor('bar', 'columnChart'), 'Stacked')
  assert.equal(defaultDesignFor('bar', 'clusteredBarChart'), 'Horizontal')
  assert.equal(defaultDesignFor('bar', 'clusteredColumnChart'), null)
  assert.equal(defaultDesignFor('bar', 'hundredPercentStackedColumnChart'), '100% Stacked')
  assert.equal(defaultDesignFor('bar', 'hundredPercentStackedBarChart'), '100% Horizontal Stacked')
  assert.equal(defaultDesignFor('pie', 'donutChart'), 'Donut')
  assert.equal(defaultDesignFor('area', 'hundredPercentStackedAreaChart'), '100% Stacked')
  assert.ok(designsFor('bar').includes('100% Stacked'))
  assert.ok(designsFor('bar').includes('100% Horizontal Stacked'))
  assert.equal(hoverLayout('bar', '100% Horizontal Stacked'), 'y')
  assert.equal(hoverLayout('bar', 'Horizontal Stacked'), 'y')

  // SVG fallback stacks segments instead of grouping them: the second
  // series segment sits on top of the first (smaller y), same x/width.
  const data = chartData('Category,Online,Retail\nJan,30,70\nFeb,50,50\n')
  const stacked = renderAnimated('bar', data, { width: 420, height: 300, title: 'Mix', design: 'Stacked' })
  const paths = [...stacked.matchAll(/<path class="bar datum"[^>]* d="M([\d.]+),([\d.]+)/g)]
  assert.equal(paths.length, 4)
  const jan = paths.filter((_, i) => i % 2 === 0)
  assert.ok(Number(jan[1][2]) < Number(jan[0][2]), 'second Jan segment above first')
  // Percent: labels are shares, totals reach 100.
  const pct = renderAnimated('bar', data, { width: 420, height: 300, title: 'Mix', design: '100% Stacked' })
  assert.ok(pct.includes('30%') && pct.includes('70%'), 'share labels')
  assert.ok(pct.includes('(30)'), 'tooltip keeps the real value')
  const hpct = renderAnimated('bar', data, { width: 520, height: 300, title: 'Mix', design: '100% Horizontal Stacked' })
  assert.ok(hpct.includes('30%'), 'horizontal share labels')
  // Island normalizes to shares and labels percent.
  const island = src('../src/bklit/bklit-group-a.tsx')
  assert.ok(island.includes('const percent = has("100%")'))
  assert.ok(island.includes('raw_${k}'), 'tooltip raw value kept')
})

test('slicer scale: layout grows with the rectangle, short slicer still fits', () => {
  const labels = Array.from({ length: 24 }, (_, i) => `Region ${i + 1}`)
  const small = slicerLayout('slicerpanel', labels, 360, 180, 10, 'Region')
  const big = slicerLayout('slicerpanel', labels, 1248, 668, 10, 'Region')
  assert.ok(big.scale > small.scale, 'scale grows')
  assert.ok(big.pillH > small.pillH * 1.5, `pill ${small.pillH} -> ${big.pillH}`)
  assert.ok(big.font > small.font * 1.5, `font ${small.font} -> ${big.font}`)
  assert.ok(big.cols > 3, 'no 3-column cap')
  assert.ok(big.shown.length > 12, 'no 12-value cap')
  assert.ok(big.shown.length <= labels.length)
  // Drawn pills stay inside the card.
  const rows = Math.ceil(big.shown.length / big.cols)
  assert.ok(10 + big.labelH + rows * big.pillH + (rows - 1) * big.gap <= 668)
  // Short Year slicer: two rows fit the rectangle, no spill.
  const short = slicerLayout('slicerpanel', ['2023', '2024', '2025', '2026'], 320, 49, 10, 'Year')
  assert.ok(10 + short.pillH <= 49, `short pill ${short.pillH} fits`)
  assert.equal(short.shown.length, 4)
  // Render + hover agree at the big size.
  const data = chartData(`Region,Sales\n${labels.map((l, i) => `${l},${i + 1}`).join('\n')}\n`)
  const svg = renderAnimated('slicerpanel', data, { width: 1248, height: 668, title: 'Region' })
  assert.ok(svg.includes(`font-size="${big.font}"`), 'scaled font drawn')
  const pts = hoverPoints('slicerpanel', data, { width: 1248, height: 668, title: 'Region' })
  assert.equal(pts.length, big.shown.length)
  assert.ok(pts.every((p) => p.at && p.at.x > 0 && p.at.x < 1 && p.at.y > 0 && p.at.y < 1))
  // Viewer + editor chrome scale helpers clamp at both ends.
  assert.equal(slicerControlScale(0.5), 0.72)
  assert.equal(slicerControlScale(1), 1)
  assert.equal(slicerControlScale(3), 1.8)
  assert.equal(slicerControlScale(0.5, true), 1)
  assert.equal(chromeScale(0.6), 0.72)
  assert.equal(chromeScale(2), 1.8)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.ok(dash.includes('--slicer-scale:${slicerScale}'))
  assert.ok(dash.includes('calc(11.5px * var(--slicer-scale, 1))'))
})

test('focus overlap: chrome only for the focused visual, band above it', () => {
  assert.equal(chromeVisible('bars', 'bars'), true)
  assert.equal(chromeVisible('slicer', 'bars'), false)
  assert.equal(chromeVisible('slicer', null), true)
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.ok(canvas.includes('chromeVisible(v.name, focusVisual)'), 'focus targets + placeholders gated')
  assert.ok(canvas.includes('!chromeVisible(selectedName, focusVisual)'), 'selection outline gated')
  assert.ok(canvas.includes('focusVisual === info.name ? info.rect.y - chromeUnits(26)'),
    'header in the chrome band, not over the title')
  assert.ok(canvas.includes('style:left={px(16)}'), 'back button aligned in the band')
  // Rust reserves the band: focused visual starts below it.
  const rust = src('../../crates/pbi-render/src/query/interaction.rs')
  assert.ok(rust.includes('pub const FOCUS_TOP_MARGIN: f64 = 36.0'))
  assert.ok(rust.includes('y: top_margin'))
})
