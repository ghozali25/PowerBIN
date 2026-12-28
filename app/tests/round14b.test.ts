import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  detectGeo, globeChromeLayout, globeFit, resolveCountry,
} from '../src/lib/geo.ts'
import { chartData, renderAnimated } from '../src/lib/animated.ts'
import { buildProjection } from '../src/bklit/bklit-src/charts/globe/globe-projection.ts'

// Round 14 area B (geo/globe): (1) FACING VIEWER fly-to Canada
// did not centre/run, flat toggle missing, panel clipped;
// (2) Indonesian country names Afganistan/Cina/Kirgizstan/
// Maladewa/Rumania not geocoded; (3) globe too small in card.

test('Indonesian country names resolve (named five + sweep)', () => {
  const named: [string, string][] = [
    ['Afganistan', 'AFG'], ['Cina', 'CHN'], ['Kirgizstan', 'KGZ'],
    ['Maladewa', 'MDV'], ['Rumania', 'ROU'],
  ]
  for (const [label, code] of named)
    assert.equal(resolveCountry(label)?.code, code, label)
  const sweep: [string, string][] = [
    ['Aljazair', 'DZA'], ['Belarusia', 'BLR'], ['Ceko', 'CZE'],
    ['Chili', 'CHL'], ['Ekuador', 'ECU'], ['Hongaria', 'HUN'],
    ['Kazakstan', 'KAZ'], ['Kolombia', 'COL'], ['Kosta Rika', 'CRI'],
    ['Kroasia', 'HRV'], ['Kuba', 'CUB'], ['Libia', 'LBY'],
    ['Lituania', 'LTU'], ['Luksemburg', 'LUX'], ['Makedonia Utara', 'MKD'],
    ['Monako', 'MCO'], ['Mozambik', 'MOZ'], ['Pantai Gading', 'CIV'],
    ['Papua Nugini', 'PNG'], ['Republik Dominika', 'DOM'],
    ['Siprus', 'CYP'], ['Sudan Selatan', 'SDS'], ['Suriah', 'SYR'],
    ['Tanjung Verde', 'CPV'], ['Timor Leste', 'TLS'],
    ['Trinidad dan Tobago', 'TTO'], ['Vatikan', 'VAT'],
    ['Yaman', 'YEM'], ['Yordania', 'JOR'], ['Brunei Darussalam', 'BRN'],
    ['Bosnia dan Herzegovina', 'BIH'], ['Republik Afrika Tengah', 'CAF'],
    ['Guinea Khatulistiwa', 'GNQ'], ['Kepulauan Solomon', 'SLB'],
  ]
  for (const [label, code] of sweep)
    assert.equal(resolveCountry(label)?.code, code, label)
  // A field of Indonesian names alone is geographic now.
  const verdict = detectGeo(named.map(([l]) => l))
  assert.equal(verdict.countryMatched, 5)
  assert.ok(verdict.geographic)
})

test('globe fit: disc fills its box, still inside the card', () => {
  for (const [w, h] of [[360, 167], [430, 261], [800, 441], [300, 300], [320, 480]] as const) {
    const chrome = globeChromeLayout(w, h, { contentWidth: 210, rowCount: 12 })
    const fit = globeFit(w, h, { reserveRight: chrome.reserveRight })
    const availW = w - chrome.reserveRight
    assert.ok(fit.radius >= Math.min(availW, h) * 0.47,
      `${w}x${h} radius ${fit.radius} fills the limiting side`)
    assert.ok(fit.cx - fit.radius >= 0 && fit.cy - fit.radius >= 0,
      `${w}x${h} limb inside top/left`)
    assert.ok(fit.cx + fit.radius <= availW + 0.001
      && fit.cy + fit.radius <= h + 0.001, `${w}x${h} limb inside bottom/right`)
  }
})

