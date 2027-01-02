import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  globeChromeLayout, globeControlScale, globeFit, globeFlatInsets,
  globeLabelReservedBoxes, globeScreenLabels,
} from '../src/lib/geo.ts'
import { buildProjection, flatBox } from '../src/bklit/bklit-src/charts/globe/globe-projection.ts'

// Round 32 slice B (map tiny/truncate/toggle zoom): very small
// cards drew the disc under the facing panel (80px fit floor),
// the panel/legend/reserved boxes exceeded the card, long
// labels vanished instead of truncating, and the toggle + zoom
// controls overlapped under ~135px so the Map button was covered.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const TINY = [[90, 70], [120, 90], [140, 100], [160, 120], [180, 130], [200, 150]] as const

test('tiny chrome: disc, panel, legend and flat box stay inside the card', () => {
  for (const [w, h] of TINY) {
    const chrome = globeChromeLayout(w, h, { rowCount: 4 })
    const fit = globeFit(w, h, { reserveRight: chrome.reserveRight })
    const panelLeft = w - 8 - chrome.panelWidth
    assert.ok(fit.cx - fit.radius >= 0, `${w}x${h} disc left inside`)
    assert.ok(fit.cx + fit.radius <= panelLeft + 1,
      `${w}x${h} disc right ${fit.cx + fit.radius} clear of panel ${panelLeft}`)
    assert.ok(fit.cy + fit.radius <= h + 1, `${w}x${h} disc bottom inside`)
    // Panel top below the control row, never above the card.
    assert.ok(h - 8 - chrome.panelMaxHeight >= 24,
      `${w}x${h} panel top ${h - 8 - chrome.panelMaxHeight} below controls`)
    assert.ok(chrome.legendMaxWidth + 10 <= panelLeft + 1 || chrome.legendMaxWidth <= w - 20,
      `${w}x${h} legend cap ${chrome.legendMaxWidth} inside card`)
    assert.ok(chrome.legendMaxWidth <= Math.max(0, w - 20),
      `${w}x${h} legend cap within card width`)
    const insets = globeFlatInsets(w, h, chrome, true)
    const frame = {
      mode: 'unroll' as const, flat: 'naturalEarth' as const, progress: 1,
      rotate: [0, 0] as [number, number], pan: 0,
      camera: { lon: 0, lat: 0, zoom: 1, weight: 0 },
      recentre: true, straightenFirst: true,
      width: w, height: h, globeSize: fit.size, offset: fit.offset,
      padding: 16, flatInsets: insets,
    }
    const box = flatBox(frame)
    assert.ok(box.left + box.width <= panelLeft + 1,
      `${w}x${h} flat box right ${box.left + box.width} clear of panel ${panelLeft}`)
    assert.ok(box.top + box.height <= h + 1, `${w}x${h} flat box bottom inside`)
    assert.ok(box.width >= 12 && box.height >= 12, `${w}x${h} flat box usable`)
    const projection = buildProjection(frame)
    for (const coord of [[-168, 66], [178, 65], [172, -43], [-70, -54]] as const) {
      const p = projection([coord[0], coord[1]])
      assert.ok(p && p[0] <= box.left + box.width + 1 && p[1] <= box.top + box.height + 1,
        `${w}x${h} ${coord} projects inside flat box`)
    }
    for (const b of globeLabelReservedBoxes(w, h, chrome)) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= w + 1 && b.y + b.h <= h + 1,
        `${w}x${h} reserved box ${JSON.stringify(b)} inside card`)
    }
  }
})

test('tiny controls: toggle and zoom never overlap, reset hides first', () => {
  // Coarse-pointer geometry: toggle ~101px, zoom ~114px with
  // reset / ~78px without, 4px margins each side.
  for (const w of [90, 100, 110, 120, 130, 140, 160, 180, 200, 320]) {
    const scale = globeControlScale(w, 200)
    const toggleW = 101 * scale
    const zoomW = (w < 170 ? 78 : 114) * scale
    assert.ok(4 + toggleW + 4 + zoomW + 4 <= w + 6,
      `${w}px controls ${toggleW.toFixed(0)}+${zoomW.toFixed(0)} at scale ${scale} fit`)
  }
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.equal(groupC.match(/showReset=\{globeW >= 170\}/g)?.length, 2,
    'reset hidden on tiny cards, both globes')
  for (const tier of ['.40', '.48', '.56', '.62']) {
    assert.equal(
      groupC.match(new RegExp(`scale-\\[${tier.replace('.', '\\.')}\\]`, 'g'))?.length, 4,
      `scale tier ${tier} on toggle+zoom, both globes`)
  }
})

