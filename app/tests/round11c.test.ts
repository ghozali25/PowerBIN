import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  globeLabelCap,
  globeLabelOpacity,
  globeScreenLabels,
  type GlobeLabelCandidate,
} from '../src/lib/geo.ts'
import {
  clearVisualProblems,
  mergeProblems,
  reportVisualProblems,
  toProblems,
  visualFallbackProblems,
  visualProblemsSnapshot,
} from '../src/lib/problems.ts'

// Round 11 area C: (1) globe labels overlapped/vanished on FMCG
// country data — country markers had no label at all and place
// labels were a static top-5 picked on the sphere, so auto-rotation
// stacked them near the limb; (2) Problems never flagged a visual
// drawn as a fallback (non-geo list, SVG map, hatch majority, empty).

/** Orthographic projection like the island's, centre [lon, lat]. */
function project(
  entries: { key: string; text: string; value: number; coordinates: [number, number] }[],
  centre: [number, number],
  w: number,
  h: number,
  radius: number,
): GlobeLabelCandidate[] {
  const rad = Math.PI / 180
  const [lon0, lat0] = centre
  return entries.map((e) => {
    const [lon, lat] = e.coordinates
    const cosC = Math.sin(lat0 * rad) * Math.sin(lat * rad)
      + Math.cos(lat0 * rad) * Math.cos(lat * rad) * Math.cos((lon - lon0) * rad)
    const dist = Math.acos(Math.max(-1, Math.min(1, cosC))) / rad
    return {
      key: e.key, text: e.text, value: e.value,
      x: w / 2 + radius * Math.cos(lat * rad) * Math.sin((lon - lon0) * rad),
      y: h / 2 - radius * (Math.cos(lat0 * rad) * Math.sin(lat * rad)
        - Math.sin(lat0 * rad) * Math.cos(lat * rad) * Math.cos((lon - lon0) * rad)),
      visible: globeLabelOpacity(dist, 90) > 0,
    }
  })
}

// FMCG-shaped: plain country names (source codes IRQ/AZE/AFG…),
// clustered Middle East / Central Asia centroids, Iraq largest.
const FMCG = [
  { key: 'IRQ', text: 'Iraq', value: 836, coordinates: [43.7, 33.2] as [number, number] },
  { key: 'SAU', text: 'Saudi Arabia', value: 640, coordinates: [45.1, 23.9] as [number, number] },
  { key: 'IRN', text: 'Iran', value: 512, coordinates: [53.7, 32.4] as [number, number] },
  { key: 'TUR', text: 'Turkey', value: 430, coordinates: [35.2, 39.0] as [number, number] },
  { key: 'PAK', text: 'Pakistan', value: 388, coordinates: [69.3, 30.4] as [number, number] },
  { key: 'AFG', text: 'Afghanistan', value: 210, coordinates: [67.7, 33.9] as [number, number] },
  { key: 'AZE', text: 'Azerbaijan', value: 96, coordinates: [47.6, 40.1] as [number, number] },
  { key: 'KWT', text: 'Kuwait', value: 88, coordinates: [47.5, 29.3] as [number, number] },
  { key: 'USA', text: 'United States', value: 999, coordinates: [-98.6, 39.8] as [number, number] },
]

function assertNoOverlap(placed: ReturnType<typeof globeScreenLabels>) {
  const boxes = [...placed.entries()]
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1].box, b = boxes[j][1].box
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
      assert.ok(!overlap, `${boxes[i][0]} label overlaps ${boxes[j][0]}`)
    }
}

test('globe labels: FMCG countries labelled, no overlap, back hemisphere hidden', () => {
  const placed = globeScreenLabels(project(FMCG, [52, 32], 640, 420, 185), 640, 420)
  assert.ok(placed.has('IRQ'), 'largest facing country labelled (was: no country labels)')
  assert.ok(!placed.has('USA'), 'back-hemisphere label hidden despite largest value')
  assert.ok(placed.size >= 3, `several labels fit, got ${placed.size}`)
  assert.ok(placed.size <= globeLabelCap(640, 420), 'tile cap kept')
  assertNoOverlap(placed)
  for (const [, p] of placed)
    assert.ok(p.box.x >= 2 && p.box.x + p.box.w <= 638 && p.box.y >= 2 && p.box.y + p.box.h <= 418,
      'label inside tile')
})

test('globe labels: rotation re-selects — labels follow the facing hemisphere', () => {
  // Auto-rotate east: centre moves from the Middle East toward Pakistan.
  let previous: ReadonlySet<string> | undefined
  for (const lon of [40, 52, 64, 76]) {
    const placed = globeScreenLabels(
      project(FMCG, [lon, 32], 640, 420, 185), 640, 420, { previous })
    assertNoOverlap(placed)
    assert.ok(placed.size >= 2, `labels present at centre ${lon}E, got ${placed.size}`)
    previous = new Set(placed.keys())
  }
  // Rotated to the Americas, the US label appears and Iraq is gone.
  const americas = globeScreenLabels(project(FMCG, [-98, 38], 640, 420, 185), 640, 420)
  assert.ok(americas.has('USA'), 'rotated-in country gains a label')
  assert.ok(!americas.has('IRQ'), 'rotated-out country loses its label')
})

