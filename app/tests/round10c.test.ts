import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chartData,
  convertPage,
  getStyle,
  legendLayout,
  renderAnimated,
  setStyle,
  setStyleScope,
  styleChangeAffects,
  styleKey,
} from '../src/lib/animated.ts'
import { applyWebRecent, dedupeRecent, recentIdentity } from '../src/lib/recentFiles.ts'

// (1) Visual identity: a style picked in one document painted another
// document's visual when report/page/visual names matched (re-upload,
// template copy, another Untitled), and joined keys collided across
// name splits. Styles are scoped to the document and keyed by tuple.
const store = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
}
// A legacy (pre-scope) entry: ambiguous once a document scope is known.
store.set('powerbin-style-v1', JSON.stringify({
  'Report::Page 1::v1': { mode: 'animated', chart: 'radar', effect: null, gaugeVariant: null },
}))

test('style identity: legacy entry is not read under a document scope', () => {
  setStyleScope('/uploads/FMCG.pbix')
  assert.equal(getStyle('Report', 'Page 1', 'v1').chart, null, 'other document style does not leak in')
  setStyleScope(null)
  assert.equal(getStyle('Report', 'Page 1', 'v1').chart, 'radar', 'no scope: legacy record still readable')
})

test('style identity: same names in two documents keep separate styles', () => {
  const line = { mode: 'animated' as const, chart: 'line', effect: null, gaugeVariant: null, design: null, theme: null }
  try {
    setStyleScope('/uploads/FMCG.pbix')
    setStyle('Report', 'Page 1', 'v1', line)
    setStyleScope('/uploads/Other.pbix')
    assert.equal(getStyle('Report', 'Page 1', 'v1').chart, null, 'second document starts from its own default')
    setStyle('Report', 'Page 1', 'v1', { ...line, chart: 'bar' })
    setStyleScope('/uploads/FMCG.pbix')
    assert.equal(getStyle('Report', 'Page 1', 'v1').chart, 'line', 'first document style intact')
    // A scope change notifies every visual to re-read under the new doc.
    assert.equal(styleChangeAffects(styleKey('Report', 'Page 1', 'v1'), 'Report', 'Page 1', 'v1'), true)
    assert.equal(styleChangeAffects(styleKey('Report', 'Page 1', 'v1'), 'Report', 'Page 1', 'v2'), false)
  } finally {
    setStyleScope(null)
  }
})

test('style identity: separator in a name cannot collide or cross-delete', () => {
  const line = { mode: 'animated' as const, chart: 'line', effect: null, gaugeVariant: null, design: null, theme: null }
  try {
    setStyleScope('/uploads/FMCG.pbix')
    assert.notEqual(styleKey('A::B', 'C', 'v1'), styleKey('A', 'B::C', 'v1'))
    setStyle('A::B', 'C', 'v1', line)
    assert.equal(getStyle('A', 'B::C', 'v1').chart, null, 'different split, different visual')
    setStyle('R', 'Sales', 'v1', line)
    setStyle('R', 'Sales::East', 'v1', { ...line, chart: 'bar' })
    convertPage('R', 'Sales', 'fidelity')
    assert.equal(getStyle('R', 'Sales', 'v1').mode, 'fidelity', 'converted page reverts')
    assert.equal(getStyle('R', 'Sales::East', 'v1').chart, 'bar', 'sibling page style survives convert')
  } finally {
    setStyleScope(null)
  }
})

// (2) Donut label truncation: fixed 3 legend columns ellipsised long
// categories even on wide cards; columns now drop until entries fit.
const donutData = chartData(
  'Category,Sales\nBeverages and Snacks,1200\nPersonal Care Products,900\nHousehold Cleaning,700\nFrozen Food Items,500\n',
)
const legendTexts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1]).filter(Boolean)

