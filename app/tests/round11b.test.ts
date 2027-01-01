import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bklitFits, chartData, geoListLayout, hoverPoints, renderAnimated } from '../src/lib/animated.ts'
import { countryName, detectGeo, isCountryLabel, resolveCountry, wrapGeoNote } from '../src/lib/geo.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('geo detection: name, ISO2 and ISO3 resolve to the same country', () => {
  for (const label of ['Iraq', 'IRQ', 'IQ', 'irak'])
    assert.deepEqual(resolveCountry(label), { code: 'IRQ', name: 'Iraq' }, label)
  for (const label of ['Azerbaijan', 'AZE', 'AZ'])
    assert.deepEqual(resolveCountry(label), { code: 'AZE', name: 'Azerbaijan' }, label)
  // Countries the old ~85-country SVG list missed entirely.
  for (const label of ['Georgia', 'GEO', 'Armenia', 'ARM', 'Uzbekistan', 'UZB', 'Kazakhstan', 'KAZ', 'Yemen', 'Zambia'])
    assert.ok(isCountryLabel(label), label)
  assert.equal(countryName('IRQ'), 'Iraq')
  assert.equal(countryName('AZ'), 'Azerbaijan')
  assert.equal(resolveCountry('Beverages'), null)
  assert.equal(resolveCountry(''), null)
})

test('geo detection: one verdict for choropleth and both globes', () => {
  const codes = chartData('Country,Sales\nIRQ,90\nAZE,80\nGEO,70\nUZB,60\n')
  const names = chartData('Country,Sales\nIraq,90\nAzerbaijan,80\nGeorgia,70\nUzbekistan,60\n')
  const iso2 = chartData('Country,Sales\nIQ,90\nAZ,80\nGE,70\nUZ,60\n')
  for (const data of [codes, names, iso2]) {
    assert.equal(detectGeo(data.labels.map(String)).geographic, true)
    for (const chart of ['choropleth', 'globe', 'globebklit']) {
      assert.ok(bklitFits(chart, data), `${chart} island fits`)
      const svg = renderAnimated(chart, data, { width: 420, height: 300 })
      assert.ok(!svg.includes('data-geo-fallback="list"'),
        `${chart} SVG fallback draws geo, not the non-geo list`)
      assert.ok(!svg.includes('not geographic'), `${chart} no non-geo note`)
    }
  }
  // Same threshold everywhere: half geographic passes, below fails.
  assert.equal(detectGeo(['Iraq', 'Azerbaijan', 'Widgets', 'Gadgets']).geographic, true)
  assert.equal(detectGeo(['Iraq', 'Widgets', 'Gadgets', 'Gizmos']).geographic, false)
  assert.equal(detectGeo(['Jan', 'Feb', 'Mar']).geographic, false)
})

test('geo detection: cities pending until places land, then geographic', () => {
  const cities = ['Boise', 'Seattle', 'Portland', 'Salt Lake City']
  const pending = detectGeo(cities, null)
  assert.equal(pending.geographic, false)
  assert.equal(pending.pending, true, 'skeleton, not fallback list, while places load')
  const settled = detectGeo(cities, 4)
  assert.equal(settled.geographic, true)
  assert.equal(settled.pending, false)
  const nonGeo = detectGeo(['Widgets', 'Gadgets'], 0)
  assert.equal(nonGeo.geographic, false)
  assert.equal(nonGeo.pending, false, 'list only after detection settles non-geo')
  // Country majority never waits on places.
  assert.equal(detectGeo(['Iraq', 'Azerbaijan', 'Boise'], null).pending, false)
})

