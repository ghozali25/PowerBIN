import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, renderAnimated } from '../src/lib/animated.ts'
import { shouldAdoptHydratedDraft } from '../src/lib/slicerRange.ts'
import { draftBaseKey, draftIsCurrent, type FilterEditorState } from '../src/lib/filterEditor.ts'

// Round 25 slice A: matrix viewer canvas clip, filter range stale,
// animated (morph cascade restart, scroll-replay double entrance,
// resize entrance replay, cross-visual state carry-over).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const DESTS = ['IRQ', 'USA', 'ARE', 'SAU', 'KWT', 'QAT', 'OMN', 'EGY', 'JOR', 'LBN']
const COUNTRIES = ['Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Oman',
  'Qatar', 'Saudi Arabia', 'United Arab Emirates', 'United States']
const sparseCsv = () => {
  let csv = 'Destenation,Country,Total Price\n'
  DESTS.forEach((d, i) => COUNTRIES.forEach((c, j) => {
    if ((i + j) % 3 !== 0)
      csv += `${d},${c},${Math.round(2000000 / (1 + Math.abs(i - j)) * (1 + j / 10))}\n`
  }))
  return csv
}
// Every drawn text's estimated width (0.58em avg glyph) must fit
// inside the canvas, and numeric cells must not overlap the
// previous column's cell on the same row.
function assertNoOverlap(svg: string, w: number) {
  const texts = [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"([^>]*)>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)]
    .map((m) => {
      const fs = Number(/font-size:([\d.]+)px/.exec(m[3])?.[1] ?? 10)
      // Diagonal matrix headers (r26): projected horizontal extent
      // is width*cos(angle); neighbouring diagonals overlap in
      // projection by design and separate perpendicular instead.
      const angle = Number(/transform="rotate\((-?[\d.]+) /.exec(m[3])?.[1] ?? 0)
      const diagonal = m[3].includes('data-diagonal-header')
      const width = m[4].length * fs * 0.58 * (diagonal ? Math.cos((Math.abs(angle) * Math.PI) / 180) : 1)
      const end = m[3].includes('text-anchor="end"')
      return { x: Number(m[1]), y: Number(m[2]), left: end ? Number(m[1]) - width : Number(m[1]), right: end ? Number(m[1]) : Number(m[1]) + width, text: m[4], diagonal }
    })
  for (const t of texts) {
    assert.ok(t.left >= -1 && t.right <= w + 1, `"${t.text}" spans ${t.left.toFixed(1)}..${t.right.toFixed(1)} outside ${w}`)
  }
  const byRow = new Map<number, typeof texts>()
  for (const t of texts.filter((x) => !x.diagonal)) {
    const row = byRow.get(t.y) ?? []
    row.push(t)
    byRow.set(t.y, row)
  }
  for (const row of byRow.values()) {
    const sorted = row.slice().sort((a, b) => a.left - b.left)
    for (let i = 1; i < sorted.length; i++) {
      assert.ok(sorted[i].left >= sorted[i - 1].right - 2,
        `"${sorted[i - 1].text}" and "${sorted[i].text}" overlap on y=${sorted[i].y}`)
    }
  }
  return texts
}

test('fit-shrunken viewer matrix: cells and headers stay in their columns', () => {
  const svg = renderAnimated('matrix', chartData(sparseCsv()), { width: 215, height: 140, title: null })
  const texts = assertNoOverlap(svg, 215)
  // Short headers whole at the shrunk font, not "E.." / "I..".
  assert.ok(texts.some((t) => t.text === 'Egypt'), texts.slice(0, 12).map((t) => t.text).join('|'))
  assert.ok(texts.some((t) => t.text === 'Iraq'))
  // No numeric cell ellipsised away ("866.…"): short compact instead.
  assert.ok(!texts.some((t) => /^\d+\.…$/.test(t.text)), texts.map((t) => t.text).join('|'))
})

test('wide viewer matrix: compact cells do not spill over neighbours', () => {
  let csv = 'Dest,Country,Val\n'
  for (let i = 0; i < 5; i++) for (let j = 0; j < 20; j++) csv += `R${i},Country${j},${1000000 + i * 100000 + j * 1000}\n`
  const svg = renderAnimated('matrix', chartData(csv), { width: 379, height: 250, title: null })
  assertNoOverlap(svg, 379)
})

test('viewer matrix at 100% keeps whole short headers and compact cells', () => {
  const svg = renderAnimated('matrix', chartData(sparseCsv()), { width: 379, height: 250, title: null })
  const texts = assertNoOverlap(svg, 379)
  assert.ok(texts.some((t) => t.text === 'Iraq') && texts.some((t) => t.text === 'Oman'))
})

test('range hydrate confirms one-sided and normalised drafts semantically', () => {
  const range = { isDate: false, min: 0, max: 500 }
  // One-sided Apply: empty high hydrates as the data max.
  assert.equal(shouldAdoptHydratedDraft(true, { low: '100.0', high: '' }, { low: '100', high: '500' }, range), true)
  assert.equal(shouldAdoptHydratedDraft(true, { low: '', high: '250' }, { low: '0', high: '250.0' }, range), true)
  // A stale hydrate (old/empty) still cannot revert a dirty draft.
  assert.equal(shouldAdoptHydratedDraft(true, { low: '100', high: '' }, { low: '', high: '' }, range), false)
  assert.equal(shouldAdoptHydratedDraft(true, { low: '100', high: '200' }, { low: '50', high: '200' }, range), false)
  // Dates: serial text and m/d/yyyy confirm the ISO draft.
  const dates = { isDate: true, min: 45658, max: 46022 }
  assert.equal(shouldAdoptHydratedDraft(true, { low: '2025-03-01', high: '' }, { low: '3/1/2025', high: '2025-12-31' }, dates), true)
  assert.equal(shouldAdoptHydratedDraft(false, { low: '1', high: '2' }, { low: '', high: '' }, range), true)
})

test('filters-pane draft identity is the editor state, not the truncated summary', () => {
  const jan: FilterEditorState = {
    mode: 'between', dataType: 'dateTime', isMeasure: false, values: [],
    valuesTruncated: false, inverted: false, advanced: null,
    between: { lower: '2024-01-01', upper: '2024-01-31' }, relative: null,
  }
  const jun: FilterEditorState = { ...jan, between: { lower: '2025-06-01', upper: '2025-06-30' } }
  assert.equal(draftIsCurrent({ baseSummary: draftBaseKey(jan) }, draftBaseKey(jan)), true)
  assert.equal(draftIsCurrent({ baseSummary: draftBaseKey(jan) }, draftBaseKey(jun)), false)
  const pane = src('../src/components/panes/FiltersPane.svelte')
  assert.ok(pane.includes('draftBaseKey(f.editor)'))
  assert.ok(!pane.includes('baseSummary: f.summary'))
})

test('animated: morph suppression persists, replay arms on exit, resize never replays entrance', () => {
  const av = src('../src/components/AnimatedVisual.svelte')
  // No timer removal: that restarted CSS fade/pop/grow after morph.
  assert.ok(!/morphTimer = setTimeout\(\(\) => root\.classList\.remove\('morphing'\)/.test(av))
  assert.ok(av.includes("if (!filterOnly && !resizeOnly) host?.classList.remove('morphing')"))
  // Scroll replay armed only by an observed exit.
  assert.ok(av.includes('let armed = false'))
  // Resize morphs or does nothing; no entrance/count-up fall-through.
  assert.ok(av.includes('playMorph(host, prevBoxes, true)'))
  assert.ok(!av.includes('resizeOnly && sameChart && playMorph'))
  // Cross-visual reuse resets animated state.
  assert.ok(av.includes('centreShown = null'))
  assert.ok(av.includes('dataCache = null'))
})

test('viewer first-frame guess mirrors card chrome at any zoom', () => {
  const dv = src('../src/components/views/DashboardView.svelte')
  assert.ok(dv.includes('v.position.width * scale - 24 * scale - 2'))
  assert.ok(dv.includes('v.position.height * scale - 20 * scale - 2'))
  assert.ok(dv.includes('min: it.range.min, max: it.range.max'))
})