test('donut legend: long categories read whole at editor and dashboard sizes', () => {
  for (const [w, h] of [[520, 320], [420, 300], [340, 260], [300, 240], [223, 244]] as const) {
    const texts = legendTexts(renderAnimated('pie', donutData, { width: w, height: h, design: 'Donut', title: 'Sales by Category' }))
    assert.ok(texts.includes('Beverages and Snacks 1.2K · 36.4%'), `${w}x${h}: ${texts.join(' | ')}`)
    assert.ok(texts.includes('Personal Care Products 900 · 27.3%'), `${w}x${h}`)
    assert.ok(!texts.some((t) => t.includes('…')), `${w}x${h}: no ellipsis`)
  }
  // Short labels keep the dense 3-column layout (hover geometry stable).
  assert.deepEqual(legendLayout(['Jan', 'Feb', 'Mar'], 420), { perRow: 3, rows: 1, fontSize: 10 })
  assert.equal(legendLayout(['Beverages and Snacks', 'Personal Care Products'], 420).perRow, 2)
  assert.equal(legendLayout(['Beverages and Snacks', 'Personal Care Products'], 300).perRow, 1)
})

test('donut side legend and centre label: category and measure read whole', () => {
  // Short visual: side legend drops value/share before the category.
  const side = legendTexts(renderAnimated('pie', donutData, { width: 280, height: 150, design: 'Donut', title: 'Sales' }))
  assert.ok(side.includes('Personal Care Products'), side.join(' | '))
  assert.ok(!side.some((t) => t.includes('…')), side.join(' | '))
  // Long measure name in the hole shrinks instead of ellipsising.
  const centre = legendTexts(renderAnimated('pie',
    chartData('Category,Total Sales Revenue Amount\nAlpha,10\nBeta,20\n'),
    { width: 300, height: 260, design: 'Donut' }))
  assert.ok(centre.includes('Total Sales Revenue Amount'), centre.join(' | '))
})

// (3) Recent duplicates: each web upload gets a fresh timestamped
// storage path, so path dedupe stacked identical Recent rows.
test('recent: re-uploading one file keeps one entry, newest path wins', () => {
  let list = applyWebRecent([], 'addRecentFile', '/srv/uploads/1735689600000-FMCG.pbix', 1000)
  list = applyWebRecent(list, 'addRecentFile', '/srv/uploads/1735776000000-FMCG.pbix', 2000)
  list = applyWebRecent(list, 'addRecentFile', '/srv/uploads/1735862400000-fmcg.PBIX', 3000)
  assert.equal(list.length, 1)
  assert.equal(list[0].path, '/srv/uploads/1735862400000-fmcg.PBIX')
  assert.equal(list[0].openedAtMs, 3000)
  const other = applyWebRecent(list, 'addRecentFile', '/srv/uploads/1735862400001-Other.pbix', 4000)
  assert.deepEqual(other.map((r) => r.fileName), ['Other.pbix', 'fmcg.PBIX'])
})

test('recent: stored duplicates collapse on read and remove clears the identity', () => {
  const stored = [
    { path: '/srv/uploads/1735776000000-FMCG.pbix', fileName: '1735776000000-FMCG.pbix', exists: true, openedAtMs: 2000 },
    { path: '/srv/uploads/1735689600000-FMCG.pbix', fileName: 'FMCG.pbix', exists: true, openedAtMs: 1000 },
    { path: '/srv/uploads/1735689600001-Other.pbix', fileName: 'Other.pbix', exists: true, openedAtMs: 900 },
  ]
  const read = applyWebRecent(stored, 'recentFiles', null, 3000)
  assert.deepEqual(read.map((r) => r.fileName), ['FMCG.pbix', 'Other.pbix'])
  assert.equal(dedupeRecent(stored).length, 2)
  assert.equal(recentIdentity('/srv/uploads/1735776000000-FMCG.pbix'), 'fmcg.pbix')
  const removed = applyWebRecent(stored, 'removeRecentFile', '/srv/uploads/1735689600000-FMCG.pbix', 3000)
  assert.deepEqual(removed.map((r) => r.fileName), ['Other.pbix'], 'no duplicate resurrects')
  assert.deepEqual(applyWebRecent(stored, 'removeRecentFile', null, 3000), [])
})
