/** Human-readable byte size, e.g. `1.4 MB`. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`
}

/** `1 table`, `4 tables`, `1 relationship`, … (English plural with `s`). */
export function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

/** Last path component (either separator), for labels while a file opens. */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter((p) => p !== '')
  return parts[parts.length - 1] ?? path
}

/** Local date and time of an RFC 3339 timestamp, e.g. `10/21/2026, 2:05 PM`; `null` if invalid. */
export function formatTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * A DAX/table cell for display: never a raw float (`894300.5`,
 * `0.15300000000000002`). Uses the column format string's common shapes
 * (currency, percent, decimals, thousands); unknown formats get grouped
 * numbers with at most 2 decimals. Copy keeps the raw text.
 */
export function formatCellValue(text: string, formatString?: string | null, numeric = true): string {
  if (!numeric) return text
  const v = Number(text)
  if (!Number.isFinite(v) || text.trim() === '') return text
  const fmt = (formatString ?? '').split(';')[0]
  const decimals = /\.([0#]+)/.exec(fmt)?.[1].length
  if (fmt.includes('%')) return `${(v * 100).toFixed(decimals ?? 1)}%`
  const currency = /[$€£¥]/.exec(fmt)?.[0] ?? ''
  const d = decimals ?? (Number.isInteger(v) ? 0 : 2)
  return `${currency}${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`
}