test('chrome layout: opened panel on a short card is not clipped to 1.5 rows', () => {
  // Default visual globe area ~360x167, five facing rows.
  const def = globeChromeLayout(360, 167, { contentWidth: 210, rowCount: 5 })
  assert.equal(def.mode, 'chip')
  assert.ok(def.panelMaxHeight >= 110,
    `panel height ${def.panelMaxHeight} shows title + 3 rows`)
  assert.ok(def.panelMaxHeight <= 167 - 52, 'still clear of zoom controls')
  // Roomy caps unchanged (round 13).
  const roomy = globeChromeLayout(640, 374, { contentWidth: 196, rowCount: 16 })
  assert.ok(roomy.panelWidth <= 640 * 0.36)
  assert.ok(roomy.panelMaxHeight <= 374 * 0.52 + 1)
})

test('fly-to camera centres Canada at country zoom', () => {
  const w = 800, h = 441
  const chrome = globeChromeLayout(w, h, { contentWidth: 210, rowCount: 5 })
  const fit = globeFit(w, h, { reserveRight: chrome.reserveRight })
  const canada: [number, number] = [-94.48, 60.3]
  const projection = buildProjection({
    mode: 'unroll', flat: 'naturalEarth', progress: 0,
    rotate: [18, -24], pan: 0,
    camera: { lon: canada[0], lat: canada[1], zoom: 2.2, weight: 1 },
    recentre: true, straightenFirst: true,
    width: w, height: h, globeSize: fit.size, offset: fit.offset,
    padding: 16,
  })
  const p = projection(canada)
  assert.ok(p, 'Canada projects')
  assert.ok(Math.abs(p[0] - w / 2) < 1.5, `Canada x ${p[0]} centred in ${w}`)
  assert.ok(Math.abs(p[1] - h / 2) < 1.5, `Canada y ${p[1]} centred in ${h}`)
})

test('SVG globe: bigger disc, panel inside the card', () => {
  const csv = 'Country,Sales\nCanada,500\nUnited States of America,900\n'
    + 'Brazil,200\nChina,800\nAustralia,300\nIndonesia,650\n'
    + 'Afganistan,120\nCina,140\nKirgizstan,90\nMaladewa,60\nRumania,110\n'
  const svg = renderAnimated('globe', chartData(csv),
    { width: 360, height: 240, title: 'Sales' })
  assert.ok(!svg.includes('not geographic'), 'Indonesian rows geocode in SVG too')
  const disc = svg.match(/<circle class="fade" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/)
  assert.ok(disc, 'sphere drawn')
  assert.ok(Number(disc[3]) >= 78,
    `disc radius ${disc[3]} (was ~60 with the multi-row legend reserve)`)
  const panel = svg.match(
    /data-facing-panel="1"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)
  assert.ok(panel, 'facing panel drawn')
  const [, px, py, pw, ph] = panel.map(Number)
  assert.ok(px + pw <= 360 - 8 + 0.001, 'panel inside right edge')
  assert.ok(py + ph <= 240 - 24 + 0.001, 'panel above legend line, not clipped')
  assert.ok(py >= 0, 'panel below title band')
  assert.ok(svg.includes('Canada'), 'Canada row in panel')
})

test('wiring: fly-to always flies, toggle chrome ungated, panel focus/zoom', () => {
  const chart = readFileSync(new URL(
    '../src/bklit/bklit-src/charts/globe/globe-chart.tsx', import.meta.url), 'utf8')
  assert.ok(chart.includes('if (toggle && focusRef.current?.key === next.key)'),
    'toggle-off only for click-to-zoom, not panel fly-to')
  assert.ok(chart.includes('progressTweenRef.current || cameraTweenRef.current'),
    'flight/morph tweens tick even when reported offscreen')
  assert.ok(!chart.includes('{width > 0 && height > 0 && (\n                <>\n                  <svg'),
    'overlay chrome not gated on measured size (flat toggle stays)')
  assert.ok(chart.includes('{overlay}'), 'overlay rendered')
  const groupC = readFileSync(
    new URL('../src/bklit/bklit-group-c.tsx', import.meta.url), 'utf8')
  assert.ok(groupC.includes('api.focusedKey === r.key'),
    'panel highlights the flown-to row')
  assert.ok(groupC.includes('r.key.startsWith("place-") ? 4 : 2.2'),
    'country fly-to frames the country, city keeps marker zoom')
  assert.ok(groupC.includes('globeBox.h'), 'sphere fit uses measured globe area')
  assert.ok(groupC.includes('width * 0.62'), 'facing chip capped at 62% of card')
})
