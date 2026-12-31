// Pure helpers of Home → Enter data (M10.2): the Create Table dialog's grid (cells, rows, columns,
// pasted tab-separated text), the column types detected from the values as Desktop's "Changed
// Type" step does, the checks before Load, and the `model.enterData` / `model.enterData.update`
// parameters. No backend calls, so they are unit-tested with `node --test`.

import type { TableDto } from './bindings.ts'
import type { EnterDataColumnParam, EnterDataGetOut, EnterDataTypeParam } from './ops.gen.ts'

/** A column of the grid: its name and type (`null`: detected from the values). */
export interface GridColumn {
  name: string
  type: EnterDataTypeParam | null
}

/** The Create Table grid: cells as typed (`''` is blank), every row as wide as `columns`. */
export interface EnterDataGrid {
  columns: GridColumn[]
  rows: string[][]
}

export const TYPE_OPTIONS: { value: EnterDataTypeParam; label: string }[] = [
  { value: 'text', label: 'Text' },
  { value: 'wholeNumber', label: 'Whole number' },
  { value: 'decimalNumber', label: 'Decimal number' },
  { value: 'fixedDecimalNumber', label: 'Fixed decimal number' },
  { value: 'percentage', label: 'Percentage' },
  { value: 'dateTime', label: 'Date/time' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
  { value: 'trueFalse', label: 'True/false' },
]

export function typeLabel(type: EnterDataTypeParam): string {
  return TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type
}

/** A new grid, as Desktop's Create Table dialog opens: one empty row of `Column1`. */
export function emptyGrid(): EnterDataGrid {
  return { columns: [{ name: 'Column1', type: null }], rows: [['']] }
}

/** The grid of an Enter-data table's content (`model.enterData.get`): its names and types. */
export function gridOf(content: Pick<EnterDataGetOut, 'columns' | 'rows'>): EnterDataGrid {
  const columns = content.columns.map((c) => ({ name: c.name, type: c.dataType }))
  const rows = content.rows.map((row) => columns.map((_, i) => row[i] ?? ''))
  return { columns: columns.length > 0 ? columns : emptyGrid().columns, rows: rows.length > 0 ? rows : [columns.map(() => '')] }
}

// -------------------------------------------------------------------------------------------------
// Types
// -------------------------------------------------------------------------------------------------

const DETECTED: EnterDataTypeParam[] = ['wholeNumber', 'decimalNumber', 'percentage', 'trueFalse', 'date', 'dateTime']

function isDecimal(v: string): boolean {
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)
}

/** `yyyy-mm-dd` or `m/d/yyyy` (en-US). */
function isDate(v: string): boolean {
  // A real calendar date: 2026-02-31 used to detect as a date column
  // and then fail (or blank) on Load.
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
  const [year, month, day] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : us
      ? [Number(us[3]), Number(us[1]), Number(us[2])]
      : [0, 0, 0]
  if (!year || !inRange(String(month), 1, 12) || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function inRange(s: string, lo: number, hi: number): boolean {
  const n = Number(s)
  return n >= lo && n <= hi
}

/** `h:mm`, `h:mm:ss`, optionally with a fraction and AM/PM. */
function isTime(v: string): boolean {
  const m = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2})(\.\d*)?)?\s*([AaPp][Mm])?$/.exec(v)
  if (!m) return false
  const hour = Number(m[1])
  if (Number(m[2]) > 59 || (m[3] !== undefined && Number(m[3]) > 59)) return false
  return m[5] ? hour >= 1 && hour <= 12 : hour <= 23
}

function looksLike(type: EnterDataTypeParam, v: string): boolean {
  switch (type) {
    case 'wholeNumber': {
      if (!/^[+-]?\d+$/.test(v)) return false
      // 001 is a code, not the number 1: detecting it as a whole
      // number stripped the leading zeros on Load.
      if (/^[+-]?0\d+$/.test(v)) return false
      const n = BigInt(v)
      return n >= -(2n ** 63n) && n < 2n ** 63n
    }
    case 'decimalNumber':
      return isDecimal(v) && Number.isFinite(Number(v)) && !/^[+-]?0\d/.test(v)
    case 'percentage':
      return v.endsWith('%') && isDecimal(v.slice(0, -1).trimEnd())
    case 'trueFalse':
      return /^(true|false)$/i.test(v)
    case 'date':
      return isDate(v)
    case 'dateTime': {
      const at = v.search(/[ T]/)
      return at > 0 && isDate(v.slice(0, at)) && isTime(v.slice(at + 1).trim())
    }
    default:
      return false
  }
}

