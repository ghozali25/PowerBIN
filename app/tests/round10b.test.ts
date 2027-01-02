import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, renderAnimated } from '../src/lib/animated.ts'
import { globeLabelIndices } from '../src/lib/geo.ts'

const longCats = chartData(
  'Category,Total Sales Amount\n' +
  'Beverages and Refreshments Division,920000000\n' +
  'Snacks and Confectionery Products,640000000\nDairy,510\n')
const countries = chartData('Country,Sales\n' + [
  'Indonesia', 'Malaysia', 'Singapore', 'Thailand', 'Vietnam', 'Philippines',
  'Japan', 'Australia', 'India', 'China', 'Brazil', 'Canada', 'France',
  'Germany', 'Italy', 'Spain', 'Egypt', 'Nigeria', 'Kenya', 'Chile',
].map((c, i) => `${c},${1000 - i * 37}`).join('\n'))

test('choropleth non-geo: long label reads whole beside its value', () => {
  const svg = renderAnimated('choropleth', longCats, { width: 360, height: 260 })
  assert.ok(svg.includes('data-geo-fallback="list"'))
  // Was fitText(label, w * 0.52): "Beverages and Refreshments D…"
  // even though the value left room for the whole name.
  assert.ok(svg.includes('>Beverages and Refreshments Division</text>'), 'label whole')
  assert.ok(svg.includes('>Snacks and Confectionery Products</text>'), 'second label whole')
  assert.ok(svg.includes('920.0M · 59.0%'), 'value + share kept')
})

test('choropleth non-geo: total never runs over the series name', () => {
  const svg = renderAnimated('choropleth', longCats, {
    width: 320, height: 260,
    formats: { 'Total Sales Amount': '$#,##0.00' },
  })
  const head = [...svg.matchAll(
    /<text x="(12|308)" y="24"[^>]*style="font-size:([\d.]+)px"[^>]*>(?:<title>[^<]*<\/title>)?([^<]+)<\/text>/g)]
  assert.equal(head.length, 2, 'name + total in header')
  const [, , nameFs, name] = head[0]
  const [, , totalFs, total] = head[1]
  const nameEnd = 12 + name.length * Number(nameFs) * 0.58
  const totalStart = 308 - total.length * Number(totalFs) * 0.58
  assert.ok(nameEnd <= totalStart, `name ends ${nameEnd} before total starts ${totalStart}`)
  assert.ok(total.startsWith('$'), 'formatted total kept whole')
})

test('choropleth Hatch: visible on the non-geo list and on geo tiles', () => {
  const list = renderAnimated('choropleth', longCats, { width: 360, height: 260, design: 'Hatch' })
  assert.equal((list.match(/data-hatch="1"/g) ?? []).length, 3, 'every list bar hatched')
  assert.ok(list.includes('geo-hatch'), 'hatch pattern defined')
  const blue = renderAnimated('choropleth', longCats, { width: 360, height: 260, design: 'Blue' })
  assert.ok(!blue.includes('data-hatch'), 'Blue stays plain')
  assert.notEqual(list.replace(/pba-g\d+/g, 'g'), blue.replace(/pba-g\d+/g, 'g'),
    'Hatch no longer renders identical to Blue')
  const geo = renderAnimated('choropleth', countries, { width: 600, height: 400, design: 'Hatch' })
  assert.equal((geo.match(/data-hatch="1"/g) ?? []).length, 20, 'every country tile hatched')
  const teal = renderAnimated('choropleth', countries, { width: 600, height: 400, design: 'Teal' })
  assert.ok(teal.includes('fill="#0d9488"'), 'Teal design shows in tile fallback')
})

test('geo list: "+N more" footer sits below the last row, not on it', () => {
  const many = chartData('Category,Sales\n' +
    Array.from({ length: 30 }, (_, i) => `Cat${i},${1000 - i}`).join('\n'))
  const svg = renderAnimated('choropleth', many, { width: 360, height: 260 })
  const rows = [...svg.matchAll(/data-legend-index="\d+"[^>]*><rect x="10" y="([\d.]+)" width="340" height="([\d.]+)"/g)]
  assert.ok(rows.length > 1 && rows.length < 30, 'rows capped')
  const lastBottom = Math.max(...rows.map((m) => Number(m[1]) + Number(m[2])))
  assert.ok(svg.includes(`+${30 - rows.length} more`), 'footer counts the rest')
  assert.ok(lastBottom <= 260 - 14, `last row bottom ${lastBottom} clears the footer band`)
})

