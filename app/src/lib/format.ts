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

/**
 * The name a person gave a file, without the server's internal storage
 * prefix. Uploads land as `<millis>-<name>` (and drafts under a
 * `<millis>` folder) so two uploads of one name never collide; that
 * stamp is storage plumbing and must never reach a title, Recent list,
 * tooltip, status line or error. Only a long digit run followed by a
 * separator is stripped, so a real name like `2026-report.pbix` or
 * `123456789-report.pbix` (9 digits) keeps its prefix. A bare stamp
 * (a draft folder) becomes `Draft`.
 */
export function cleanFileName(nameOrPath: string): string {
  const base = baseName(nameOrPath)
  if (/^\d{10,}$/.test(base)) return 'Draft'
  return base.replace(/^\d{10,}[-_]+/, '') || base
}

/** `cleanFileName` without its extension: the document/dashboard title. */
export function displayDocName(fileName: string): string {
  return cleanFileName(fileName).replace(/\.[^.]+$/, '')
}

/** A path with every internal timestamp segment cleaned, for tooltips
 * that legitimately show where a desktop file lives. */
export function cleanPathForDisplay(path: string): string {
  return path
    .split(/(?=[\\/])/)
    .map((part) => {
      const sep = part.startsWith('/') || part.startsWith('\\') ? part[0] : ''
      const name = sep ? part.slice(1) : part
      return name ? sep + cleanFileName(name) : part
    })
    .join('')
}

/** Local date and time of an RFC 3339 timestamp, e.g. `10/21/2026, 2:05 PM`; `null` if invalid. */
export function formatTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/**
 * A DAX query grid cell. The backend already formatted the text
 * (`formatted: true`), so it is shown as sent: re-running the generic
 * cell formatter rounded unformatted values to 2 decimals in the grid
 * (0.1234 read as 0.12, 0.000123 as 0.00) while Copy kept the real
 * value. Only a plain number whose column format string the backend
 * did not apply (a model column resolved in the frontend) is formatted
 * here.
 */
export function daxCellDisplay(text: string, formatString?: string | null, numeric = true): string {
  if (!numeric || !formatString?.trim()) return text
  if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text.trim())) return text
  return formatCellValue(text, formatString, numeric)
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
  const sections = (formatString ?? '').split(';')
  // Positive;negative;zero sections: the negative one carries its own
  // sign or parentheses, so it formats the magnitude.
  const fmt = (v < 0 && sections[1] ? sections[1] : v === 0 && sections[2] ? sections[2] : sections[0]) ?? ''
  if (fmt !== '' && !/[0#]/.test(fmt)) return fmt.replaceAll('"', '')
  const magnitude = v < 0 && sections[1] ? Math.abs(v) : v
  const decimals = /\.([0#]+)/.exec(fmt)?.[1].length
  // Scaling commas (`#,0,,"M"`): each trailing comma before the decimal
  // point divides by a thousand; a quoted literal after the number is
  // the suffix.
  const scaling = /0(,+)(?:\.|[^0#,.]|$)/.exec(fmt)?.[1].length ?? 0
  const scaled = magnitude / 1000 ** scaling
  const suffix = /"([^"]*)"\s*$/.exec(fmt.trim())?.[1] ?? ''
  if (fmt.includes('%')) return `${(scaled * 100).toFixed(decimals ?? 1)}%${suffix}`
  const currency = /[$€£¥]/.exec(fmt)?.[0] ?? /^\s*"?([^"0#,.%\s()]+)"?\s*(?=[0#])/.exec(fmt)?.[1] ?? ''
  const d = decimals ?? (Number.isInteger(scaled) ? 0 : 2)
  const grouped = fmt === '' || fmt.includes(',')
    ? scaled.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
    : scaled.toFixed(d)
  const parenthesised = v < 0 && sections[1] !== undefined && fmt.includes('(')
  const body = `${currency}${grouped}${suffix}`
  return parenthesised ? `(${body})` : body
}

/**
 * What a measure card shows. The backend's `formatted` normally carries
 * the measure's format string; after a reload it can come back as the
 * raw number text while `formatString` is still on the measure, which
 * read as "the format is gone". When the formatted text is exactly the
 * raw value (or missing) and a format string exists, apply it here;
 * an already-formatted text is never touched.
 */
export function measureDisplayValue(
  formatted: string | null | undefined,
  value: unknown,
  formatString?: string | null,
): string {
  const shown = formatted ?? ''
  if (!formatString || formatString.trim() === '' || typeof value !== 'number' || !Number.isFinite(value)) return shown
  const raw = String(value)
  if (shown !== '' && shown !== raw) return shown
  return formatCellValue(raw, formatString)
}

/** Whether any evaluated measure carries a value: data is evidently
 * loaded, whatever a stale table-status answer claims. */
export function hasMeasureValues(measures: readonly { formatted?: string | null; error?: string | null }[]): boolean {
  return measures.some((m) => m.error == null && (m.formatted ?? '') !== '')
}

/**
 * Whether any table has data. A table with rows counts even when its
 * `loaded` flag lags (an Enter-data / imported table materialises its
 * rows before the flag flips): claiming "No data loaded" over visible
 * rows was the bug.
 */
export function anyDataLoaded(statuses: readonly { loaded: boolean; rows: number }[]): boolean {
  return statuses.some((s) => s.loaded || s.rows > 0)
}

/**
 * Whether one table evidently has data: its status says loaded, its
 * status counts rows, or the grid already shows rows. The Table view
 * banner checked `loaded` alone and claimed "No data loaded yet" over
 * a grid full of rows whenever the flag lagged the materialised data.
 */
export function tableDataLoaded(
  status: { loaded: boolean; rows: number } | null,
  gridRows: number,
): boolean {
  return gridRows > 0 || (status != null && (status.loaded || status.rows > 0))
}