test('long label truncates to the free zone instead of vanishing', () => {
  for (const [w, h, x, y] of [[160, 120, 40, 60], [200, 150, 50, 75], [240, 160, 60, 80]] as const) {
    const reserved = globeLabelReservedBoxes(w, h, globeChromeLayout(w, h, { rowCount: 4 }))
    const placed = globeScreenLabels(
      [{ key: 'usa', text: 'United States of America', value: 9, x, y, visible: true }],
      w, h, { fontSize: 9, truncate: true, reserved })
    const at = placed.get('usa')
    assert.ok(at, `${w}x${h} largest label places truncated`)
    assert.ok(at.text.endsWith('…') && at.text.length < 24,
      `${w}x${h} label ellipsised: ${at.text}`)
    assert.ok(at.box.x >= 4 && at.box.x + at.box.w <= w - 4,
      `${w}x${h} truncated box inside card`)
    for (const b of reserved)
      assert.ok(!(at.box.x < b.x + b.w && at.box.x + at.box.w > b.x
        && at.box.y < b.y + b.h && at.box.y + at.box.h > b.y),
        `${w}x${h} truncated label clear of chrome`)
  }
  // Roomy card: full name, no truncation.
  const roomy = globeScreenLabels(
    [{ key: 'usa', text: 'United States of America', value: 9, x: 300, y: 200, visible: true }],
    800, 500, { truncate: true })
  assert.equal(roomy.get('usa')?.text, 'United States of America')
  // Without opt-in the box never shrinks under the rendered text.
  const plain = globeScreenLabels(
    [{ key: 'usa', text: 'United States of America', value: 9, x: 40, y: 60, visible: true }],
    160, 120, { fontSize: 9 })
  assert.equal(plain.size, 0, 'no silent truncation for full-text renderers')
  const layers = read('../src/bklit/bklit-src/charts/globe/globe-layers.tsx')
  assert.ok(layers.includes('truncate: true'), 'globe labels opt into truncation')
  assert.ok(layers.includes('el.textContent = at.text'), 'truncated text rendered')
})

test('toggle/zoom cannot stick on invalid step, view or duration', () => {
  const controls = read('../src/bklit/bklit-src/charts/globe/globe-controls.tsx')
  assert.ok(controls.includes('Number.isFinite(step) && step > 1'),
    'zoom step sanitised')
  const chart = read('../src/bklit/bklit-src/charts/globe/globe-chart.tsx')
  assert.ok(chart.includes('next !== "globe" && next !== "flat"'),
    'invalid view rejected')
  assert.ok(chart.includes('Number.isFinite(zoomMinProp)'), 'zoomMin sanitised')
  assert.ok(chart.includes('Number.isFinite(transition?.duration)'),
    'morph duration sanitised')
  assert.ok(chart.includes('Number.isFinite(zoomTransition?.duration)'),
    'zoom duration sanitised')
  assert.ok(chart.includes('if (!Number.isFinite(target)) return;'),
    'zoom target sanitised')
})

test('choropleth tiny: measured map box and width-capped labels', () => {
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.equal(groupC.match(/ref=\{mapBox\.ref\}/g)?.length, 2,
    'both choropleths measure the map box')
  assert.ok(!groupC.includes('Math.max(80, (h || 250)'),
    'no 80px map-height floor clipping short cards')
  assert.ok(groupC.includes('mapEntryLabel(agg.get(m.code)?.name ?? m.label'),
    'marker labels capped to card width')
  assert.ok(groupC.includes('labelMax={headerLabelMax(w)}'),
    'header label capped beside the compact value')
})
