import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  countryName, globeChromeLayout, globeFlatInsets, globeLabelReservedBoxes,
  globeScreenLabels, mapLabelPlacements, pinHeadPoint, resolveCountry,
} from '../src/lib/geo.ts'
import { chartData, renderAnimated } from '../src/lib/animated.ts'
import { buildProjection, flatBox } from '../src/bklit/bklit-src/charts/globe/globe-projection.ts'

// Round 31 slice C (map flat/zoom/narrow/label): flat map pins
// under the facing panel/legend/controls, choropleth declutter
// blind to pan, narrow-card control/legend/tile overlap, pin-head
// label collisions, abbreviated plain names.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('flat map fits inside chrome insets: pins clear panel/legend/controls', () => {
  for (const [w, h, small] of [[800, 560, false], [430, 320, true], [305, 255, true], [200, 180, true]] as const) {
    const chrome = globeChromeLayout(w, h, { rowCount: 4 })
    const insets = globeFlatInsets(w, h, chrome, small)
    const frame = {
      mode: 'unroll' as const, flat: 'naturalEarth' as const, progress: 1,
      rotate: [0, 0] as [number, number], pan: 0,
      camera: { lon: 0, lat: 0, zoom: 1, weight: 0 },
      recentre: true, straightenFirst: true,
      width: w, height: h, globeSize: 0.9, offset: [0, 0] as [number, number],
      padding: 16, flatInsets: insets,
    }
    const box = flatBox(frame)
    const projection = buildProjection(frame)
    // Extreme land/pin positions: Americas NW, Asia NE, NZ SE, S. America SW.
    for (const coord of [[-168, 66], [178, 65], [172, -43], [-70, -54], [20, 35]] as const) {
      const p = projection([coord[0], coord[1]])
      assert.ok(p, `${coord} projects`)
      assert.ok(p[0] >= box.left - 1 && p[0] <= box.left + box.width + 1,
        `${w}x${h} ${coord} x ${p[0]} inside flat box ${box.left}..${box.left + box.width}`)
      assert.ok(p[1] >= box.top - 1 && p[1] <= box.top + box.height + 1,
        `${w}x${h} ${coord} y ${p[1]} inside flat box ${box.top}..${box.top + box.height}`)
    }
    // Panel zone is right of the box; control row above it.
    const panelLeft = w - 8 - chrome.panelWidth
    assert.ok(box.left + box.width <= panelLeft,
      `${w}x${h} flat box right ${box.left + box.width} clear of panel ${panelLeft}`)
    assert.ok(box.top >= (small ? 34 : 48) - 1, `${w}x${h} flat box below controls`)
    if (!small)
      assert.ok(box.top + box.height <= h - 56 + 1, 'flat box above overlay legend')
  }
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.equal(groupC.match(/flatInsets=\{globeFlatInsets\(globeW, globeH, chrome, small\)\}/g)?.length, 2,
    'both globes pass flat insets')
})

test('choropleth declutter re-runs against the zoom/pan viewport', () => {
  // Australia at the map's right edge: unpanned, its label must
  // flip west; zoomed in and panned so the pin sits mid-viewport,
  // the east label fits on screen and declutter must use it.
  const candidates = [{ key: 'AUS', text: 'Australia · 4M', value: 4, x: 415, y: 200 }]
  const overview = mapLabelPlacements(candidates, 430, 250)
  assert.equal(overview.get('AUS')?.anchor, 'end', 'overview flips inside')
  const zoomed = mapLabelPlacements(candidates, 430, 250, {
    viewport: { scale: 2, tx: -615, ty: -250 },
  })
  const at = zoomed.get('AUS')
  assert.ok(at, 'zoomed label places')
  assert.equal(at.anchor, 'start', 'zoomed/panned label uses freed east room')
  // Screen box inside the viewport.
  const sx = at.box.x * 2 - 615, sy = at.box.y * 2 - 250
  assert.ok(sx >= 4 && sy >= 4 && sx + at.box.w * 2 <= 426 && sy + at.box.h * 2 <= 246,
    `screen box ${sx},${sy} inside viewport`)
  // Zoom out: spacing shrinks, clustered labels separate or drop,
  // never overlap in screen space.
  const cluster = mapLabelPlacements([
    { key: 'a', text: 'United States · 5M', value: 5, x: 120, y: 100 },
    { key: 'b', text: 'Canada · 3M', value: 3, x: 150, y: 92 },
    { key: 'c', text: 'Mexico · 2M', value: 2, x: 135, y: 125 },
  ], 430, 250, { viewport: { scale: 0.5, tx: 107, ty: 62 } })
  const boxes = [...cluster.values()].map((p) => ({
    x: p.box.x * 0.5 + 107, y: p.box.y * 0.5 + 62, w: p.box.w * 0.5, h: p.box.h * 0.5,
  }))
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j]
      assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y),
        'zoomed-out labels do not overlap on screen')
    }
  const marker = read('../src/bklit/bklit-src/charts/choropleth/choropleth-marker.tsx')
  assert.ok(marker.includes('tm?.translateX') && marker.includes('tm?.translateY'),
    'labels read the live zoom translate')
})