test('globe labels: limb fade, flat view, small-tile cap, hysteresis', () => {
  assert.equal(globeLabelOpacity(0, 90), 1)
  assert.equal(globeLabelOpacity(72, 90), 1)
  assert.ok(globeLabelOpacity(77, 90) > 0 && globeLabelOpacity(77, 90) < 1, 'limb fades')
  assert.equal(globeLabelOpacity(82, 90), 0, 'past label horizon hidden')
  assert.equal(globeLabelOpacity(170, null), 1, 'flat view never hides')
  assert.equal(globeLabelCap(320, 220), 3, 'small card cap')
  assert.equal(globeLabelCap(900, 600), 7, 'catalog cap')
  const small = globeScreenLabels(project(FMCG, [52, 32], 320, 220, 95), 320, 220)
  assert.ok(small.size <= 3 && small.has('IRQ'), 'small tile: few labels, largest kept')
  assertNoOverlap(small)
  // Hysteresis: a shown label beats a slightly larger rival for the
  // same screen spot, so rotation does not flicker between them.
  const rivals: GlobeLabelCandidate[] = [
    { key: 'a', text: 'Alpha', value: 100, x: 200, y: 200, visible: true },
    { key: 'b', text: 'Beta', value: 110, x: 204, y: 202, visible: true },
  ]
  assert.ok(globeScreenLabels(rivals, 640, 420, { max: 1 }).has('b'), 'larger wins cold')
  const kept = globeScreenLabels(rivals, 640, 420, { max: 1, previous: new Set(['a']) })
  assert.ok(kept.has('a') && !kept.has('b'), 'shown label kept against near rival')
})

test('problems: every fallback kind is flagged once, actionable, deduped', () => {
  const problems = visualFallbackProblems([
    { kind: 'non-geo', visual: 'Sales by Channel', chart: 'globe', total: 6, matched: 1 },
    { kind: 'svg-fallback', visual: 'Map', chart: 'choropleth', detail: 'map data unavailable' },
    { kind: 'no-data-majority', visual: 'Globe Chart Bklit', chart: 'globebklit', matched: 8, worldTotal: 177, noData: 169 },
    { kind: 'empty', visual: 'KPI', chart: 'card', detail: 'No values for the current filters.' },
    { kind: 'truncated-labels', visual: 'Revenue', chart: 'bar', total: 12, truncated: 9 },
  ])
  // Deterministic order (round 13): warnings (VIS001, VIS004) before
  // notes, then rule — never the order visuals reported in.
  assert.deepEqual(problems.map((p) => p.rule), ['VIS001', 'VIS004', 'VIS002', 'VIS003', 'VIS005'])
  assert.equal(problems[0].severity, 'warning')
  assert.match(problems[0].message, /1 of 6 matched/)
  assert.match(problems[0].suggestion ?? '', /country or city/)
  assert.match(problems.find((p) => p.rule === 'VIS003')?.message ?? '', /only 8 of 177 countries/)
  assert.ok(problems.every((p) => p.suggestion), 'every entry says what to do')
  // Sparse-but-normal coverage stays silent (no spam beside the 17 lint notes).
  assert.equal(visualFallbackProblems([
    { kind: 'no-data-majority', visual: 'Map', chart: 'choropleth', matched: 60, worldTotal: 177, noData: 117 },
  ]).length, 0)
  // Merge with lint: dedupe exact repeats, warnings before notes.
  const lint = toProblems([
    { rule: 'LINT003', severity: 'info', message: 'ExportSales vs Sales', suggestion: null, object: null, origin: null },
  ] as never)
  const merged = mergeProblems(lint, [...problems, problems[0]])
  assert.equal(merged.length, 6, 'duplicate fallback collapsed')
  assert.equal(merged[0].severity, 'warning')
  assert.ok(merged.some((p) => p.rule === 'LINT003'), 'lint findings kept')
})

test('problems registry: report, replace, clear per visual', () => {
  clearVisualProblems('visual:test')
  reportVisualProblems('visual:test', visualFallbackProblems([
    { kind: 'non-geo', visual: 'V', chart: 'globe', total: 4, matched: 0 },
  ]))
  assert.equal(visualProblemsSnapshot().filter((p) => p.rule === 'VIS001').length, 1)
  reportVisualProblems('visual:test', [])
  assert.equal(visualProblemsSnapshot().filter((p) => p.rule === 'VIS001').length, 0,
    'fixed visual clears its entry')
})

test('wiring: island labels + fallback reports, App merge', () => {
  const groupC = readFileSync(new URL('../src/bklit/bklit-group-c.tsx', import.meta.url), 'utf8')
  assert.ok(groupC.includes('<GlobeLabels entries={labelEntries} />'), 'real globe labels')
  assert.ok(!groupC.includes('globeLabelIndices('), 'static label selection gone')
  assert.ok(groupC.includes('matched.agg.get(m.code)?.name'), 'plain country names labelled')
  assert.ok(groupC.includes('useFallbackReport(d, "choropleth"'), 'choropleth fallback reported')
  assert.ok(groupC.includes('d.realData'), 'catalog demos do not pollute Problems')
  const layers = readFileSync(
    new URL('../src/bklit/bklit-src/charts/globe/globe-layers.tsx', import.meta.url), 'utf8')
  assert.ok(layers.includes('globeScreenLabels(candidates'), 'per-frame screen declutter')
  assert.ok(layers.includes('data-globe-label'), 'labels identifiable')
  const visual = readFileSync(new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(visual.includes('reportVisualProblems(problemsKey'), 'SVG/empty/truncated reported')
  assert.ok(visual.includes('clearVisualProblems(problemsKey)'), 'cleared on unmount')
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('mergeProblems(problems ?? [], visualProblems)'), 'merged into Problems')
  assert.equal(app.split('problems={allProblems}').length - 1, 2, 'panel + status bar')
})
