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
