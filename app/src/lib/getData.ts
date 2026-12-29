/**
 * Google Sheets / Drive / Excel online share link → downloadable CSV or
 * workbook URL. Hosts are parsed, never substring-matched: a link like
 * `https://evil.example/?x=sharepoint.com` used to pass as an Excel
 * online link, and a published sheet (`/spreadsheets/d/e/<id>/pubhtml`)
 * was rewritten to the broken `/spreadsheets/d/e/export`.
 */
export function spreadsheetDownloadUrl(raw: string): string {
  const text = raw.trim()
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return text
  }
  const host = url.hostname.toLowerCase()
  if (host === 'docs.google.com') {
    const published = /^\/spreadsheets\/d\/e\/([\w-]+)/.exec(url.pathname)
    if (published) {
      const gid = /[#?&]gid=(\d+)/.exec(text)?.[1]
      return `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`
    }
    const sheet = /^\/spreadsheets\/d\/([\w-]+)/.exec(url.pathname)
    if (sheet) {
      const gid = /[#?&]gid=(\d+)/.exec(text)?.[1]
      return `https://docs.google.com/spreadsheets/d/${sheet[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`
    }
    return text
  }
  if (host === 'drive.google.com') {
    const drive = /^\/file\/d\/([\w-]+)/.exec(url.pathname)
    if (drive) return `https://docs.google.com/spreadsheets/d/${drive[1]}/export?format=csv`
    return text
  }
  if (
    host === 'onedrive.live.com' ||
    host === 'view.officeapps.live.com' ||
    host === 'sharepoint.com' ||
    host.endsWith('.sharepoint.com')
  ) {
    // Set (not append) download=1, and drop the fragment: appending
    // after `#page=1` never reached the server, and a link already
    // carrying download=0 ended up with both values.
    url.searchParams.set('download', '1')
    url.hash = ''
    return url.toString()
  }
  return text
}

/**
 * Whether a pasted link is one Get data can import: a Google Sheets /
 * Drive file / Excel online share link, or a direct https link to a
 * .csv/.tsv/.xlsx file. Anything else (a Drive folder, a random web
 * page, a lookalike host) is refused in the dialog with a reason
 * instead of failing later as a download of HTML.
 */
export function isSpreadsheetUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  const host = url.hostname.toLowerCase()
  if (host === 'docs.google.com') return /^\/spreadsheets\/d\/(e\/)?[\w-]+/.test(url.pathname)
  if (host === 'drive.google.com') return /^\/file\/d\/[\w-]+/.test(url.pathname)
  if (
    host === 'onedrive.live.com' ||
    host === 'view.officeapps.live.com' ||
    host === 'sharepoint.com' ||
    host.endsWith('.sharepoint.com')
  ) {
    return true
  }
  return /\.(csv|tsv|xlsx)$/i.test(url.pathname)
}

/**
 * Rows the Get-data preview promises for a workbook entry, matching what
 * Load actually imports. `rowCountHint` counts data rows with the header
 * already excluded (a sheet's dimension includes the header row, so the
 * backend subtracts it — the preview used to say 217 for a sheet that
 * loaded 216). With "First row holds column names" off, a sheet loads
 * that header as a data row too, so the promise grows by one; a defined
 * Excel table always excludes its header (and totals) row.
 */
export function previewRows(
  entry: { kind: string; rowCountHint?: number | null },
  useHeaders: boolean,
): number | null {
  if (entry.rowCountHint == null) return null
  return entry.kind === 'table' || useHeaders ? entry.rowCountHint : entry.rowCountHint + 1
}
