import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  globeLabelOpacity,
  globeScreenLabels,
  quantileBuckets,
  type GlobeLabelCandidate,
} from '../src/lib/geo.ts'
import { chartData, renderAnimated } from '../src/lib/animated.ts'

// Round 12 area A: (1) FMCG globe labels painted concatenated
// across the top over the Globe/Map + zoom controls, Indonesia/Iraq
// (largest) missing, FACING control a bare empty chip; (2) quantile
// legend degenerate ("≤ 100 / 100 – 100 ×3 / 100+") with the single
// country in the lightest bucket; (3) Bklit globe washed out /
// near-invisible at default visual size.

const RAMP = ['#93c5fd', '#60a5fa', '#3b82f6', '#1d4ed8', '#172554']

test('quantile buckets: single/equal values are one dark bucket, never degenerate', () => {
  const single = quantileBuckets([100], RAMP)
  assert.equal(single.buckets.length, 1)
  assert.deepEqual(single.buckets[0], { color: '#172554', lo: 100, hi: 100 })
  assert.equal(single.colorOf(100), '#172554', 'darkest, not lightest/invisible')
  const equal = quantileBuckets([100, 100, 100], RAMP)
  assert.equal(equal.buckets.length, 1)
  const two = quantileBuckets([100, 60], RAMP)
  assert.equal(two.buckets.length, 2)
  assert.ok(two.buckets.every((b) => b.lo === null || b.hi === null || b.lo < b.hi),
    'no empty "100 – 100" bucket')
  assert.notEqual(two.colorOf(100), two.colorOf(60))
  const many = quantileBuckets([836, 640, 512, 430, 388, 210, 96, 88, 74, 61, 55, 40, 33, 21, 18, 9], RAMP)
  assert.equal(many.buckets.length, 5)
  assert.equal(new Set(many.thresholds).size, many.thresholds.length, 'thresholds unique')
  assert.ok(many.buckets.every((b) => b.lo === null || b.hi === null || b.lo < b.hi))
  assert.equal(many.colorOf(836), '#172554', 'largest darkest')
  const signed = quantileBuckets([-22, -21, -17, -7, 6, 13], RAMP)
  assert.ok(signed.buckets.length >= 2 && signed.buckets[0].lo === null)
  assert.equal(quantileBuckets([], RAMP).buckets.length, 0)
})

/** Orthographic projection like the island's, centre [lon, lat]. */
function project(
  entries: { key: string; text: string; value: number; coordinates: [number, number] }[],
  centre: [number, number], w: number, h: number, radius: number,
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

const FMCG = [
  { key: 'IRQ', text: 'Iraq', value: 836, coordinates: [43.7, 33.2] as [number, number] },
  { key: 'SAU', text: 'Saudi Arabia', value: 640, coordinates: [45.1, 23.9] as [number, number] },
  { key: 'IRN', text: 'Iran', value: 512, coordinates: [53.7, 32.4] as [number, number] },
  { key: 'TUR', text: 'Turkey', value: 430, coordinates: [35.2, 39.0] as [number, number] },
  { key: 'PAK', text: 'Pakistan', value: 388, coordinates: [69.3, 30.4] as [number, number] },
  { key: 'AFG', text: 'Afghanistan', value: 210, coordinates: [67.7, 33.9] as [number, number] },
  { key: 'AZE', text: 'Azerbaijan', value: 96, coordinates: [47.6, 40.1] as [number, number] },
  { key: 'KWT', text: 'Kuwait', value: 88, coordinates: [47.5, 29.3] as [number, number] },
  { key: 'OMN', text: 'Oman', value: 74, coordinates: [57.0, 21.5] as [number, number] },
  { key: 'QAT', text: 'Qatar', value: 61, coordinates: [51.2, 25.3] as [number, number] },
  { key: 'ARE', text: 'United Arab Emirates', value: 55, coordinates: [53.8, 24.2] as [number, number] },
  { key: 'YEM', text: 'Yemen', value: 40, coordinates: [47.6, 15.6] as [number, number] },
]
const ASEAN = [
  { key: 'IDN', text: 'Indonesia', value: 900, coordinates: [113.9, -0.8] as [number, number] },
  { key: 'MYS', text: 'Malaysia', value: 520, coordinates: [113.0, 2.5] as [number, number] },
  { key: 'SGP', text: 'Singapore', value: 430, coordinates: [103.8, 1.35] as [number, number] },
  { key: 'THA', text: 'Thailand', value: 380, coordinates: [101.0, 15.9] as [number, number] },
  { key: 'VNM', text: 'Vietnam', value: 300, coordinates: [107.8, 16.2] as [number, number] },
  { key: 'PHL', text: 'Philippines', value: 260, coordinates: [121.8, 12.9] as [number, number] },
  { key: 'MMR', text: 'Myanmar', value: 120, coordinates: [96.2, 21.9] as [number, number] },
  { key: 'KHM', text: 'Cambodia', value: 80, coordinates: [104.9, 12.7] as [number, number] },
  { key: 'LAO', text: 'Laos', value: 45, coordinates: [104.0, 19.9] as [number, number] },
  { key: 'BRN', text: 'Brunei', value: 30, coordinates: [114.9, 4.9] as [number, number] },
]

function assertClean(placed: ReturnType<typeof globeScreenLabels>, reserved: { x: number; y: number; w: number; h: number }[]) {
  const boxes = [...placed.entries()]
  for (let i = 0; i < boxes.length; i++) {
    for (const r of reserved) {
      const a = boxes[i][1].box
      assert.ok(!(a.x < r.x + r.w && a.x + a.w > r.x && a.y < r.y + r.h && a.y + a.h > r.y),
        `${boxes[i][0]} label covers chrome`)
    }
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i][1].box, b = boxes[j][1].box
      assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y),
        `${boxes[i][0]} label overlaps ${boxes[j][0]}`)
    }
  }
}