test('choropleth trunc: non-geo note wraps whole, never mid-word ellipsis', () => {
  const cats = chartData('Category,Sales\nWidgets,90\nGadgets,80\nGizmos,70\n')
  for (const width of [240, 260, 305, 360]) {
    const svg = renderAnimated('choropleth', cats, { width, height: 260 })
    assert.ok(svg.includes('data-geo-fallback="list"'), `list at ${width}`)
    assert.ok(!svg.includes('…'), `no ellipsis at ${width}: ${svg.match(/[^<]*…[^<]*/)?.[0]}`)
    // Every word of the note is present across the wrapped lines.
    for (const word of ['Categories', 'geographic,', 'map', 'drawn.'])
      assert.ok(svg.includes(word), `${word} at ${width}`)
  }
  const lines = wrapGeoNote('Categories are not geographic, so no map is drawn.', 216, 10)
  assert.ok(lines.length >= 2, 'narrow card wraps')
  assert.equal(lines.join(' '), 'Categories are not geographic, so no map is drawn.')
  // Layout reserves the wrapped band; hover centres use the same y0.
  const lay = geoListLayout(3, 240, 260, 10, 'Categories are not geographic, so no map is drawn.')
  assert.equal(lay.noteLines, lines.length)
  const pts = hoverPoints('choropleth', cats, { width: 240, height: 260 })
  assert.equal(pts.length, 3)
  assert.ok(pts.every((p) => p.at && p.at.y * 260 >= lay.y0), 'hover rows below note')
})

test('choropleth first render: tiles carry plain names, never codes', () => {
  const codes = chartData('Country,Sales\nIRQ,90\nAZE,80\nIDN,70\nUSA,60\n')
  const svg = renderAnimated('choropleth', codes, { width: 420, height: 300 })
  for (const name of ['Iraq', 'Azerbaijan', 'Indonesia', 'United States of America'])
    assert.ok(svg.includes(name), `${name} on tile`)
  assert.ok(!/>IRQ</.test(svg) && !/>AZE</.test(svg), 'no raw code tile label')
  const globe = renderAnimated('globe', codes, { width: 420, height: 300 })
  assert.ok(globe.includes('Iraq:'), 'facing panel plain name')
  assert.ok(!globe.includes('IRQ:'), 'facing panel no code')
})

test('island wiring: shared matcher, choropleth cities, pending skeleton', () => {
  const island = src('../src/bklit/bklit-group-c.tsx')
  assert.ok(island.includes('resolveCountry(r.label)'), 'island matcher is the shared one')
  assert.ok(!island.includes('COUNTRY_ALIASES'), 'local alias table gone')
  assert.ok(island.includes('geocodeUnmatched(matched, places)'),
    'choropleth and globe share place geocoding')
  assert.equal((island.match(/verdict\.pending/g) ?? []).length, 2,
    'both real geo renders hold the skeleton while detection is pending')
  assert.ok(island.includes('data-geo-loading="1"'), 'map skeleton marker')
  assert.ok(!island.slice(island.indexOf('function UnmatchedNote'), island.indexOf('function UnmatchedNote') + 900).includes('textOverflow'), 'unmatched note wraps')
  assert.ok(!island.includes('trunc(a.labels.join'), 'tooltip categories wrap whole')
  // Three geo identities stay distinct.
  assert.ok(island.includes('variant="powerba"') && island.includes('variant="bklit"'),
    'two globes distinct')
  assert.ok(island.includes('QuantileLegend'), 'choropleth/bklit quantile legend kept')
})

test('first render: overlay holds the skeleton while the island imports', () => {
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('let islandPending = $state(false)'))
  assert.ok(visual.includes('islandPending = true'),
    'pending set before the island import starts')
  // r29a: the gate also requires animatedActive, so Back to
  // Fidelity unmounts at once instead of painting the stale
  // animated background/labels until the effect clears state.
  assert.ok(visual.includes('{#if animatedActive && (svg || reactMode || loading || islandPending || loadError)}'),
    'overlay never unmounts mid-import (fidelity tiles cannot flash through)')
  assert.ok(visual.includes('data-geo-loading="1"'), 'geo charts get the map skeleton')
  assert.ok(visual.includes('Loading map…'), 'map skeleton label')
})

test('animated wiring: no second country table', () => {
  const animated = src('../src/lib/animated.ts')
  assert.ok(!animated.includes('COUNTRY_CODES'), 'local country list deleted')
  assert.ok(animated.includes('detectGeo(labels.map(String)).geographic'),
    'SVG gates use the shared verdict')
  assert.ok(animated.includes("chart === 'choropleth' || chart === 'globe' || chart === 'globebklit'"),
    'one island gate for all three geo renders')
})
