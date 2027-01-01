import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolveStyle } from '../src/lib/animated.ts'
import { canvasLayers } from '../src/lib/canvasEdit.ts'
import { mapLabelPlacements } from '../src/lib/geo.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 29 slice A: stale accessibility/background labels after
// Back to Fidelity (retained Background utility + theme, animated
// layer naming the previous title/type, hidden visual still
// painted) and map labels overlapping (choropleth rank-only
// offsets, selected label with no offset, focusable markers inside
// aria-hidden, fidelity map labels over bubbles/attribution).

test('fidelity style carries no retained animated picks', () => {
  const stale = {
    mode: 'fidelity' as const, chart: 'globe', effect: 'fx-glow',
    gaugeVariant: null, design: 'Glow', theme: 'Dark',
    utilities: ['background', 'brush'],
  }
  const own = resolveStyle(stale, undefined)
  assert.equal(own.mode, 'fidelity')
  assert.deepEqual(own.utilities, [], 'Background utility does not survive Fidelity')
  assert.equal(own.theme, null, 'theme background does not survive Fidelity')
  assert.equal(own.chart, null)
  assert.equal(own.effect, null)
  // Page-level fidelity default likewise, and animated picks still pass.
  assert.deepEqual(resolveStyle(undefined, stale).utilities, [])
  const animated = resolveStyle({ ...stale, mode: 'animated' as const }, undefined)
  assert.deepEqual(animated.utilities, ['background', 'brush'])
  assert.equal(animated.theme, 'Dark')
})

