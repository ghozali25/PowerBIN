import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { pagePositionLabel, readingPages } from '../src/lib/dashboard.ts'
import { previewRows } from '../src/lib/getData.ts'
import { ToastGate, afterPaint } from '../src/lib/paint.ts'

// Round 16 area C: repaint/toast sequencing, Excel preview row count,
// page index label.
// - A success toast fired in the same task as its state change painted
//   before the UI it announced (SweetAlert inserts synchronously, Svelte
//   commits in a microtask, the canvas repaints a frame later); the
//   import/CSV/refresh/view-as toasts also fired before the async reload
//   that puts the new data on screen.
// - The Excel preview promised 217 rows for a sheet that loaded 216:
//   the sheet row hint was the dimension end row, header included, while
//   a defined table's hint already excluded its header.
// - The status bar counted hidden pages ("Page 3 of 5") while the
//   reading-view tabs list only visible pages, so the number disagreed
//   with the tab order on screen.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

/** A manually pumped animation frame: callbacks run only when pumped,
 *  and a callback scheduled during a pump waits for the next pump —
 *  one pump is one frame (commit, then paint). */
function framePump() {
  let queue: (() => void)[] = []
  return {
    frame: (cb: () => void) => queue.push(cb),
    pump: () => {
      const due = queue
      queue = []
      for (const cb of due) cb()
    },
    pending: () => queue.length,
  }
}

const flushMicrotasks = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

test('afterPaint resolves only after a painted frame, not the commit frame', async () => {
  const pump = framePump()
  let painted = false
  const done = afterPaint(pump.frame).then(() => (painted = true))
  pump.pump() // frame callback: runs before this frame paints
  await flushMicrotasks()
  assert.equal(painted, false, 'not resolved in the frame that still has to paint')
  pump.pump() // next frame: the previous one is on screen
  await done
  assert.equal(painted, true)
})

test('ToastGate shows nothing before commit + paint, and keeps raise order', async () => {
  const pump = framePump()
  const shown: string[] = []
  const gate = new ToastGate(() => Promise.resolve(), pump.frame)
  gate.show(() => shown.push('success'))
  gate.show(() => shown.push('error after it'))
  await flushMicrotasks()
  assert.deepEqual(shown, [], 'no toast in the task that raised it')
  pump.pump()
  await flushMicrotasks()
  assert.deepEqual(shown, [], 'still nothing before the paint')
  pump.pump()
  await flushMicrotasks()
  assert.deepEqual(shown, ['success'], 'first toast after the painted frame')
  pump.pump()
  await flushMicrotasks()
  pump.pump()
  await flushMicrotasks()
  assert.deepEqual(shown, ['success', 'error after it'], 'order preserved, none overwritten')
})

test('ToastGate still shows the toast when the commit wait fails', async () => {
  const pump = framePump()
  const shown: string[] = []
  const gate = new ToastGate(() => Promise.reject(new Error('tick failed')), pump.frame)
  gate.show(() => shown.push('shown anyway'))
  await flushMicrotasks()
  assert.deepEqual(shown, ['shown anyway'])
})

test('App toasts go through the paint gate; data toasts wait for the reload', () => {
  const app = src('../src/App.svelte')
  assert.match(app, /const toastGate = new ToastGate\(\(\) => tick\(\)\)/)
  assert.match(app, /toastGate\.show\(\(\) => swalToast\(kind, message\)\)/)
  assert.equal(app.match(/swalToast\(/g)?.length, 1, 'no direct swalToast bypassing the gate')
  // Import: toast after afterEdit(), not before the state/reload.
  const imported = app.slice(app.indexOf('async function spreadsheetImported'))
  assert.ok(
    imported.indexOf('await settleStatus(`Imported') >= 0 && imported.indexOf('await settleStatus(`Imported') < imported.indexOf("toast('info', `Imported"),
    'import toast after the reload',
  )
  // CSV load and view-as: toast chained after dataChanged().
  assert.match(app, /void settleStatus\(message, \(\) => dataChanged\(\)\)\.then\(\(\) => toast\(kind, text\)\)/)
  assert.match(app, /void settleStatus\(message, \(\) => dataChanged\(\)\)\.then\(\(\) => toast\('info', message\)\)/)
  // Refresh: the done toast is captured, then fired after dataChanged().
  const refresh = app.slice(app.indexOf('async function startRefresh'))
  assert.ok(
    refresh.indexOf('await dataChanged()') < refresh.indexOf("if (doneToast) toast('info', doneToast)"),
    'refresh toast after dataChanged',
  )
})

test('Excel preview rows match loaded rows, header excluded', () => {
  // Backend hint for a sheet ending at row 217 is 216 data rows.
  assert.equal(previewRows({ kind: 'sheet', rowCountHint: 216 }, true), 216)
  // Headers off: the header row loads as data, so the promise is 217.
  assert.equal(previewRows({ kind: 'sheet', rowCountHint: 216 }, false), 217)
  // A defined table always excludes header/totals, toggle or not.
  assert.equal(previewRows({ kind: 'table', rowCountHint: 216 }, true), 216)
  assert.equal(previewRows({ kind: 'table', rowCountHint: 216 }, false), 216)
  assert.equal(previewRows({ kind: 'sheet', rowCountHint: null }, true), null)
  assert.equal(previewRows({ kind: 'sheet' }, true), null)
  // The dialog renders the adjusted count, not the raw hint.
  const dialog = src('../src/components/GetDataDialog.svelte')
  assert.match(dialog, /previewRows\(entry, useHeaders\)/)
  assert.doesNotMatch(dialog, /\$\{entry\.rowCountHint\} rows/)
  // The backend hint itself excludes the header (dimension + scan paths).
  const xlsx = src('../../crates/pbi-m/src/xlsx.rs')
  assert.match(xlsx, /parsed\.end_row\.saturating_sub\(1\)/)
  assert.match(xlsx, /max_row\.saturating_sub\(1\)/)
})

test('page label is 1-based over the tab list, hidden pages excluded', () => {
  const pages = [
    { id: 1, hidden: false },
    { id: 2, hidden: true },
    { id: 3, hidden: false },
    { id: 4, hidden: false },
  ]
  // Editing: tabs list every page.
  assert.equal(pagePositionLabel(pages, 1), 'Page 1 of 4')
  assert.equal(pagePositionLabel(pages, 3), 'Page 3 of 4')
  // Reading: tabs list visible pages only — the second tab is page 2,
  // not page 3 as the old all-pages count claimed.
  const tabs = readingPages(pages)
  assert.equal(pagePositionLabel(tabs, 3), 'Page 2 of 3')
  assert.equal(pagePositionLabel(tabs, 4), 'Page 3 of 3')
  // A hidden drillthrough page has no tab position: no invented number.
  assert.equal(pagePositionLabel(tabs, 2), null)
  assert.equal(pagePositionLabel(tabs, null), null)
  assert.equal(pagePositionLabel([], 1), null)
  // One tab list feeds both the tabs and the status label.
  const app = src('../src/App.svelte')
  assert.match(app, /const tabPages = \$derived\(report \? \(viewMode \? readingPages\(report\.pages\) : report\.pages\) : \[\]\)/)
  assert.match(app, /pagePositionLabel\(tabPages, page\.id\)/)
  assert.match(app, /pages=\{tabPages\}/)
})
