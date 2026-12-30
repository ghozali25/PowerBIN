import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  advancedOperators,
  cardEditable,
  checklistValues,
  draftError,
  draftFromEditor,
  draftIsCurrent,
  draftPayload,
  filterDraftKey,
  filterModes,
  parseColumnRef,
  toggleValue,
  type FilterEditorState,
} from '../src/lib/filterEditor.ts'

// Round 16 area B: Filters pane cards were read-only where it matters.
// The editor was gated on the authoring `canEdit`, which is false in
// the live reading (view) mode — and view mode rendered no Filters
// pane at all. Cards whose condition was not a plain IN list (range,
// advanced, relative) got a "change it on the slicer" note, and the
// categorical editor was seeded by parsing the truncated summary
// (12 values), silently dropping the rest on Apply. Drafts were keyed
// by scope+name, so a same-named card on another page/visual inherited
// the draft. These tests pin the editor state machine and the wiring
// for both authoring and view mode.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const editor = (patch: Partial<FilterEditorState>): FilterEditorState => ({
  mode: 'categorical',
  dataType: 'string',
  isMeasure: false,
  values: [],
  valuesTruncated: false,
  inverted: false,
  advanced: null,
  between: null,
  relative: null,
  ...patch,
})

test('modes follow the field type, as in Power BI', () => {
  assert.deepEqual(filterModes(editor({ dataType: 'string' })), ['categorical', 'advanced'])
  assert.deepEqual(filterModes(editor({ dataType: 'boolean' })), ['categorical', 'advanced'])
  assert.deepEqual(filterModes(editor({ dataType: 'double' })), ['categorical', 'advanced', 'between'])
  assert.deepEqual(filterModes(editor({ dataType: 'dateTime' })), [
    'categorical',
    'advanced',
    'between',
    'relative',
  ])
  // A measure filters by value: no Basic checklist.
  assert.deepEqual(filterModes(editor({ dataType: 'double', isMeasure: true })), ['advanced', 'between'])
})

test('advanced operators follow the field type', () => {
  const text = advancedOperators('string').map((o) => o.value)
  assert.ok(text.includes('contains') && text.includes('startsWith') && !text.includes('gt'))
  const date = advancedOperators('dateTime')
  assert.equal(date.find((o) => o.value === 'lt')?.label, 'is before')
  assert.equal(date.find((o) => o.value === 'gte')?.label, 'is on or after')
  const number = advancedOperators('int64').map((o) => o.value)
  assert.ok(number.includes('gte') && !number.includes('contains'))
  const bool = advancedOperators('boolean').map((o) => o.value)
  assert.deepEqual(bool, ['is', 'isNot', 'isBlank', 'isNotBlank'])
  assert.equal(advancedOperators('string').find((o) => o.value === 'isBlank')?.needsValue, false)
})

test('draft seeds from structured editor state, all values kept', () => {
  const values = Array.from({ length: 20 }, (_, i) => `V${i}`)
  const draft = draftFromEditor(editor({ values, inverted: true }))
  assert.deepEqual(draft.values, values)
  assert.equal(draft.inverted, true)
  assert.deepEqual(draftPayload(draft), { mode: 'categorical', values, inverted: true })

  const relative = draftFromEditor(
    editor({
      mode: 'relative',
      dataType: 'dateTime',
      relative: { anchor: 'last', duration: 3, period: 'calendarMonths', includeToday: true },
    }),
  )
  assert.equal(relative.mode, 'relative')
  assert.deepEqual(draftPayload(relative), {
    mode: 'relative',
    anchor: 'last',
    duration: 3,
    period: 'calendarMonths',
    includeToday: true,
  })

  const between = draftFromEditor(
    editor({ mode: 'between', dataType: 'dateTime', between: { lower: '2026-01-01', upper: '2026-01-31' } }),
  )
  assert.deepEqual(draftPayload(between), { mode: 'between', lower: '2026-01-01', upper: '2026-01-31' })
})

test('draft validation blocks empty ranges and partial categorical applies', () => {
  const between = draftFromEditor(editor({ mode: 'between', dataType: 'double' }))
  assert.match(draftError(between, editor({ dataType: 'double' })) ?? '', /both bounds/)
  assert.match(
    draftError({ ...between, lower: '20', upper: '10' }, editor({ dataType: 'double' })) ?? '',
    /lower bound is after/,
  )
  assert.equal(draftError({ ...between, lower: '10', upper: '20' }, editor({ dataType: 'double' })), null)

  const truncated = editor({ values: ['A'], valuesTruncated: true })
  assert.match(draftError(draftFromEditor(truncated), truncated) ?? '', /more values/)

  const advanced = draftFromEditor(editor({ mode: 'advanced' }))
  assert.match(draftError(advanced, editor({})) ?? '', /Enter a value/)
  assert.equal(draftError({ ...advanced, operator: 'isBlank' }, editor({})), null)
})

