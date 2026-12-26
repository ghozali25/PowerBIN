import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spreadsheetDownloadUrl } from '../src/lib/getData.ts'

test('spreadsheetDownloadUrl converts share links to downloads', () => {
  assert.equal(
    spreadsheetDownloadUrl('https://docs.google.com/spreadsheets/d/abc-123/edit#gid=42'),
    'https://docs.google.com/spreadsheets/d/abc-123/export?format=csv&gid=42',
  )
  assert.equal(
    spreadsheetDownloadUrl('https://drive.google.com/file/d/xyz/view?usp=sharing'),
    'https://docs.google.com/spreadsheets/d/xyz/export?format=csv',
  )
  assert.equal(
    spreadsheetDownloadUrl('https://onedrive.live.com/view.aspx?resid=1'),
    'https://onedrive.live.com/view.aspx?resid=1&download=1',
  )
})