test('utility chips and animated layer gate on animated mode', () => {
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.match(pane, /visualStyle\?\.mode === 'animated' \? cleanUtilities\(visualStyle\?\.utilities\) : \[\]/)
  assert.match(pane, /visualStyle\?\.mode === 'animated' && visualStyle\?\.effect/)
  const animated = src('../src/components/AnimatedVisual.svelte')
  // Template gates on animatedActive, not effect-cleared state: the
  // old background/points/brush must not paint one frame in Fidelity.
  assert.match(animated, /const animatedActive = \$derived\(/)
  assert.match(animated, /\{#if animatedActive && \(svg \|\| reactMode/)
  assert.match(animated, /const utilities = \$derived\(animatedActive \? cleanUtilities\(style\.utilities\) : \[\]\)/)
})

test('canvas layers name the current visual and drop hidden ones', () => {
  const rect = { x: 0, y: 0, width: 100, height: 80 }
  const rendered = [
    { name: 'bg', rect, hidden: false, visualType: 'shape', title: 'Background' },
    { name: 'bars', rect, hidden: false, visualType: 'barChart', title: 'Old title' },
    { name: 'gone', rect, hidden: false, visualType: 'card', title: 'Gone' },
  ]
  const page = [
    { name: 'bg', position: rect, hidden: true, isGroup: false, visualType: 'shape', title: 'Background' },
    { name: 'bars', position: rect, hidden: false, isGroup: false, visualType: 'pieChart', title: 'New title' },
  ]
  const layers = canvasLayers(rendered, page, false)
  assert.deepEqual(layers.map((v) => v.name), ['bars'], 'hidden/deleted layers leave at once')
  assert.equal(layers[0].title, 'New title', 'rename names the layer before the repaint')
  assert.equal(layers[0].visualType, 'pieChart', 'type change names the layer before the repaint')
  // Focus mode keeps the rendered rect set but still renames.
  const focused = canvasLayers(rendered, page, true)
  assert.equal(focused.find((v) => v.name === 'bars')?.title, 'New title')
  // Null dto title keeps the rendered automatic title.
  const auto = canvasLayers(
    [{ name: 'bars', rect, hidden: false, visualType: 'barChart', title: 'Sales by Region' }],
    [{ name: 'bars', position: rect, hidden: false, isGroup: false, visualType: 'barChart', title: null }],
    false,
  )
  assert.equal(auto[0].title, 'Sales by Region')
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.match(canvas, /title: dto\.title \?\? info\?\.title \?\? null/)
  assert.doesNotMatch(canvas, /title: info\?\.title \?\? dto\.title/)
})

function assertNoOverlap(placed: ReturnType<typeof mapLabelPlacements>) {
  const boxes = [...placed.values()].map((p) => p.box)
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
      assert.equal(overlap, false, `labels ${i}/${j} overlap: ${JSON.stringify([a, b])}`)
    }
  }
}

test('choropleth labels declutter clustered countries instead of stacking', () => {
  // Germany/France/Netherlands centroids on a small card: the old
  // right-anchored rank offsets (0/-13/+13) printed all three over
  // each other. Screen-space placement must separate or drop.
  const placed = mapLabelPlacements([
    { key: 'DEU', text: 'Germany · 1.2M', value: 120, x: 210, y: 110 },
    { key: 'FRA', text: 'France · 900K', value: 90, x: 195, y: 125 },
    { key: 'NLD', text: 'Netherlands · 800K', value: 80, x: 205, y: 100 },
    { key: 'ESP', text: 'Spain · 700K', value: 70, x: 185, y: 145 },
  ], 430, 250)
  assert.ok(placed.has('DEU'), 'largest label places')
  assert.ok(placed.size >= 3, `most labels place, got ${placed.size}`)
  assertNoOverlap(placed)
  // Selected country beside the top-3 (Malaysia/Singapore/Indonesia
  // cluster): same declutter, no un-offset label over the others.
  const asean = mapLabelPlacements([
    { key: 'IDN', text: 'Indonesia · 2M', value: 200, x: 300, y: 150 },
    { key: 'MYS', text: 'Malaysia · 1M', value: 100, x: 285, y: 135 },
    { key: 'sel-SGP', text: 'Singapore', value: 50, x: 292, y: 142 },
  ], 430, 250)
  assert.ok(asean.has('IDN'))
  assertNoOverlap(asean)
})

test('choropleth labels respect zoom-out spacing and card bounds', () => {
  const candidates = [
    { key: 'a', text: 'United States · 5M', value: 5, x: 120, y: 100 },
    { key: 'b', text: 'Canada · 3M', value: 3, x: 150, y: 92 },
  ]
  // Zoomed out, marker text stays screen-size while geography
  // shrinks: placements are computed at the zoomed spacing.
  const out = mapLabelPlacements(candidates, 430, 250, { zoomScale: 0.5 })
  assertNoOverlap(out)
  for (const p of out.values()) {
    assert.ok(p.box.x >= 0 && p.box.y >= 0, 'inside card')
    assert.ok(p.box.x + p.box.w <= 430 && p.box.y + p.box.h <= 250, 'inside card')
  }
  // Right-edge label flips inside instead of running off the card.
  const edge = mapLabelPlacements(
    [{ key: 'AUS', text: 'Australia · 4M', value: 4, x: 415, y: 200 }], 430, 250)
  assert.equal(edge.get('AUS')?.anchor, 'end')
  assertNoOverlap(edge)
})

test('choropleth wiring: decluttered labels, named map group', () => {
  const groupC = src('../src/bklit/bklit-group-c.tsx')
  assert.match(groupC, /<ChoroplethLabels entries=\{\[/, 'real choropleth labels decluttered')
  assert.match(groupC, /<ChoroplethLabels entries=\{markers\.map/, 'catalog choropleth labels decluttered')
  assert.doesNotMatch(groupC, /labelDy=\{\[0, -13, 13\]\[i\]/, 'rank-only offsets gone')
  assert.match(groupC, /ariaLabel=\{`\$\{seriesName\(d, 0\)\} by country`\}/)
  const chart = src('../src/bklit/bklit-src/charts/choropleth/choropleth-chart.tsx')
  assert.match(chart, /"ChoroplethLabels"/, 'labels layer is an SVG layer, not HTML overlay')
  assert.match(chart, /ChoroplethLabelsLayer/)
  // Focusable markers must not sit inside aria-hidden.
  assert.match(chart, /aria-label=\{ariaLabel\}[\s\S]*?role="group"/)
  const marker = src('../src/bklit/bklit-src/charts/choropleth/choropleth-marker.tsx')
  assert.match(marker, /mapLabelPlacements\(candidates, width, height, \{ zoomScale \}\)/)
  assert.match(marker, /data-choropleth-label=\{e\.key\}/)
})

test('fidelity map labels try alternate anchors and reserve attribution', () => {
  const map = src('../../crates/pbi-render/src/visuals/charts/map.rs')
  assert.match(map, /TextAnchor::Start/)
  assert.match(map, /TextAnchor::End/)
  assert.match(map, /Attribution drawn below, bottom-right/)
  assert.match(map, /drawn >= MAX_LABELS/, 'quota counts drawn labels, not considered ones')
})