test('draft keys separate document, page, visual and scope', () => {
  const pageA = filterDraftKey('d1|Report|Page A|', 'page', 'Region')
  const pageB = filterDraftKey('d1|Report|Page B|', 'page', 'Region')
  const visual = filterDraftKey('d1|Report|Page A|chart1', 'visual', 'Region')
  const report = filterDraftKey('d1|Report|Page A|', 'report', 'Region')
  const otherDoc = filterDraftKey('d2|Report|Page A|', 'page', 'Region')
  assert.equal(new Set([pageA, pageB, visual, report, otherDoc]).size, 5)
  // A draft only survives while the card shows the same condition.
  assert.equal(draftIsCurrent({ baseSummary: 'Region IN {"West"}' }, 'Region IN {"West"}'), true)
  assert.equal(draftIsCurrent({ baseSummary: 'Region IN {"West"}' }, 'All values (no condition)'), false)
  assert.equal(draftIsCurrent(undefined, 'x'), false)
})

test('checklist keeps selected values the distinct list lacks, blank first', () => {
  assert.deepEqual(checklistValues(['West', 'East'], ['North', '(Blank)']), [
    '(Blank)',
    'East',
    'North',
    'West',
  ])
  assert.deepEqual(toggleValue(['West'], 'East', true), ['West', 'East'])
  assert.deepEqual(toggleValue(['West', 'East'], 'West', false), ['East'])
})

test('column refs parse for the distinct-values lookup', () => {
  assert.deepEqual(parseColumnRef('Sales[Region]'), { table: 'Sales', column: 'Region' })
  assert.deepEqual(parseColumnRef("'Web Sessions'[Device]"), { table: 'Web Sessions', column: 'Device' })
  assert.equal(parseColumnRef('[Total]'), null)
  assert.equal(parseColumnRef(null), null)
})

test('locked cards are authoring-only, other cards edit in view mode', () => {
  const base = { canEdit: false, canFilterEdit: true, locked: false, mode: 'categorical' }
  assert.equal(cardEditable(base), true, 'view mode edits unlocked cards')
  assert.equal(cardEditable({ ...base, locked: true }), false, 'locked in view mode')
  assert.equal(cardEditable({ ...base, locked: true, canEdit: true }), true, 'locked in authoring')
  assert.equal(cardEditable({ ...base, mode: 'other' }), false, 'Top N keeps its own editor')
  assert.equal(cardEditable({ ...base, canFilterEdit: false }), false)
})

test('pane is a shadcn multi-select dropdown with all four modes', () => {
  const pane = src('../src/components/panes/FiltersPane.svelte')
  assert.match(pane, /data-filter-dropdown/)
  assert.match(pane, /dropdown-trigger/)
  assert.match(pane, /aria-multiselectable="true"/)
  assert.match(pane, /dropdown-checkbox/)
  assert.match(pane, /Select all/)
  for (const mode of ['categorical', 'advanced', 'between', 'relative']) {
    assert.match(pane, new RegExp(`draft\\.mode === '${mode}'`), `${mode} editor rendered`)
  }
  // The old read-only escape hatch and summary parsing are gone.
  assert.doesNotMatch(pane, /change it on the slicer/)
  assert.doesNotMatch(pane, /filterCardValues/)
})

test('view mode has no Filters pane, authoring keeps its own', () => {
  const app = src('../src/App.svelte')
  assert.match(app, /canFilterEdit = \$derived\(backend\.hasBackend && localModel && doc !== null\)/)
  // King r25: view mode filters only through slicer visuals.
  assert.ok(!app.includes('{#if doc && viewMode'), 'no view-mode Filters pane')
  // The editor surface passes the wider gate and a document key.
  assert.equal((app.match(/\{canFilterEdit\}/g) ?? []).length, 1)
  assert.equal((app.match(/docKey=\{/g) ?? []).length, 1)
  // Handler captures the document before awaiting, so a late completion
  // cannot repaint/status into the document opened meanwhile.
  assert.match(app, /if \(docId !== doc\?\.summary\.docId\) return/)
})

