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
    const published = /^\/spreadsheets\/(?:u\/\d+\/)?d\/e\/([\w-]+)/.exec(url.pathname)
    if (published) {
      const gid = sheetGid(url)
      return `https://docs.google.com/spreadsheets/d/e/${published[1]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`
    }
    const sheet = /^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(url.pathname)
    if (sheet) {
      const gid = sheetGid(url)
      return `https://docs.google.com/spreadsheets/d/${sheet[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`
    }
    return text
  }
  if (host === 'drive.google.com') {
    const drive = /^\/file\/d\/([\w-]+)/.exec(url.pathname)
    if (drive) return `https://docs.google.com/spreadsheets/d/${drive[1]}/export?format=csv`
    // The other common Drive share shapes: /open?id=… and /uc?id=…&export=download.
    const id = url.searchParams.get('id')
    if (id && /^[\w-]+$/.test(id) && /^\/(open|uc)$/.test(url.pathname)) {
      return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`
    }
    return text
  }
  if (
    host === 'onedrive.live.com' ||
    host === 'view.officeapps.live.com' ||
    host === 'sharepoint.com' ||
    host.endsWith('.sharepoint.com') ||
    host === '1drv.ms'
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

/** The sheet gid of a Sheets link: the fragment is the sheet actually
 * open, so it wins over a stale `?gid=` left in the query. */
function sheetGid(url: URL): string | null {
  return /[#&]gid=(\d+)/.exec(url.hash)?.[1] ?? url.searchParams.get('gid')?.match(/^\d+$/)?.[0] ?? null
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
  if (host === 'docs.google.com') return /^\/spreadsheets\/(?:u\/\d+\/)?d\/(e\/)?[\w-]+/.test(url.pathname)
  if (host === 'drive.google.com') {
    if (/^\/file\/d\/[\w-]+/.test(url.pathname)) return true
    const id = url.searchParams.get('id')
    return /^\/(open|uc)$/.test(url.pathname) && !!id && /^[\w-]+$/.test(id)
  }
  if (host === '1drv.ms') {
    // OneDrive short links carry the file kind: /x/ is Excel, /w/ Word,
    // /p/ PowerPoint, /f/ a folder.
    return /^\/x\//.test(url.pathname)
  }
  if (
    host === 'onedrive.live.com' ||
    host === 'view.officeapps.live.com' ||
    host === 'sharepoint.com' ||
    host.endsWith('.sharepoint.com')
  ) {
    // A folder share (`/:f:/…`), a Word share (`/:w:/…`) or a
    // PowerPoint share (`/:p:/…`) is not a spreadsheet: accepting it
    // only failed later as an HTML download. Only `/:x:/` (Excel) is.
    const shareKind = /\/:([a-z]):\//i.exec(url.pathname)?.[1]?.toLowerCase()
    if (shareKind) return shareKind === 'x'
    // The classic OneDrive viewer link names no file; the resid is the
    // workbook the user copied it from, and the server still checks
    // what actually downloads.
    if (/\/(view|edit)\.aspx$/i.test(url.pathname)) return url.searchParams.has('resid')
    const ext = /\.([a-z0-9]+)$/i.exec(url.pathname)?.[1]?.toLowerCase()
    if (ext && !['xlsx', 'xlsm', 'xls', 'csv', 'tsv'].includes(ext)) return false
    return true
  }
  return /\.(csv|tsv|xlsx|xlsm)$/i.test(url.pathname)
}

/**
 * Whether the desktop app can import this link by fetching it as CSV
 * text. A workbook link (Excel online, direct .xlsx) downloads binary:
 * reading it as text and importing that as CSV corrupted the table, so
 * the dialog refuses it on desktop with the remedy instead.
 */
export function isCsvDownloadUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(spreadsheetDownloadUrl(raw))
  } catch {
    return false
  }
  if (url.hostname.toLowerCase() === 'docs.google.com') return /^\/spreadsheets\//.test(url.pathname)
  return /\.(csv|tsv)$/i.test(url.pathname)
}

/** Table name a link suggests: the file stem of a direct file link
 * (`…/sales-2026.csv` → `sales 2026`), else `Spreadsheet`. */
export function tableNameFromUrl(raw: string): string {
  try {
    const url = new URL(raw.trim())
    const file = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '')
    const stem = file.replace(/\.(csv|tsv|xlsx|xlsm)$/i, '').replace(/[_-]+/g, ' ').trim()
    if (stem && /\.(csv|tsv|xlsx|xlsm)$/i.test(file)) return stem
  } catch {
    // Not a URL: the generic name below.
  }
  return 'Spreadsheet'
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
  if (entry.rowCountHint == null || entry.rowCountHint < 0) return null
  return entry.kind === 'table' || useHeaders ? entry.rowCountHint : entry.rowCountHint + 1
}
