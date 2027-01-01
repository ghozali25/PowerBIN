import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { facingEntries, globeChromeLayout, globeFit } from '../src/lib/geo.ts'
import { chartData, renderAnimated } from '../src/lib/animated.ts'

// Round 13 area D (globe): (1) Bklit globe overflowed its card at
// default visual size, the FACING VIEWER panel covered ~40% of
// the globe and the legend clipped at the card edge; (2) the
// facing list missed countries plainly facing the viewer
// (Australia, Canada) — the cos(distance) > 0.3 cut only kept
// the inner 72.5deg of the visible 90deg hemisphere.

const COUNTRIES = [
  { key: 'AUS', label: 'Australia', value: 300, coordinates: [134, -25] as [number, number] },
  { key: 'CAN', label: 'Canada', value: 500, coordinates: [-106, 57] as [number, number] },
  { key: 'USA', label: 'United States of America', value: 900, coordinates: [-98, 39] as [number, number] },
  { key: 'CHN', label: 'China', value: 800, coordinates: [105, 35] as [number, number] },
  { key: 'BRA', label: 'Brazil', value: 200, coordinates: [-52, -10] as [number, number] },
]

test('facing entries: whole visible hemisphere, limb countries included', () => {
  // Centre over Siberia: Australia is 76deg away and the USA
  // 85deg — both on screen near the limb, both dropped by the
  // old z > 0.3 (72.5deg) cut. Brazil (140deg) is behind.
  const rows = facingEntries(COUNTRIES, [120, 50], 90)
  const keys = rows.map((r) => r.key)
  assert.ok(keys.includes('AUS'), `Australia facing at 76deg, got ${keys}`)
  assert.ok(keys.includes('CAN'), `Canada facing, got ${keys}`)
  assert.ok(keys.includes('USA'), `USA facing at 85deg, got ${keys}`)
  assert.ok(!keys.includes('BRA'), 'back hemisphere excluded')
  assert.ok(rows.length <= 4, 'PowerBA contract: at most four rows')
  assert.equal(keys[0], 'CHN', 'closest to the view centre first')
  // Americas centre: Canada/USA/Brazil face, Australia/China do not.
  const americas = facingEntries(COUNTRIES, [-60, 20], 90).map((r) => r.key)
  assert.deepEqual(new Set(americas), new Set(['CAN', 'USA', 'BRA']))
  // Flat view lists the four largest, largest first.
  assert.deepEqual(facingEntries(COUNTRIES, [0, 0], null).map((r) => r.key),
    ['USA', 'CHN', 'CAN', 'AUS'])
  // Nothing facing: nearest still list (panel never empty).
  const behind = facingEntries(
    COUNTRIES.filter((c) => c.key === 'AUS' || c.key === 'CHN'), [-60, -20], 90)
  assert.equal(behind.length, 2)
})

test('chrome layout: passive panel always open, content-sized and capped', () => {
  // Default visual 360x240 card -> ~360x186 globe area.
  const def = globeChromeLayout(360, 186, { contentWidth: 210, rowCount: 12 })
  assert.equal(def.mode, 'panel', 'panel stays open on the default-size card')
  assert.equal(def.reserveRight, def.panelWidth + 44, 'panel + pin stem/head + gap (round30b)')
  assert.ok(def.legendMaxWidth <= 360 - 20, 'legend inside the card edge')
  // Catalog / enlarged card: panel opens, sized to content, and
  // can never again take 52% of the width or ~40% of the area.
  const roomy = globeChromeLayout(640, 374, { contentWidth: 196, rowCount: 16 })
  assert.equal(roomy.mode, 'panel')
  assert.equal(roomy.panelWidth, 172, 'PowerBA panel width')
  assert.ok(roomy.panelWidth * roomy.panelMaxHeight <= 640 * 374 * 0.25,
    'panel area under a quarter of the card')
  assert.ok(roomy.panelMaxHeight <= 374 - 88, 'clear of the zoom controls')
  assert.ok(roomy.legendMaxWidth + roomy.reserveRight <= 640 - 20,
    'legend clear of the panel and inside the edge')
  // Short rows -> narrower panel (size to content, not fixed 224).
  const short = globeChromeLayout(800, 500, { contentWidth: 150, rowCount: 3 })
  assert.equal(short.panelWidth, 172, 'PowerBA panel width')
  assert.ok(short.panelMaxHeight <= 40 + 3 * 21 + 10, 'height fits 3 rows')
  // No chip at any size: the panel is passive and always open.
  assert.equal(globeChromeLayout(559, 500).mode, 'panel')
  assert.equal(globeChromeLayout(800, 339).mode, 'panel')
})