test('globe labels: largest country labelled in dense cluster, chrome kept clear', () => {
  for (const [w, h, r] of [[305, 187, 82], [430, 253, 112], [640, 353, 158]] as const) {
    const reserved = [
      { x: 0, y: 0, w: 122, h: 42 },
      { x: w - 98, y: 0, w: 98, h: 42 },
      { x: w - 168, y: h - 42, w: 168, h: 42 },
    ]
    const fmcg = globeScreenLabels(project(FMCG, [52, 32], w, h, r), w, h, { reserved })
    assert.ok(fmcg.has('IRQ'), `Iraq (largest) labelled at ${w}x${h}, got ${[...fmcg.keys()]}`)
    assertClean(fmcg, reserved)
    const asean = globeScreenLabels(project(ASEAN, [112, 8], w, h, r), w, h, { reserved })
    assert.ok(asean.has('IDN'), `Indonesia (largest) labelled at ${w}x${h}, got ${[...asean.keys()]}`)
    assertClean(asean, reserved)
  }
})

test('SVG globe legend: single country one dark slot, no degenerate ranges', () => {
  const svg = renderAnimated('globebklit',
    chartData('Country,Sales\nIndonesia,100\n'), { width: 430, height: 320, title: 'Sales' })
  assert.ok(!svg.includes('100 – 100'), 'no empty range in legend')
  assert.ok(!svg.includes('≤ 100') && !svg.includes('100+'), 'no fake quantile bounds')
  assert.ok(svg.includes('#172554'), 'single bucket darkest')
})

test('wiring: GlobeLabels is an SVG layer, facing panel shows data, legend uses buckets', () => {
  const chart = readFileSync(
    new URL('../src/bklit/bklit-src/charts/globe/globe-chart.tsx', import.meta.url), 'utf8')
  const names = chart.slice(chart.indexOf('SVG_LAYER_NAMES'), chart.indexOf(']);', chart.indexOf('SVG_LAYER_NAMES')))
  assert.ok(names.includes('"GlobeLabels"'),
    'GlobeLabels in SVG layers (was HTML overlay: labels concatenated over controls)')
  const layers = readFileSync(
    new URL('../src/bklit/bklit-src/charts/globe/globe-layers.tsx', import.meta.url), 'utf8')
  assert.ok(layers.includes('reserved'), 'labels keep clear of toggle/zoom/facing chrome')
  const groupC = readFileSync(new URL('../src/bklit/bklit-group-c.tsx', import.meta.url), 'utf8')
  assert.ok(groupC.includes('quantileBuckets(Object.values(vals), ramp)'), 'island legend degenerate-proof')
  assert.ok(groupC.includes('panel.rows.map'), 'facing panel shows its rows')
  assert.ok(groupC.includes('pointerEvents: "none"'), 'facing panel passive (PowerBA contract)')
  assert.ok(groupC.includes('globeChromeLayout'), 'facing panel layout sized to the card')
  assert.ok(!groupC.includes('thresholds={thresholds}'), 'old degenerate legend props gone')
})