test('pin head stays on card and labels avoid the head, not just the anchor', () => {
  // Limb pin at the disc top: full stem would leave the card.
  const head = pinHeadPoint(200, 12, 30, [200, 176], 800, 400, false)
  assert.ok(head[1] >= 9, `head y ${head[1]} on card`)
  const left = pinHeadPoint(12, 200, 30, [176, 200], 800, 400, false)
  assert.ok(left[0] >= 9, `head x ${left[0]} on card`)
  // Flat view: straight up, shortened at the top edge.
  assert.deepEqual(pinHeadPoint(100, 20, 30, [215, 160], 430, 320, true), [100, 9])
  // Zoomed past the frame: stem not dragged back into view.
  const off = pinHeadPoint(-50, 100, 30, [215, 160], 430, 320, false)
  assert.ok(off[0] < -50, 'off-frame anchor keeps outward stem')
  // Label declutter scores the head point: a rival head inside
  // the east box pushes the label to a clear anchor.
  const placed = globeScreenLabels([
    { key: 'a', text: 'Indonesia', value: 100, x: 200, y: 150, visible: true },
    { key: 'b', text: 'Malaysia', value: 10, x: 235, y: 185, pinX: 235, pinY: 150, visible: true },
  ], 430, 320)
  const a = placed.get('a')
  assert.ok(a, 'largest label places')
  assert.ok(!(235 > a.box.x && 235 < a.box.x + a.box.w
    && 150 > a.box.y && 150 < a.box.y + a.box.h),
    'label box clear of rival pin head')
})

test('label reserved boxes cover controls and the overlay legend band', () => {
  // Card 800x590: overlay legend (not small), globe box 800x552.
  const chrome = globeChromeLayout(800, 552, { rowCount: 4 })
  const boxes = globeLabelReservedBoxes(800, 552, chrome)
  assert.ok(boxes.some((b) => b.x === 0 && b.y === 0 && b.w >= 124 && b.h >= 48),
    'toggle box covers roomy control geometry')
  assert.ok(boxes.some((b) => b.x + b.w === 800 && b.y === 0 && b.h >= 48),
    'zoom box covers roomy control geometry')
  assert.ok(boxes.some((b) => b.x === 0 && b.y <= 552 - 72 && b.h >= 72),
    'overlay legend reserved at globe height 552')
  // Small card: legend is a strip below the chart, not reserved.
  const smallChrome = globeChromeLayout(430, 282, { rowCount: 4 })
  const smallBoxes = globeLabelReservedBoxes(430, 282, smallChrome)
  assert.ok(!smallBoxes.some((b) => b.x === 0 && b.y > 200 && b.w > 124),
    'no phantom legend reserve on small cards')
})

test('plain names: no abbreviated country label prints', () => {
  assert.equal(countryName('PCN'), 'Pitcairn Islands')
  assert.equal(countryName('WLF'), 'Wallis and Futuna Islands')
  assert.equal(countryName('IOA'), 'Indian Ocean Territories')
  // Abbreviated source labels still resolve to the same country.
  assert.equal(resolveCountry('Pitcairn Is.')?.code, 'PCN')
  assert.equal(resolveCountry('Wallis and Futuna Is.')?.code, 'WLF')
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  const featureName = groupC.slice(groupC.indexOf('function featureName'),
    groupC.indexOf('export function validCoordinates'))
  assert.ok(featureName.includes('const raw = countryName(code)'),
    'plain table name wins over abbreviated destNames/geojson label')
})