test('globe fit: disc inside the card at every aspect, clear of the panel', () => {
  const cases: [number, number][] = [
    [360, 186], // default visual globe area
    [305, 187], // small dashboard card
    [300, 300], // square: old offset put the left limb at -33px
    [320, 480], // tall catalog tile: old offset clipped the left
    [430, 260], [640, 374], [800, 500], [240, 160],
  ]
  for (const [w, h] of cases) {
    const chrome = globeChromeLayout(w, h, { contentWidth: 210, rowCount: 12 })
    const fit = globeFit(w, h, { reserveRight: chrome.reserveRight })
    assert.ok(fit.cx - fit.radius >= 0, `${w}x${h} left limb ${fit.cx - fit.radius}`)
    assert.ok(fit.cx + fit.radius <= w - chrome.reserveRight + 0.001,
      `${w}x${h} right limb clear of panel zone`)
    assert.ok(fit.cy - fit.radius >= 0, `${w}x${h} top limb inside`)
    assert.ok(fit.cy + fit.radius <= h, `${w}x${h} bottom limb inside`)
    assert.ok(fit.radius > 35, `${w}x${h} globe still readable (r=${fit.radius})`)
  }
  // Overlay-legend band reserved on roomy cards.
  const fit = globeFit(800, 500, { reserveRight: 240, reserveBottom: 48 })
  assert.ok(fit.cy + fit.radius <= 500 - 48 + 0.001, 'disc above the legend band')
})

test('SVG fallback: facing panel capped at 40% of the default-size card', () => {
  const svg = renderAnimated('globebklit',
    chartData('Country,Sales\nAustralia,300\nCanada,500\nChina,800\nBrazil,200\n'),
    { width: 360, height: 240, title: 'Sales' })
  const panel = svg.match(/data-facing-panel="1" pointer-events="none"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/)
  assert.ok(panel, 'facing panel drawn')
  const [, x, , pw] = panel.map(Number)
  assert.equal(pw, 172, 'panel 172px of 360')
  assert.ok(x + pw <= 360 - 8 + 0.001, 'panel inside the card edge')
  assert.ok(svg.includes('Australia') && svg.includes('Canada'),
    'plain country names in the panel')
})

test('wiring: shared facing/layout/fit helpers, no fixed panel or offset', () => {
  const groupC = readFileSync(new URL('../src/bklit/bklit-group-c.tsx', import.meta.url), 'utf8')
  assert.ok(groupC.includes('facingEntries(entries, centre, clipAngle)'),
    'panel uses the hemisphere facing computation')
  assert.ok(!groupC.includes('x.z > 0.3'), 'old 72.5deg cut gone')
  assert.ok(!groupC.includes('width: small ? 196 : 224'), 'fixed 224px panel gone')
  assert.ok(!groupC.includes('globeOffset={[-0.15'), 'fixed offset gone (real globe)')
  assert.ok(!groupC.includes('globeOffset={[-0.14'), 'fixed offset gone (catalog globe)')
  assert.equal(groupC.match(/globeFit\(/g)?.length, 2, 'both globes fit the sphere')
  assert.equal(groupC.match(/layout=\{chrome\}/g)?.length, 2,
    'both panels share the layout the sphere fit reserved')
  assert.ok(groupC.includes('chrome.legendMaxWidth'), 'legend capped clear of panel and card edge (round30b)')
  const layers = readFileSync(
    new URL('../src/bklit/bklit-src/charts/globe/globe-layers.tsx', import.meta.url), 'utf8')
  assert.ok(layers.includes('globeChromeLayout(width, height, { rowCount: 4 })'),
    'label reserved zones match the panel/chip geometry')
})
