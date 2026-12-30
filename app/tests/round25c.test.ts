import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, donutShareText, hoverPoints, renderAnimated } from '../src/lib/animated.ts'
import { formatPreviewCell, previewStatusText } from '../src/lib/powerQuery.ts'

// Round 25 slice C: Power Query footer + donut.
// PQ: no persistent footer (Close & Apply at the bottom of the
// scrolling steps rail, row count in the toolbar / inside the grid
// scroll), M preview status strip on top with a truncated count
// stated as the total. Donut: negative/zero categories vanished in
// the bklit island, shares divided by a signed grand total (2000%),
// all-zero fabricated equal slices, 30-category legend capped at 12,
// Exploded/Pattern/Labels were plain solid pie in the SVG fallback.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])
const NEG = 'Cat,Val\nA,100\nB,-40\nC,60\nD,0\n'

test('donut share is signed, guarded against a signed grand total, tiny reads <0.1%', () => {
  assert.equal(donutShareText(-40, [100, -40, 60, 0], 120), '-20.0%')
  assert.equal(donutShareText(100, [100, -40, 60, 0], -5), '50.0%')
  assert.equal(donutShareText(100, [100, 60], 0), '62.5%')
  // Distinct-count: positive grand total, no negative slice.
  assert.equal(donutShareText(50, [50, 50], 80), '62.5%')
  assert.equal(donutShareText(1, [100000, 1]), '<0.1%')
  assert.equal(donutShareText(-1, [100000, -1]), '-<0.1%')
  assert.equal(donutShareText(0, [0, 0]), '')
  const d = chartData(NEG)
  d.totals = [-5]
  const shown = texts(renderAnimated('pie', d, { width: 520, height: 360, title: null, design: 'Donut' }))
  assert.ok(shown.includes('A 100 · 50.0%'), shown.join('|'))
  assert.ok(shown.includes('B -40 · -20.0%'), shown.join('|'))
  assert.ok(!shown.some((t) => /2000|1200|800\.0%/.test(t)))
  const hover = hoverPoints('pie', chartData(NEG), { design: 'Donut', width: 520, height: 360, title: null })
  assert.equal(hover.find((p) => p.label === 'B')?.rows.at(-1)?.value, '-20.0%')
  assert.ok((hover.find((p) => p.label === 'B')?.share ?? 0) < 0)
})

test('all-zero donut is one grey ring, no fabricated equal slices', () => {
  const svg = renderAnimated('pie', chartData('Cat,Val\nA,0\nB,0\nC,0\n'),
    { width: 520, height: 360, title: null, design: 'Donut' })
  assert.equal([...svg.matchAll(/class="pop datum"/g)].length, 0)
  assert.ok(svg.includes('#d4d4d8'))
  assert.ok(texts(svg).includes('0'))
  // Zero category beside real slices keeps its legend row.
  const mixed = renderAnimated('pie', chartData(NEG), { width: 520, height: 360, title: null, design: 'Donut' })
  assert.ok(texts(mixed).some((t) => t.startsWith('D 0')))
})

test('30-category donut legend shows every category, no +N more', () => {
  const csv = 'Cat,Val\n' + Array.from({ length: 30 }, (_, i) => `Category ${i + 1},${100 - i}`).join('\n')
  for (const [w, h] of [[520, 360], [279, 292], [900, 500]] as const) {
    const svg = renderAnimated('pie', chartData(csv), { width: w, height: h, title: null, design: 'Donut' })
    assert.equal([...svg.matchAll(/data-legend-label=/g)].length, 30, `${w}x${h}`)
    assert.ok(!/\+\d+ more/.test(svg), `${w}x${h}`)
  }
})

test('Exploded offsets, Pattern hatches, Labels prints slice shares in SVG fallback', () => {
  const csv = 'Cat,Val\nA,100\nB,60\nC,40\n'
  const exploded = renderAnimated('pie', chartData(csv), { width: 520, height: 360, title: null, design: 'Exploded' })
  assert.ok(/transform="translate\(/.test(exploded))
  const pattern = renderAnimated('pie', chartData(csv), { width: 520, height: 360, title: null, design: 'Pattern' })
  assert.ok(pattern.includes('pie-pat-0') && pattern.includes('url(#'))
  const labels = renderAnimated('pie', chartData(csv), { width: 520, height: 360, title: null, design: 'Labels' })
  assert.ok(texts(labels).includes('50.0%'))
})

test('bklit pie keeps negative/zero/blank categories, selection by sourceIndex, centre format', () => {
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(!groupB.includes('.filter((r) => r[1] > 0)\n    : null;\n  // Largest first'))
  assert.ok(groupB.includes('rawValue: value'))
  assert.ok(groupB.includes('label.trim() || "(Blank)"'))
  assert.ok(groupB.includes('x.sourceIndex === idx'))
  assert.ok(groupB.includes('formatValue={d.formatValue ? fmt : undefined}'))
  assert.ok(groupB.includes('magTotal <= 0'))
  const flow = src('../src/bklit/bklit-src/charts/chart-stat-flow.tsx')
  assert.ok(flow.includes('formatValue(countedValue)'))
})

test('preview footer text: truncated unknown total, grammar, errors on every kind', () => {
  const base = { resultKind: 'table', rows: Array(100), columns: [{ name: 'a' }], truncated: true, totalRows: null, cellErrors: [{}, {}], loadedRows: true } as never
  assert.equal(previewStatusText(base), 'Loaded rows · Showing first 100 rows × 1 col · 2 cell errors')
  assert.equal(
    previewStatusText({ ...(base as object), totalRows: 5000 } as never),
    'Loaded rows · Showing 100 of 5000 rows × 1 col · 2 cell errors')
  assert.equal(
    previewStatusText({ ...(base as object), totalRows: 50 } as never),
    'Loaded rows · Showing first 100 rows × 1 col · 2 cell errors')
  assert.match(previewStatusText({ resultKind: 'list', items: [1], truncated: true, cellErrors: [{}], loadedRows: true } as never),
    /Loaded rows · Showing first 1 item · 1 cell error/)
  assert.match(previewStatusText({ resultKind: 'scalar', cellErrors: [{}] } as never), /Scalar value · 1 cell error/)
})

test('formatPreviewCell never throws on circular/bigint, blanks NaN', () => {
  const circular: Record<string, unknown> = {}
  circular.self = circular
  assert.equal(formatPreviewCell(circular), '')
  assert.equal(formatPreviewCell(10n), '10')
  assert.equal(formatPreviewCell(Number.NaN), '')
  assert.equal(formatPreviewCell(Number.POSITIVE_INFINITY), '')
  assert.equal(formatPreviewCell(true), 'TRUE')
})

test('Power Query dialog has a persistent footer; M preview status is a footer', () => {
  const dlg = src('../src/components/PowerQueryDialog.svelte')
  assert.ok(dlg.includes('<footer>'))
  assert.ok(dlg.includes('showing first 100 rows'))
  assert.ok(dlg.includes('unapplied changes'))
  assert.ok(dlg.includes('class="saved"'))
  assert.ok(dlg.includes('class="row-num"'))
  assert.ok(!dlg.includes('apply wide'))
  const panel = src('../src/components/views/MPreviewPanel.svelte')
  assert.ok(panel.includes('<footer class="status-strip"'))
  assert.ok(panel.indexOf('<footer class="status-strip"') > panel.indexOf('grid-scroll'))
})