/**
 * The type detected from a column's values (blank ones ignored; none left: text): whole number,
 * decimal number, percentage, true/false, date or date/time when every value is one, else text.
 * The same detection as `model.enterData` makes for a column without a type.
 */
export function inferType(values: Iterable<string | null>): EnterDataTypeParam {
  let candidates = DETECTED
  let any = false
  for (const raw of values) {
    const v = (raw ?? '').trim()
    if (v === '') continue
    any = true
    candidates = candidates.filter((t) => looksLike(t, v))
    if (candidates.length === 0) return 'text'
  }
  return any ? candidates[0] : 'text'
}

/** Column `index`'s type: the one chosen, else the one detected from its values. */
export function columnType(grid: EnterDataGrid, index: number): EnterDataTypeParam {
  return grid.columns[index]?.type ?? inferType(grid.rows.map((r) => r[index] ?? ''))
}

// -------------------------------------------------------------------------------------------------
// Editing the grid
// -------------------------------------------------------------------------------------------------

/**
 * The name of a new column at 1-based position (default: after the last one), as Desktop names
 * them: `Column<position>`, or the next `ColumnN` after it that no column has.
 */
export function nextColumnName(columns: Pick<GridColumn, 'name'>[], position = columns.length + 1): string {
  const taken = new Set(columns.map((c) => c.name.trim().toLowerCase()))
  for (let n = Math.max(1, position); ; n++) if (!taken.has(`column${n}`)) return `Column${n}`
}

export function setCell(grid: EnterDataGrid, row: number, column: number, value: string): EnterDataGrid {
  const rows = grid.rows.map((r) => [...r])
  while (rows.length <= row) rows.push(grid.columns.map(() => ''))
  if (column < 0 || column >= grid.columns.length || row < 0) return grid
  rows[row][column] = value
  return { ...grid, rows }
}

export function addRow(grid: EnterDataGrid): EnterDataGrid {
  return { ...grid, rows: [...grid.rows, grid.columns.map(() => '')] }
}

export function addColumn(grid: EnterDataGrid): EnterDataGrid {
  return { columns: [...grid.columns, { name: nextColumnName(grid.columns), type: null }], rows: grid.rows.map((r) => [...r, '']) }
}

/** Deletes row `index`; the grid keeps one (empty) row. */
export function deleteRow(grid: EnterDataGrid, index: number): EnterDataGrid {
  const rows = grid.rows.filter((_, i) => i !== index)
  return { ...grid, rows: rows.length > 0 ? rows : [grid.columns.map(() => '')] }
}

/** Deletes column `index`; the last column cannot be deleted. */
export function deleteColumn(grid: EnterDataGrid, index: number): EnterDataGrid {
  if (grid.columns.length <= 1 || index < 0 || index >= grid.columns.length) return grid
  return { columns: grid.columns.filter((_, i) => i !== index), rows: grid.rows.map((r) => r.filter((_, i) => i !== index)) }
}

export function renameColumn(grid: EnterDataGrid, index: number, name: string): EnterDataGrid {
  return { ...grid, columns: grid.columns.map((c, i) => (i === index ? { ...c, name } : c)) }
}

export function setColumnType(grid: EnterDataGrid, index: number, type: EnterDataTypeParam | null): EnterDataGrid {
  return { ...grid, columns: grid.columns.map((c, i) => (i === index ? { ...c, type } : c)) }
}

