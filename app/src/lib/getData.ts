/** Google Sheets / Drive / Excel online share link → downloadable CSV or workbook URL. */
export function spreadsheetDownloadUrl(raw: string): string {
  const text = raw.trim()
  const sheet = /docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(text)
  if (sheet) {
    const gid = /[#?&]gid=(\d+)/.exec(text)?.[1]
    return `https://docs.google.com/spreadsheets/d/${sheet[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`
  }
  const drive = /drive\.google\.com\/file\/d\/([\w-]+)/.exec(text)
  if (drive) return `https://docs.google.com/spreadsheets/d/${drive[1]}/export?format=csv`
  if (/onedrive\.live\.com|sharepoint\.com|view\.officeapps\.live\.com/.test(text)) {
    return text.includes('download=1') ? text : `${text}${text.includes('?') ? '&' : '?'}download=1`
  }
  return text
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
