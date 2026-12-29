import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { facingEntries, globeChromeLayout } from '../src/lib/geo.ts'
import { chartData, renderAnimated } from '../src/lib/animated.ts'

// Facing-viewer panel 1:1 with the PowerBA catalog globe
// (globeFacingPanel + IMG_5708), plain names instead of codes:
// always open, 172px wide capped at 56%, max four rows nearest
// the centre with the top row highlighted, no chip/close/count/
// scroll, exact styling. Editor and view share AnimatedVisual,
// so the SVG panel and the React island panel must agree and
// neither may carry a toggle.

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8')

test('react panel: exact PowerBA styling, no chip/close/count/scroll', () => {
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  const panel = groupC.slice(
    groupC.indexOf('function GlobeFacingPanel'),
    groupC.indexOf('/** Report this island'))
  for (const needle of [
    'width: 172, maxWidth: "56%"',
    'background: "rgba(255,255,255,.94)"',
    'border: "1px solid #d7e1ea", borderRadius: 10',
    'padding: "7px 8px", boxShadow: "0 8px 22px rgba(16,24,40,.16)"',
    'fontWeight: 700, fontSize: 10',
    'textTransform: "uppercase", color: "#64748b", marginBottom: 4',
    'padding: "3px 5px", border: 0, borderRadius: 6',
    'i === 0 ? "rgba(17,141,255,.12)"',
    'opacity: i === 0 ? 1 : 0.85',
    'fontSize: 11, color: "#173f5f"',
    'right: 8, bottom: 8, zIndex: 6',
    '>Facing viewer</div>',
    '{r.label} :',
  ]) assert.ok(panel.includes(needle), `panel styling: ${needle}`)
  for (const banned of [
    'openTouched', 'setOpen', 'Hide facing viewer', 'overflowY',
    'panel.rows.length', 'aria-label="Hide',
  ]) assert.ok(!panel.includes(banned), `no chip/close/count/scroll: ${banned}`)
  // Auto-rotate and the bullet/gradient legends are untouched.
  assert.equal(groupC.match(/autoRotate=\{glow \? 4 : 3\}/g)?.length, 2,
    'auto-rotate on both globes')
  assert.ok(groupC.includes('darker = more'), 'gradient legend kept')
  assert.ok(groupC.includes('data-legend-index={r.sourceIndex ?? r.index}'),
    'bullet place legend kept')
})

test('animated visual: no facing toggle on editor or view surface', () => {
  const visual = read('../src/components/AnimatedVisual.svelte')
  for (const banned of ['facingOpen', 'facing-toggle', 'facing-closed'])
    assert.ok(!visual.includes(banned), `toggle gone: ${banned}`)
})

test('facing rows: nearest centre first, capped at four', () => {
  const entries = [
    { key: 'BHR', label: 'Bahrain', value: 83.4e9, coordinates: [50.6, 26.1] as [number, number] },
    { key: 'ARE', label: 'United Arab Emirates', value: 26.2e9, coordinates: [53.8, 24.2] as [number, number] },
    { key: 'KWT', label: 'Kuwait', value: 31.4e9, coordinates: [47.5, 29.3] as [number, number] },
    { key: 'OMN', label: 'Oman', value: 7.8e9, coordinates: [55.9, 21.5] as [number, number] },
    { key: 'QAT', label: 'Qatar', value: 9e9, coordinates: [51.2, 25.3] as [number, number] },
    { key: 'SAU', label: 'Saudi Arabia', value: 40e9, coordinates: [45, 24] as [number, number] },
  ]
  const rows = facingEntries(entries, [50, 26], 90)
  assert.equal(rows.length, 4, 'max four rows')
  assert.equal(rows[0].label, 'Bahrain', 'nearest centre on top')
  assert.ok(rows.every((r) => !/^[A-Z]{3}$/.test(r.label)), 'plain names')
  const layout = globeChromeLayout(360, 240)
  assert.equal(layout.mode, 'panel')
  assert.equal(layout.panelWidth, 172)
  assert.equal(globeChromeLayout(200, 240).panelWidth, 112, '56% cap')
})

test('svg panel: 172px, four plain-name rows, compact values, legend kept', () => {
  const csv = 'Country,Sales\nBahrain,83400000000\nUnited Arab Emirates,26200000000\n'
    + 'Kuwait,31400000000\nOman,7800000000\nQatar,9000000000\nSaudi Arabia,40000000000\n'
  const svg = renderAnimated('globe', chartData(csv),
    { width: 360, height: 240, title: 'Sales' })
  const panel = svg.slice(svg.indexOf('data-facing-panel'))
  const box = panel.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)
  assert.ok(box, 'panel drawn')
  assert.equal(Number(box[3]), 172, 'panel width 172')
  assert.equal(Number(box[4]), 30 + 4 * 21, 'title + four rows')
  assert.ok(panel.includes('FACING VIEWER'), 'title')
  assert.ok(!/\+\d+ more/.test(panel), 'no +N more count')
  assert.ok(panel.includes('Bahrain :'), 'plain name, not BHR')
  assert.ok(!panel.includes('BHR'), 'no country code')
  assert.ok(panel.includes('83.4bn'), 'compact value')
  assert.ok(panel.includes('rgba(17,141,255,.12)'), 'top row highlight')
  assert.ok(panel.includes('opacity=".85"'), 'non-top rows dimmed')
  assert.ok(panel.includes('fill="#64748b"'), 'title colour')
  assert.ok(panel.includes('fill="#173f5f"'), 'row colour')
  assert.ok(panel.includes('stroke="#d7e1ea"'), 'border colour')
  const rowTexts = panel.match(/font-size:11px;font-weight:(700|600)/g) ?? []
  assert.equal(rowTexts.length, 8, 'four label + four value texts')
  assert.ok(svg.includes('darker = more'), 'gradient legend kept')
  // Narrow card: 56% cap.
  const narrow = renderAnimated('globe', chartData(csv),
    { width: 200, height: 240, title: 'Sales' })
  const nbox = narrow.match(/data-facing-panel="1" pointer-events="none"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/)
  assert.ok(nbox, 'narrow panel drawn')
  assert.equal(Math.round(Number(nbox[3])), 112, 'panel capped at 56% of 200')
})
