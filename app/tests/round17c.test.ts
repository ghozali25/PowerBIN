import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  animatedOwnsTooltip,
  chartData,
  keepsFidelityVisual,
  renderAnimated,
  stripNativeTooltips,
} from '../src/lib/animated.ts'

// Round 17 area C: tooltips.
// 1. View mode showed TWO chart tooltips: AnimatedVisual's spring
//    point-tip (or the bklit island tooltip) plus the browser's
//    native tooltip from the <title> renderAnimated puts on every
//    datum/label (and the scatter/heatmap/gantt/gauge islands put
//    on theirs). Editor added a third candidate: the canvas backend
//    data-point tooltip over the animated layer. Now exactly one
//    tooltip owns hover per surface.
// 2. Visualizations pane tile tooltips (chart name only) never
//    showed on inert tiles: a disabled button swallows hover, so
//    its native title= never appeared. Tiles carry data-tip={label}
//    + aria-disabled and the pane renders one name-only tooltip.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const data = chartData('Month,Sales\nJan,100\nFeb,160\nMar,90\n')

test('stripNativeTooltips removes every native title, keeps the chart', () => {
  const svg = renderAnimated('bar', data, { width: 420, height: 300, title: 'Sales' })
  assert.ok(svg.includes('<title>'), 'renderer still emits native titles for hover-less surfaces')
  const stripped = stripNativeTooltips(svg)
  assert.ok(!stripped.includes('<title>'), 'no native tooltip left to double the point-tip')
  assert.ok(stripped.startsWith('<svg') && stripped.includes('Jan'), 'chart markup intact')
  assert.equal(stripNativeTooltips('<svg><text>Jan</text></svg>'), '<svg><text>Jan</text></svg>')
})

test('AnimatedVisual strips native titles where its tooltip owns hover', () => {
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.match(visual, /\{@html points\.length \? stripNativeTooltips\(svg\) : svg\}/)
  assert.match(visual, /\{@html stripNativeTooltips\(utilityOverlaySvg\(/)
  // The one remaining tooltip: point-tip, suppressed when the island
  // draws its own (islandOwnsTip) — never both.
  assert.match(visual, /hoverPoint !== null && points\[hoverPoint\] && tipPos && !islandOwnsTip/)
})

test('islands with their own tooltip carry no native datum title', () => {
  for (const file of ['bklit-group-a.tsx', 'bklit-group-c.tsx']) {
    const island = src(`../src/bklit/${file}`)
    assert.ok(!island.includes('<title>'), `${file}: scatter/heatmap/gantt FloatTip is the only tooltip`)
  }
  const gauge = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(!/title=\{g\.info\}/.test(gauge) && !/title=\{`\$?\{?g\.label/.test(gauge),
    'gauge container native title doubled the Svelte point-tip')
})

test('editor canvas backend tooltip yields to the animated layer', () => {
  assert.equal(animatedOwnsTooltip('columnChart', 2, 'animated'), true)
  assert.equal(animatedOwnsTooltip('columnChart', 2, 'fidelity'), false, 'fidelity keeps canvas tooltip')
  assert.equal(animatedOwnsTooltip('columnChart', 0, 'animated'), false, 'fieldless visual not covered')
  assert.equal(animatedOwnsTooltip('slicer', 1, 'animated'), false, 'slicers keep fidelity + canvas tooltip')
  assert.equal(keepsFidelityVisual('shapeMap'), false, 'substring trap: shapeMap is a chart')
  assert.equal(keepsFidelityVisual('listSlicer'), true)
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.match(canvas, /animatedOwnsTooltip\(dto\.visualType, dto\.fields\.length, getStyle\(report\.name, page\.name, hit\.visual, defaultFidelity\)\.mode\)\) return/)
})

test('Visualizations tiles: name-only data-tip, hover reaches inert tiles', () => {
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  // Every chart tile: data-tip is exactly the chart name, no title=
  // left to double the pane tooltip.
  for (const re of [/data-tip=\{g\.label\}/, /data-tip=\{c\.label\}/, /data-tip=\{u\.label\} aria-label=\{u\.label\}/]) {
    assert.match(pane, re)
  }
  assert.equal((pane.match(/data-tip=\{e\.label\}/g) ?? []).length, 2, 'effect tiles + chips')
  assert.ok(!/title=\{[gceu]\.label\}/.test(pane), 'no native title on chart tiles')
  assert.ok(!/new in PowerBIN/i.test(pane), 'name only, no marketing suffix')
  // Inert tiles use aria-disabled (hover/focus still fire), never
  // disabled (which swallows hover and hid the tooltip).
  assert.match(pane, /aria-disabled=\{!canEdit \|\| !visual \|\| !page \|\| !reportName\}\s*\n\s*data-tip=\{c\.label\}/)
  assert.match(pane, /aria-disabled=\{!canEdit \|\| !page \|\| !reportName\}\s*\n\s*data-tip=\{u\.label\}/)
  assert.ok(!/(?<!aria-)disabled=\{[^}]*\}\s*\n\s*(?:title|data-tip)=\{[ce]\.label\}/.test(pane), 'animated/effect tiles not disabled')
  // Clicks on inert tiles stay guarded.
  assert.match(pane, /function applyAnimated[\s\S]*?if \(!canEdit \|\| !visual \|\| !page \|\| !reportName\) return/)
  assert.match(pane, /if \(!canEdit \|\| !docId \|\| !page \|\| busy\) return/)
  // One pane tooltip, portalled + fixed like the chart point-tip,
  // fed only by data-tip (the chart name), hidden on scroll/click.
  assert.equal((pane.match(/class="tile-tip"/g) ?? []).length, 1)
  assert.match(pane, /onpointerover=\{tileTipOver\} onpointerout=\{tileTipOut\} onfocusin=\{tileTipOver\} onfocusout=\{tileTipOut\}/)
  assert.match(pane, /closest\?\.\('\[data-tip\]'\)/)
  assert.match(pane, /class="tile-tip" aria-hidden="true" use:portal/)
  const tip = /\.tile-tip \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(tip, /position: fixed/)
  assert.match(tip, /pointer-events: none/)
})
