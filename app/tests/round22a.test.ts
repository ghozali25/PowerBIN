import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  animatedFor, chartData, defaultDesignFor, renderAnimated,
} from '../src/lib/animated.ts'

// Round 22 area A audit (editor/view rendering + Visuals/Designs):
// viewer matrix still diagonal, Visuals Pie/Matrix/Table missing,
// KPI/donut/Sankey loading skeleton + header, auto-convert custom
// types, tooltip name-only, donut/pie centre, globe Facing Viewer,
// matrix/year truncation, Sankey labels.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])

test('matrix heat uses one global scale, no diagonal darkest cells', () => {
  const csv = 'Category,Month,Count\n'
    + 'Category4,Jan,10\nCategory4,Feb,20\nCategory4,Nov,90\n'
    + 'Category7,Jan,80\nCategory7,Feb,15\nCategory7,Nov,5\n'
    + 'Category8,Jan,30\nCategory8,Feb,70\nCategory8,Nov,40\n'
  const svg = renderAnimated('matrix', chartData(csv),
    { width: 338, height: 170, title: null })
  const heat = [...svg.matchAll(/opacity="(0\.\d+)"\/><text/g)].map((m) => Number(m[1]))
  assert.equal(heat.length, 9)
  // Only the global max (90) is darkest; per-column maxima gave
  // three 0.55 cells stair-stepping Nov/Jan/Feb down the rows.
  assert.equal(heat.filter((o) => o === 0.55).length, 1)
  assert.ok(Math.abs(heat[3] - (0.1 + 0.45 * 80 / 90)) < 1e-9)
})

test('matrix pivot keeps identical month columns and whole row labels', () => {
  const same = renderAnimated('matrix',
    chartData('Category,Month,Count\nA,Jan,10\nA,Feb,10\nB,Jan,20\nB,Feb,20\n'),
    { width: 338, height: 170, title: null })
  assert.ok(texts(same).includes('Feb'), 'identical Feb column not deduped away')
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  let csv = 'Category,Month,Count\n'
  for (const c of ['Category4', 'Category7', 'Category8', 'Category2'])
    for (const m of months) csv += `${c},${m},${100 + months.indexOf(m) * 10}\n`
  const wide = renderAnimated('matrix', chartData(csv),
    { width: 338, height: 220, title: null })
  assert.ok(texts(wide).includes('Category4'),
    `row label whole at viewer width, got ${texts(wide).slice(0, 14)}`)
  assert.ok(texts(wide).includes('Dec'))
})

test('heatmap month columns chronological, not total-descending', () => {
  const svg = renderAnimated('heatmap',
    chartData('Category,Month,Count\nA,Nov,90\nA,Jan,10\nB,Nov,5\nB,Jan,80\n'),
    { width: 338, height: 220, title: null })
  const t = texts(svg)
  assert.ok(t.indexOf('Jan') < t.indexOf('Nov'), `Jan before Nov: ${t}`)
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('matrixPivot(data) ?? crossTab(data)'),
    'island heatmap payload uses the same axis order')
})

test('sankey labels shrink/drop value before ellipsising the name', () => {
  const svg = renderAnimated('sankey',
    chartData('Category,Destination,Sum\nCategory4,United Arab Emirates,100\n'
      + 'Category4,Iraq,50\nCategory7,United Arab Emirates,30\nCategory7,Azerbaijan,80\n'),
    { width: 338, height: 220, title: null })
  const t = texts(svg)
  assert.ok(t.some((x) => x.startsWith('United Arab Emirates')),
    `destination name whole: ${t}`)
  assert.ok(!t.some((x) => x.endsWith('· …')), 'no lone-ellipsis value')
})

test('auto-convert custom matrix/pie types keep their identity', () => {
  assert.equal(animatedFor('customMatrix'), 'matrix')
  assert.equal(animatedFor('myPivotVisual'), 'matrix')
  assert.equal(animatedFor('customPie'), 'pie')
  assert.equal(animatedFor('customDonut'), 'pie')
  assert.equal(defaultDesignFor('pie', 'customDonut'), 'Donut')
  assert.equal(animatedFor('tableEx'), 'table')
})

test('donut centre counts total + measure, solid pie stays solid', () => {
  const csv = 'Category,Sum of QTY\nCategory4,50\nCategory7,30\nCategory8,20\n'
  const donut = texts(renderAnimated('pie', chartData(csv),
    { width: 338, height: 220, title: null, design: 'Donut' }))
  assert.ok(donut.includes('100'), `donut centre total: ${donut}`)
  assert.ok(donut.includes('Sum of QTY'), 'donut centre label')
  const pie = texts(renderAnimated('pie', chartData(csv),
    { width: 338, height: 220, title: null, design: 'Pie' }))
  assert.ok(!pie.includes('100'), 'no centre total painted on a solid pie')
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('const hole = design === "Donut" ? 0.30 : 0;'))
})

test('loading skeleton matches chart shape and carries the title', () => {
  const visual = src('../src/components/AnimatedVisual.svelte')
  for (const kind of ['kpi', 'donut', 'sankey', 'table'])
    assert.ok(visual.includes(`data-skeleton="${kind}"`), `${kind} skeleton`)
  assert.ok(visual.includes('class="sk-title">{title}'),
    'header title visible during loading, no blank/garbled first paint')
  assert.ok(visual.includes("style.mode === 'animated'"),
    'editor first paint is the skeleton, not a fidelity flash')
})

test('Visuals page has Pie, Matrix and Table cards; Designs catalog too', () => {
  const visuals = src('../../crates/powerbin-web/docs/visuals.html')
  for (const card of ["'Pie Chart'", "'Matrix'", "'Table'"])
    assert.ok(visuals.includes(card), `Visuals card ${card} (searchable heading)`)
  assert.ok(visuals.includes('45 visuals'))
  const catalog = src('../../crates/powerbin-web/docs/js/bklit-catalog.js')
  assert.ok(catalog.includes("['matrix','Matrix']"))
  assert.ok(catalog.includes("['table','Table']"))
  assert.ok(catalog.includes('matrix:matrixChart,table:tableChart'))
  const designs = src('../../crates/powerbin-web/docs/designs.html')
  assert.ok(designs.includes('matrix:'), 'Designs matrix card note')
})

test('design select shows the effective default design', () => {
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(pane.includes('defaultDesignFor(currentChart, visual.visualType)'),
    'donut/stacked visuals no longer read Pie/Rounded in the select')
  assert.equal(defaultDesignFor('pie', 'donutChart'), 'Donut')
})

test('globe Facing Viewer panel uses the chrome layout', () => {
  const groupC = src('../src/bklit/bklit-group-c.tsx')
  assert.ok(groupC.includes('width: 172, maxWidth: "56%"'))
  assert.ok(groupC.includes('maxHeight: layout.panelMaxHeight'))
  assert.ok(!groupC.includes('void layout;'))
  assert.ok(groupC.includes('Facing viewer'))
})

test('chart tile tooltip is single and name-only', () => {
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(pane.includes('data-tip={c.label}'))
  assert.ok(!pane.includes('data-tip={`${c.label}'),
    'no extra words in the tile tooltip')
})
