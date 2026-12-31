import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { formatSections } from '../src/lib/formatPane.ts'
import { slicerCardHeight } from '../src/lib/dashboard.ts'
import { reportZoomScale } from '../src/lib/shell.ts'

// Round 27 slice E: Format search/settings, slicer styles, canvas
// fit/scroll, Designs/Visuals contrast.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const prop = (section: string, object: string, property: string, label: string, options?: { label: string }[]) =>
  ({ id: `${object}.${property}`, section, object, property, label, tab: 'visual', options }) as never
const slicerProps = [
  prop('Slicer settings', 'data', 'mode', 'Style', [{ label: 'List' }, { label: 'Tile' }, { label: 'Dropdown' }, { label: 'Between' }]),
  prop('Slicer settings', 'selection', 'selectAllCheckboxEnabled', 'Select all'),
  prop('Slicer settings', 'general', 'selfFilterEnabled', 'Search box'),
  prop('Slicer header', 'header', 'show', 'Show'),
  prop('Slicer header', 'header', 'text', 'Text'),
  prop('Values', 'items', 'fontSize', 'Font size'),
]
const labels = (q: string) => formatSections(slicerProps, 'visual', q).flatMap((s) => s.properties.map((p) => p.label))

test('format search: option values and multi-word queries filter', () => {
  assert.deepEqual(labels('dropdown'), ['Style'])
  assert.deepEqual(labels('between'), ['Style'])
  assert.deepEqual(labels('slicer header'), ['Show', 'Text'])
  assert.deepEqual(labels('search box'), ['Search box'])
  assert.deepEqual(labels('font'), ['Font size'])
  assert.equal(labels('').length, slicerProps.length)
  assert.deepEqual(labels('nope'), [])
})

test('format pane: settings before Effect/Utility, extras search-filtered, first section open', () => {
  const viz = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(viz.indexOf('<FormatPane') < viz.indexOf('aria-label="Effect"'), 'settings buried under Effect/Utility')
  assert.match(viz, /shownEffects/)
  assert.match(viz, /shownUtilities/)
  const pane = src('../src/components/panes/FormatPane.svelte')
  assert.match(pane, /open\[s\.key\] \?\? si === 0/)
  assert.match(pane, /search\.trim\(\) !== '' \|\| isSatisfied/)
})

test('slicer catalog: header, values and search box are editable', () => {
  const catalog = src('../../crates/pbi-pbir/src/format_catalog.rs')
  for (const frag of ['"Slicer header"', '"header",\n        "show"', '"items",\n        "fontSize"', '"general",\n        "selfFilterEnabled"'])
    assert.ok(catalog.includes(frag), frag)
})

test('dropdown slicer card hugs its controls, short rect unchanged', () => {
  assert.equal(slicerCardHeight(320, 62, 1), 66)
  assert.equal(slicerCardHeight(60, 62, 0.8), 53.6)
  assert.equal(slicerCardHeight(0, 62, 1), 0)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /slicerCardHeight\(v\.position\.height \* scale/)
  assert.match(dash, /tile-options/)
  assert.doesNotMatch(dash, /\.slicer-title \{[^}]*text-overflow: ellipsis/)
})

test('canvas fit reserves the scrollbar; pad safe-centres with bottom room', () => {
  const fit = reportZoomScale({ mode: 'fitPage', percent: 100, viewportWidth: 1400, viewportHeight: 620, pageWidth: 1280, pageHeight: 720 })
  assert.ok(720 * fit + 48 + 12 <= 620, `bottom ${720 * fit + 60}`)
  assert.equal(reportZoomScale({ mode: 'actual', percent: 100, viewportWidth: 800, viewportHeight: 600, pageWidth: 1280, pageHeight: 720 }), 1)
  const view = src('../src/components/views/ReportView.svelte')
  assert.match(view, /justify-content: safe center/)
  assert.match(view, /padding: 24px 24px 48px/)
})

test('donut centre cqw has a container; Designs light panel headings inherit', () => {
  const pie = src('../src/bklit/bklit-group-b.tsx')
  assert.match(pie, /containerType: "inline-size"/)
  const css = src('../../crates/powerbin-web/docs/css/powerba-ui.css')
  assert.match(css, /\.p-light h3/)
  assert.match(css, /\.slicer-panel h3,\.slicer-panel h4\{color:inherit\}/)
  for (const page of ['designs', 'visuals']) {
    const html = src(`../../crates/powerbin-web/docs/${page}.html`)
    assert.match(html, /powerba-ui\.css\?v=r27e1/, page)
  }
})
