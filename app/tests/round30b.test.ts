import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { globeChromeLayout, globeFit, globeScreenLabels, mapLabelPlacements } from '../src/lib/geo.ts'
import { chartData, renderAnimated, utilityOverlaySvg } from '../src/lib/animated.ts'

// Round 30 slice B (geo/map): facing panel covering pins (Boise),
// label clip/overlap, legend flush to the card edge / under the
// panel, controls overlapping the title band.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('chrome reserve includes pin-stem clearance past the panel', () => {
  for (const [w, h] of [[430, 320], [360, 240], [760, 560], [305, 255]] as const) {
    const chrome = globeChromeLayout(w, h, { rowCount: 4 })
    const fit = globeFit(w, h, { reserveRight: chrome.reserveRight })
    const panelLeft = w - 8 - chrome.panelWidth
    // Disc right edge + longest stem (30) + bullet head (7) must
    // stay left of the panel, or a pin at the lower-right limb
    // slides underneath it.
    assert.ok(fit.cx + fit.radius + 37 <= panelLeft + 1,
      `${w}x${h}: pin head ${fit.cx + fit.radius + 37} vs panel ${panelLeft}`)
    assert.ok(chrome.legendMaxWidth + 10 <= panelLeft,
      `${w}x${h}: legend cap clears panel`)
  }
})

test('globe labels keep halo margin and stay off reserved chrome', () => {
  const placed = globeScreenLabels([
    { key: 'boise', text: 'Boise', value: 22144, x: 300, y: 210, visible: true },
    { key: 'slc', text: 'Salt Lake City', value: 26465, x: 312, y: 228, visible: true },
    { key: 'edge', text: 'Seattle', value: 36369, x: 6, y: 8, visible: true },
  ], 430, 320, {
    reserved: [{ x: 250, y: 196, w: 180, h: 124 }],
  })
  for (const [key, at] of placed) {
    assert.ok(at.box.x >= 4 && at.box.y >= 4, `${key} halo margin`)
    assert.ok(at.box.x + at.box.w <= 426 && at.box.y + at.box.h <= 316, `${key} inside card`)
    const hitsPanel = at.box.x < 430 && at.box.x + at.box.w > 250
      && at.box.y < 320 && at.box.y + at.box.h > 196
    assert.ok(!hitsPanel, `${key} clear of facing panel`)
  }
  const boxes = [...placed.values()].map((p) => p.box)
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y),
        'labels do not overlap')
    }
})

test('map labels honour reserved boxes', () => {
  const placed = mapLabelPlacements([
    { key: 'idn', text: 'Indonesia · 100K', value: 100, x: 200, y: 150 },
  ], 430, 320, { reserved: [{ x: 180, y: 130, w: 120, h: 50 }] })
  const at = placed.get('idn')
  if (at) {
    assert.ok(!(at.box.x < 300 && at.box.x + at.box.w > 180
      && at.box.y < 180 && at.box.y + at.box.h > 130), 'clear of reserved')
  }
})

const COUNTRIES = 'Country,Sales\nIndonesia,100000\nMalaysia,60000\nSingapore,40000\nThailand,30000\nVietnam,20000\nPhilippines,15000\n'

test('svg globe: panel below title, pin labels placed, heads clear of panel', () => {
  for (const [w, h] of [[430, 320], [305, 255], [360, 180]] as const) {
    const svg = renderAnimated('globe', chartData(COUNTRIES),
      { width: w, height: h, title: 'Sales by Country' })
    const panel = svg.match(/data-facing-panel="1"[^>]*><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)
    assert.ok(panel, `${w}x${h} facing panel drawn`)
    const [, px, py, pw, ph] = panel.map(Number)
    assert.ok(py >= 30, `${w}x${h} panel top ${py} below title band`)
    assert.ok(py + ph <= h - 24 + 1, `${w}x${h} panel above legend line`)
    assert.ok(px + pw <= w - 8 + 1, `${w}x${h} panel inside card`)
    for (const m of svg.matchAll(/pin-head"[^>]*cx="([\d.]+)" cy="([\d.]+)"/g)) {
      const [cx, cy] = [Number(m[1]), Number(m[2])]
      assert.ok(cx + 7 <= px || cy + 7 <= py, `${w}x${h} pin head clear of panel`)
      assert.ok(cy <= h - 33 + 1, `${w}x${h} pin head above legend`)
    }
    const labels = [...svg.matchAll(/data-globe-label="(\d+)" x="([\d.]+)" y="([\d.]+)"/g)]
    assert.ok(labels.length >= 1, `${w}x${h} pin labels drawn`)
    for (const [, , lx, ly] of labels) {
      assert.ok(Number(lx) >= 0 && Number(lx) <= w, `${w}x${h} label x inside`)
      assert.ok(Number(ly) > 30 && Number(ly) <= h - 24, `${w}x${h} label clear of title/legend`)
    }
  }
})

test('svg globebklit legend slots stay inside the card at narrow width', () => {
  const svg = renderAnimated('globebklit',
    chartData('Country,Sales\nIndonesia,123456789\nMalaysia,98765432\nSingapore,55555555\nThailand,33333333\nVietnam,11111111\nPhilippines,2222222\n'),
    { width: 260, height: 220, title: 'Sales' })
  for (const m of svg.matchAll(/<text x="([\d.]+)" y="211"[^>]*>([^<]*)<\/text>/g)) {
    const end = Number(m[1]) + m[2].length * 8.5 * 0.58
    assert.ok(end <= 260, `legend slot "${m[2]}" ends ${end} inside 260`)
  }
})

test('utility legend on geo stays one row under the title', () => {
  const data = chartData('Country,Alpha,Beta,Gamma,Delta,Epsilon,Zeta\nIndonesia,1,2,3,4,5,6\nMalaysia,2,3,4,5,6,7\n')
  const svg = utilityOverlaySvg('globe', data, {
    width: 430, height: 320, title: 'Sales by Country', utilities: ['legend'],
  })
  const pill = svg.match(/data-utility="legend"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)
  assert.ok(pill, 'legend pill drawn')
  assert.ok(Number(pill[4]) <= 24, `pill one row (${pill[4]}px), clear of toggle/zoom`)
  assert.ok(Number(pill[2]) >= 30, 'pill below title band')
})

test('catalog canvas: label font measured, legend capped clear of panel', () => {
  const js = read('../../crates/powerbin-web/docs/js/bklit-catalog.js')
  const labels = js.slice(js.indexOf('function globeLabels'), js.indexOf('function globe(el,d)'))
  assert.ok(labels.indexOf("ctx.font='700 10px") < labels.indexOf('ctx.measureText'),
    'font set before measuring')
  assert.ok(labels.includes('y:h-128'), 'facing panel reserved in label placement')
  assert.ok(!js.includes('calc(54% - 18px)'), 'legend no longer capped by % into the panel')
  assert.ok(js.includes('calc(100% - 202px)'), 'legend capped clear of panel')
  assert.ok(js.includes("top:46px;right:8px"), 'projection controls below toggle/reset row')
})

test('island legend capped by chrome layout, panel reserve shared', () => {
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.ok(!groupC.includes('maxWidth: "calc(100% - 20px)"'),
    'overlay legends do not run under the panel')
  assert.ok(groupC.includes('maxWidth={chrome.legendMaxWidth}'),
    'quantile legend uses chrome cap')
  const layers = read('../src/bklit/bklit-src/charts/globe/globe-layers.tsx')
  assert.ok(layers.includes('globeChromeLayout(width, height, { rowCount: 4 })'),
    'label reserved panel height matches four-row panel')
})