test('narrow svg: legend slots, tile labels and panel stay inside the card', () => {
  const csv = 'Country,Sales\nIndonesia,123456789\nMalaysia,98765432\nSingapore,55555555\n'
    + 'Thailand,33333333\nVietnam,11111111\nPhilippines,2222222\n'
  for (const w of [160, 200, 260]) {
    const svg = renderAnimated('globebklit', chartData(csv),
      { width: w, height: 220, title: 'Sales' })
    for (const m of svg.matchAll(/<text x="([\d.]+)" y="(?:197|208|211)"[^>]*style="font-size:([\d.]+)px">([^<]*)<\/text>/g)) {
      const end = Number(m[1]) + m[3].length * Number(m[2]) * 0.58
      assert.ok(end <= w, `${w} legend slot "${m[3]}" ends ${end} inside card`)
    }
    const panel = svg.match(/data-facing-panel="1"[^>]*><rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/)
    assert.ok(panel, `${w} panel drawn`)
    assert.ok(Number(panel[1]) + Number(panel[2]) <= w - 8 + 1, `${w} panel inside`)
  }
  // Very narrow globe: panel must not cover the disc.
  const tiny = renderAnimated('globe', chartData(csv),
    { width: 120, height: 180, title: 'Sales' })
  const disc = tiny.match(/<circle class="fade" cx="([\d.]+)" cy="[\d.]+" r="([\d.]+)"/)
  const tpanel = tiny.match(/data-facing-panel="1"[^>]*><rect x="([\d.]+)"/)
  assert.ok(disc && tpanel, 'tiny disc + panel drawn')
  assert.ok(Number(disc[1]) + Number(disc[2]) <= Number(tpanel[1]) + 1,
    `disc right ${Number(disc[1]) + Number(disc[2])} clear of panel ${tpanel[1]}`)
  // Choropleth tiles on a narrow card: label text fits its tile.
  const many = 'Country,Sales\n' + [
    'Indonesia', 'Malaysia', 'Singapore', 'Thailand', 'Vietnam', 'Philippines',
    'Myanmar', 'Cambodia', 'Laos', 'Brunei', 'China', 'Japan', 'India',
    'Pakistan', 'Bangladesh', 'Nepal', 'Bhutan', 'Mongolia', 'Taiwan', 'Korea',
  ].map((c, i) => `${c},${100 - i}`).join('\n') + '\n'
  const tiles = renderAnimated('choropleth', chartData(many),
    { width: 180, height: 160, title: 'Sales' })
  const rects = [...tiles.matchAll(/<rect class="fade datum"[^>]*x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)]
  assert.ok(rects.length >= 10, 'tiles drawn')
  const cw = Number(rects[0][2]) + 4
  for (const m of tiles.matchAll(/font-size="([\d.]+)" font-weight="700"[^>]*>(?:<title>[^<]*<\/title>)?<tspan[^>]*>([^<]*)<\/tspan>/g)) {
    const need = m[2].length * Number(m[1]) * 0.58
    assert.ok(need <= cw - 4 + 1, `tile label "${m[2]}" ${need}px fits tile ${cw}px`)
  }
})

test('narrow island controls shrink before they overlap', () => {
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.equal(groupC.match(/globeW < 190 \? "top-1 left-1 origin-top-left scale-\[\.62\]"/g)?.length, 2,
    'tiny toggle scale on both globes')
  assert.equal(groupC.match(/globeW < 190 \? "top-1 right-1 origin-top-right scale-\[\.62\]"/g)?.length, 2,
    'tiny zoom scale on both globes')
  // Toggle ~106px + zoom ~88px at .62 + margins fits a 150px card.
  assert.ok(106 * 0.62 + 88 * 0.62 + 8 <= 150, 'controls fit 150px card')
})
