import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { crossSelectionForPoints } from '../src/lib/dashboard.ts'
import { syncPointSelection } from '../src/lib/canvasEdit.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 28 slice F: Ctrl cross-filter verified end-to-end in a local
// browser (real mouse, view + editor). View multi-select / clear /
// highlight all passed; the editor lost the highlight of a
// cross-filter set in view mode, and a shrunk multi-select lost
// every highlight instead of keeping the remaining datum lit.

test('editor carryover: engine values map onto drawn points', () => {
  const points = [
    { index: 0, label: 'Camping' },
    { index: 1, label: 'Hiking' },
    { index: 2, label: 'Paddling' },
    { index: null, label: 'Other' },
  ]
  assert.deepEqual(crossSelectionForPoints(['Camping', 'Hiking'], points), {
    indices: [0, 1],
    labels: ['Camping', 'Hiking'],
  })
  // Joined multi-field values match by component; aggregates never lit.
  assert.deepEqual(crossSelectionForPoints(['Paddling, Online', 'Other'], points), {
    indices: [2],
    labels: ['Paddling'],
  })
  assert.deepEqual(crossSelectionForPoints([], points), { indices: [], labels: [] })
})

test('shrunk multi-select keeps the remaining datum lit', () => {
  // Fidelity Ctrl-remove / undo: Feb stays selected, Mar is gone.
  assert.deepEqual(
    syncPointSelection({ bars: [1, 2] },
      [{ kind: 'crossFilter', visual: 'bars', values: ['Feb'] }],
      { bars: ['Feb', 'Mar'] }),
    { bars: [1] },
  )
  // Moved to a different datum entirely: nothing stale stays lit.
  assert.deepEqual(
    syncPointSelection({ bars: [1, 2] },
      [{ kind: 'crossFilter', visual: 'bars', values: ['Apr'] }],
      { bars: ['Feb', 'Mar'] }),
    {},
  )
})

test('editor wires engine cross values into the animated highlight', () => {
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.match(canvas, /crossValues=\{crossFilterFromSelections/)
  assert.match(canvas, /onselectionrestore=/)
  // Gray surround outside the page clears like empty page canvas.
  assert.match(canvas, /closest\?\.\('\.surround'\)/)
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.match(animated, /crossSelectionForPoints\(crossValues, points\)/)
  const pkg = src('../package.json')
  assert.match(pkg, /round28f\.test\.ts/)
})