test('globe SVG: facing panel shows top four rows, never stacked', () => {
  const svg = renderAnimated('globebklit', countries, { width: 360, height: 260 })
  const panel = svg.slice(svg.indexOf('data-facing-panel'))
  const baselines = [...panel.matchAll(/<text x="[\d.]+" y="([\d.]+)" class="l" fill="#173f5f" opacity="[\d.]+" style="font-size:11px;font-weight:(?:700|600)"><title>/g)]
    .map((m) => Number(m[1]))
  assert.equal(baselines.length, 4, 'PowerBA contract: four rows')
  for (let i = 1; i < baselines.length; i++)
    assert.ok(baselines[i] - baselines[i - 1] >= 13,
      `row spacing ${baselines[i] - baselines[i - 1]} >= 13`)
  assert.ok(!panel.includes('more</text>'), 'no overflow note in the passive panel')
})

test('globe SVG: bucket legend labels never overlap the next swatch', () => {
  const svg = renderAnimated('globebklit', countries, {
    width: 360, height: 260, formats: { Sales: '$#,##0.00' },
  })
  const legend = [...svg.matchAll(
    /<rect x="([\d.]+)" y="([\d.]+)" width="10" height="10"[^>]*\/><text x="([\d.]+)" y="[\d.]+" class="l" style="font-size:([\d.]+)px">([^<]+)<\/text>/g)]
  assert.equal(legend.length, 5, 'five buckets')
  for (let i = 0; i < legend.length; i++) {
    const textEnd = Number(legend[i][3]) + legend[i][5].length * Number(legend[i][4]) * 0.58
    const sameRow = legend.filter((m) => m[2] === legend[i][2] && Number(m[1]) > Number(legend[i][1]))
    const nextX: number = sameRow.length ? Math.min(...sameRow.map((m) => Number(m[1]))) : 360
    assert.ok(textEnd <= nextX, `bucket ${i} text ends ${textEnd} before ${nextX}`)
  }
})

test('globe labels: nearby places do not both get a label', () => {
  const places = [
    { coordinates: [-122.3, 47.6] as [number, number], value: 100 }, // Seattle
    { coordinates: [-122.7, 45.5] as [number, number], value: 90 },  // Portland, ~2° away
    { coordinates: [-73.9, 40.7] as [number, number], value: 80 },   // New York
    { coordinates: [-118.2, 34.1] as [number, number], value: 70 },  // Los Angeles
    { coordinates: [-87.6, 41.9] as [number, number], value: 60 },   // Chicago
    { coordinates: [-95.4, 29.8] as [number, number], value: 50 },   // Houston
  ]
  const kept = globeLabelIndices(places)
  assert.ok(kept.has(0), 'largest labelled')
  assert.ok(!kept.has(1), 'Portland label would stack on Seattle')
  assert.ok(kept.has(2) && kept.has(3), 'far places labelled')
  assert.ok(kept.size <= 5, 'cap kept')
})

test('island wiring: Hatch reaches list, map and legend; labels declutter', () => {
  const src = readFileSync(new URL('../src/bklit/bklit-group-c.tsx', import.meta.url), 'utf8')
  // Non-geo list receives the design and hatches its bars; the
  // label wraps instead of ellipsising, the total cannot shrink.
  assert.ok(src.includes('design={design} note="Categories are not geographic'),
    'design passed to the non-geo list')
  assert.ok(src.includes('repeating-linear-gradient(45deg, ${PAL[i % PAL.length]}'),
    'list bars hatched under Hatch')
  assert.ok(src.includes('overflowWrap: "anywhere", padding: "3px 0"'),
    'list label wraps whole')
  assert.ok(src.includes('flex: "none", whiteSpace: "nowrap", fontSize: 12'),
    'header total never squeezed over the name')
  // Geo choropleth: per-bucket hatch pattern over the ramp colour
  // (pattern fill replaces the country fill), legend swatches too.
  assert.ok(src.includes('tileBackground={c}'), 'hatch over bucket colour')
  assert.ok(src.includes('bucketOf(vals[code])'), 'hatch follows the value bucket')
  assert.ok(src.includes('rgba(23,63,95,.6) 0 1.5px'), 'legend swatches hatched')
  // Globe labels: per-frame screen-space declutter (round 11
  // replaced the static separation helper, which stacked labels
  // under auto-rotation and never labelled countries).
  assert.ok(src.includes('<GlobeLabels entries={labelEntries} />'), 'globe labels decluttered')
  assert.ok(!src.includes('placeLegend.slice(0, 5)'), 'fixed top-5 labels gone')
})
