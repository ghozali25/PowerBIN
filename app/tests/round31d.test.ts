import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  dismissRecoveryNote,
  sourceRecoveryNote,
  visibleRecoveryNote,
} from '../src/lib/openLoad.ts'

// Round 31 slice D: the PBIP recovery banner's dismiss was a single
// slot keyed by path alone. Dismissing document B forgot document A
// (its banner came back), and a changed note for the same path —
// cache lost, so "store the rows" becomes "no saved rows", or a table
// newly unrunnable — stayed hidden behind the old dismissal. The note
// also quoted only the first table's reason for every table.

const SALES = { name: 'Sales', reason: "PowerBIN does not evaluate 'File.Contents'." }
const ORDERS = { name: 'Orders', reason: "partition 'Orders' is not an import partition" }
const CACHE = { entry: 'Mini.SemanticModel/.pbi/cache.abf' }

function summary(path: string, cache: unknown, tables = [SALES]) {
  return { path, format: 'pbip', cache, unrunnableTables: tables }
}

test('dismissed banner stays hidden for the same document, shows for another', () => {
  const a = summary('/data/a/Mini.pbip', CACHE)
  const b = summary('/data/b/Mini.pbip', CACHE)
  let dismissed = dismissRecoveryNote(new Set(), a.path, visibleRecoveryNote(a, new Set())!)
  assert.equal(visibleRecoveryNote(a, dismissed), null, 'same document stays dismissed')
  assert.ok(visibleRecoveryNote(b, dismissed), 'another document shows its own note')
  // Dismissing B must not resurrect A (the single-slot bug).
  dismissed = dismissRecoveryNote(dismissed, b.path, visibleRecoveryNote(b, dismissed)!)
  assert.equal(visibleRecoveryNote(a, dismissed), null, 'A still dismissed after B')
  assert.equal(visibleRecoveryNote(b, dismissed), null, 'B dismissed')
})

test('a changed remedy for the same document shows again', () => {
  const path = '/data/a/Mini.pbip'
  const migrate = summary(path, CACHE)
  const dismissed = dismissRecoveryNote(new Set(), path, visibleRecoveryNote(migrate, new Set())!)
  assert.equal(visibleRecoveryNote(migrate, dismissed), null)
  // Cache lost: the remedy changes from migrate to missing.
  const missing = summary(path, null)
  assert.equal(visibleRecoveryNote(missing, dismissed)?.kind, 'missing')
  // A table newly unrunnable is not covered by the old dismissal.
  const grown = summary(path, CACHE, [SALES, ORDERS])
  assert.deepEqual(
    visibleRecoveryNote(grown, dismissed)?.tables.map((t) => t.name),
    ['Sales', 'Orders'],
  )
  // Same tables, different reason (query edited): shows again.
  const changed = summary(path, CACHE, [{ name: 'Sales', reason: 'the table is bound to a remote model' }])
  assert.ok(visibleRecoveryNote(changed, dismissed))
})

test('remedy text matches cache presence', () => {
  const migrate = sourceRecoveryNote(summary('/x.pbip', CACHE))
  assert.equal(migrate?.kind, 'migrate')
  assert.match(migrate?.body ?? '', /Store the loaded rows in the project/)
  assert.doesNotMatch(migrate?.body ?? '', /no local data cache/)
  const missing = sourceRecoveryNote(summary('/x.pbip', null))
  assert.equal(missing?.kind, 'missing')
  assert.match(missing?.body ?? '', /no local data cache/)
  assert.match(missing?.body ?? '', /original PBIX.*Save as project/)
  assert.doesNotMatch(missing?.body ?? '', /Store the loaded rows/)
})

test('every unrunnable table gets its own reason, named once', () => {
  const note = sourceRecoveryNote(summary('/x.pbip', null, [SALES, ORDERS, { ...SALES }]))
  assert.deepEqual(note?.tables.map((t) => t.name), ['Sales', 'Orders'])
  assert.match(note?.title ?? '', /'Sales', 'Orders'/)
  assert.match(note?.body ?? '', /'Sales': PowerBIN does not evaluate 'File\.Contents'\./)
  assert.match(note?.body ?? '', /'Orders': partition 'Orders' is not an import partition/)
})

test('runnable or data-carrying documents get no banner to dismiss', () => {
  assert.equal(visibleRecoveryNote(summary('/x.pbip', null, []), new Set()), null)
  assert.equal(
    visibleRecoveryNote({ path: '/x.pbix', format: 'pbix', cache: null, unrunnableTables: [SALES] }, new Set()),
    null,
  )
})

test('app dismisses through the per-document note set', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('visibleRecoveryNote(doc.summary, recoveryDismissed)'), 'derived from the set')
  assert.ok(
    app.includes('recoveryDismissed = dismissRecoveryNote(recoveryDismissed, doc.summary.path, note)'),
    'close button adds this note, keeping others',
  )
  assert.ok(!app.includes('recoveryDismissedFor'), 'single-slot dismiss is gone')
})
