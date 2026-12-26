import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sanitizeMessage } from '../src/lib/errors.ts'

test('sanitizeMessage strips server paths', () => {
  assert.equal(sanitizeMessage('failed at /srv/data/report.pbix today'), 'failed at report.pbix today')
  assert.equal(sanitizeMessage('failed at /data'), 'failed at')
  assert.equal(sanitizeMessage('failed C:\\Users\\king\\report.pbix'), 'failed report.pbix')
  assert.equal(sanitizeMessage('plain error'), 'plain error')
})