/** The first row becomes the column names (blank ones get `ColumnN`), the rest stay rows. */
export function promoteHeaders(grid: EnterDataGrid): EnterDataGrid {
  const [first, ...rest] = grid.rows
  if (!first) return grid
  const columns: GridColumn[] = []
  for (const [i] of grid.columns.entries()) {
    const name = (first[i] ?? '').trim()
    const taken = columns.some((o) => o.name.toLowerCase() === name.toLowerCase())
    // The header row leaves the data: a type chosen for the column
    // including that row (whole number over a text header) must not
    // fail the Load of the rows below it; detection runs again.
    columns.push({ name: name === '' || taken ? nextColumnName([...columns, ...grid.columns.slice(i + 1)], i + 1) : name, type: null })
  }
  return { columns, rows: rest.length > 0 ? rest : [columns.map(() => '')] }
}

/**
 * Tab-separated text from the clipboard (Excel, a text editor) as rows of cells: lines split on
 * CR/LF, cells on tabs, a cell in double quotes may hold tabs, line breaks and `""` quotes; a final
 * line break does not add a row.
 */
export function parseClipboard(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let i = 0
  let atCellStart = true
  while (i < text.length) {
    const ch = text[i]
    if (atCellStart && ch === '"') {
      const end = quotedEnd(text, i)
      if (end !== null) {
        cell = text.slice(i + 1, end).replaceAll('""', '"')
        i = end + 1
        atCellStart = false
        continue
      }
    }
    atCellStart = false
    if (ch === '\t') {
      row.push(cell)
      cell = ''
      atCellStart = true
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      atCellStart = true
    } else {
      cell += ch
    }
    i++
  }
  if (!atCellStart || row.length > 0 || cell !== '') {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

/** The index of the quote closing the quoted cell opened at `start`, when it ends a cell. */
function quotedEnd(text: string, start: number): number | null {
  let i = start + 1
  while (i < text.length) {
    if (text[i] === '"') {
      if (text[i + 1] === '"') {
        i += 2
        continue
      }
      const next = text[i + 1]
      return next === undefined || next === '\t' || next === '\r' || next === '\n' ? i : null
    }
    i++
  }
  return null
}

/** Pastes `cells` with its top-left cell at (`row`, `column`), adding the rows and columns it needs. */
export function paste(grid: EnterDataGrid, row: number, column: number, cells: string[][]): EnterDataGrid {
  if (row < 0 || column < 0) return grid
  let next = grid
  const width = Math.max(0, ...cells.map((r) => r.length))
  while (next.columns.length < column + width) next = addColumn(next)
  while (next.rows.length < row + cells.length) next = addRow(next)
  const rows = next.rows.map((r) => [...r])
  // The pasted rectangle replaces what was there: a ragged row (a
  // text-editor TSV line without trailing tabs) used to leave the
  // old values standing in the columns it did not reach.
  cells.forEach((values, r) => {
    for (let c = 0; c < width; c++) rows[row + r][column + c] = values[c] ?? ''
  })
  return { ...next, rows }
}

/** Whether clipboard text is a table (tabs or line breaks), not one cell's text. */
export function isTabularText(text: string): boolean {
  return /[\t\r\n]/.test(text)
}

/**
 * The text of a paste/drop payload. Some browsers and synthetic paste
 * paths only fill `text`, never `text/plain`; reading only the latter
 * made a pasted TSV table vanish (or arrive tab-stripped through the
 * cell input, which merges every cell into one).
 */
export function clipboardPasteText(data: { getData(type: string): string } | null | undefined): string {
  if (!data) return ''
  return data.getData('text/plain') || data.getData('text')
}

/**
 * Pastes clipboard `text` into the grid at (`row`, `column`) when it is
 * tabular; `null` for plain single-cell text (the cell input keeps it).
 * This is the one entry every paste path uses (the dialog-level `paste`
 * event, `beforeinput` insertFromPaste, the input fallback), so a TSV
 * paste parses the same wherever focus sits in the dialog.
 */
export function pasteTextInto(grid: EnterDataGrid, row: number, column: number, text: string): EnterDataGrid | null {
  if (!isTabularText(text)) return null
  const cells = parseClipboard(text)
  return cells.length === 0 ? null : paste(grid, row, column, cells)
}

export type Move = 'next' | 'previous' | 'down' | 'up'

/**
 * Where the focus goes from cell (`row`, `column`): Tab and Shift+Tab along the row and on to the
 * next or previous row, Enter and the arrows down and up. Past the last row, `addRow` asks for a
 * new row first, as the grid's `*` row does.
 */
export function moveFrom(grid: Pick<EnterDataGrid, 'columns' | 'rows'>, row: number, column: number, move: Move): { row: number; column: number; addRow: boolean } {
  const width = grid.columns.length
  const last = grid.rows.length - 1
  let [r, c] = [row, column]
  if (move === 'next') {
    c++
    if (c >= width) [r, c] = [r + 1, 0]
  } else if (move === 'previous') {
    c--
    if (c < 0) [r, c] = [Math.max(0, r - 1), r > 0 ? width - 1 : 0]
  } else if (move === 'down') r++
  else r = Math.max(0, r - 1)
  return { row: r, column: c, addRow: r > last }
}

// -------------------------------------------------------------------------------------------------
// Load
// -------------------------------------------------------------------------------------------------

/**
 * Why the grid cannot be loaded as table `name`, or `null`: a table name (not one of `taken`, the
 * model's other tables and queries) and unique, non-empty column names.
 */
export function gridProblem(name: string, grid: EnterDataGrid, taken: string[]): string | null {
  const table = name.trim()
  if (table === '') return 'Enter a name for the table.'
  if (taken.some((t) => t.toLowerCase() === table.toLowerCase())) return `The name '${table}' is already used by a table or query.`
  const seen = new Set<string>()
  for (const [i, c] of grid.columns.entries()) {
    const n = c.name.trim()
    if (n === '') return `Column ${i + 1} has no name.`
    if (seen.has(n.toLowerCase())) return `Two columns are named '${n}'.`
    seen.add(n.toLowerCase())
  }
  return null
}

/**
 * The `model.enterData` / `model.enterData.update` columns and rows of the grid: names trimmed,
 * each column's type (chosen or detected, as shown), blank cells as `null`, trailing blank rows
 * left out.
 */
export function enterDataParams(grid: EnterDataGrid): { columns: EnterDataColumnParam[]; rows: (string | null)[][] } {
  const rows = grid.rows.map((r) => grid.columns.map((_, i) => r[i] ?? ''))
  while (rows.length > 0 && rows[rows.length - 1].every((v) => v.trim() === '')) rows.pop()
  return {
    columns: grid.columns.map((c, i) => ({ name: c.name.trim(), dataType: columnType(grid, i) })),
    rows: rows.map((r) => r.map((v) => (v.trim() === '' ? null : v))),
  }
}

/**
 * Whether `table` looks like an Enter-data table (one import M partition of `Table.FromRows` over
 * compressed rows): the Data pane's "Edit data". `model.enterData.get` has the final say.
 */
export function isEnterDataTable(table: Pick<TableDto, 'kind' | 'partitions'>): boolean {
  if (table.kind !== 'regular' || table.partitions.length !== 1) return false
  const [p] = table.partitions
  const m = p.expression ?? ''
  return p.sourceType === 'm' && p.mode === 'import' && /Table\.FromRows\s*\(\s*Json\.Document\s*\(\s*Binary\.Decompress\s*\(\s*Binary\.FromText\s*\(/.test(m)
}

/**
 * Whether Power Query Transform can offer `table`: an Enter-data table,
 * or any regular table loaded by one M import partition (a PBIX table).
 * The backend materialises the loaded rows for the latter and Close &
 * Apply replaces its source query with the transformed rows; hidden
 * tables (local date tables) and calculated/remote tables stay out.
 * `model.enterData.get` has the final say (binary columns, row cap,
 * "View as" filtering).
 */
export function isTransformableTable(table: Pick<TableDto, 'kind' | 'partitions' | 'hidden'>): boolean {
  if (table.hidden || table.kind !== 'regular' || table.partitions.length !== 1) return false
  const [partition] = table.partitions
  return partition.sourceType === 'm' && partition.mode === 'import'
}
