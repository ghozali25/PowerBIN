import type { MPreviewCellErrorOut, MPreviewOut } from './ops.gen.ts'

/** Converts an `m.preview` cell JSON value to a display string. */
export function formatPreviewCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  return JSON.stringify(value)
}

function cellErrorKey(row: number, column: string): string {
  return `${row}\0${column}`
}

/** Indexes per-cell evaluation errors by `(row, column)` for O(1) lookup while rendering rows. */
export function buildCellErrorLookup(errors?: readonly MPreviewCellErrorOut[]): Map<string, MPreviewCellErrorOut> {
  const map = new Map<string, MPreviewCellErrorOut>()
  if (!errors) return map
  for (const err of errors) {
    map.set(cellErrorKey(err.row, err.column), err)
  }
  return map
}

/** Returns the recorded evaluation error at `(row, column)`, if any. */
export function cellErrorAt(lookup: Map<string, MPreviewCellErrorOut>, row: number, column: string): MPreviewCellErrorOut | undefined {
  return lookup.get(cellErrorKey(row, column))
}

/** Whether `m.preview` should automatically evaluate this query text. */
export function shouldAutoPreview(language: string, code: string): boolean {
  return language === 'm' && code.trim().length > 0
}

/** Builds a compact footer/header summary for an evaluated M preview step. */
export function previewStatusText(preview: MPreviewOut): string {
  const errCount = preview.cellErrors?.length ?? 0
  const errSuffix = errCount > 0 ? ` · ${errCount} cell ${errCount === 1 ? 'error' : 'errors'}` : ''

  switch (preview.resultKind) {
    case 'table': {
      const shown = preview.rows?.length ?? 0
      const cols = preview.columns?.length ?? 0
      const rowPart =
        preview.truncated && preview.totalRows != null
          ? `Showing ${shown} of ${preview.totalRows} rows × ${cols} cols`
          : `${shown} ${shown === 1 ? 'row' : 'rows'} × ${cols} ${cols === 1 ? 'col' : 'cols'}`
      return `${rowPart}${errSuffix}`
    }
    case 'list': {
      const count = preview.items?.length ?? 0
      return `${count} ${count === 1 ? 'item' : 'items'}${preview.truncated ? ' (truncated)' : ''}`
    }
    case 'record': {
      const count = preview.fields?.length ?? 0
      return `${count} ${count === 1 ? 'field' : 'fields'}`
    }
    case 'scalar':
      return 'Scalar value'
    case 'function':
      return 'Function'
    case 'binary':
      return 'Binary value'
    default:
      return 'Value'
  }
}

// -------------------------------------------------------------------------------------------------
// Basic Power Query transforms over an imported / Enter-data table. Each
// returns a new table; the editor keeps the applied-step list and writes
// the result back with `model.enterData.update` on Close & Apply.
// -------------------------------------------------------------------------------------------------

import type { EnterDataTypeParam } from './ops.gen.ts'

export interface PqColumn {
  name: string
  type: EnterDataTypeParam
}

export interface PqTable {
  columns: PqColumn[]
  rows: (string | null)[][]
}

const clone = (t: PqTable): PqTable => ({
  columns: t.columns.map((c) => ({ ...c })),
  rows: t.rows.map((r) => [...r]),
})

export function pqDeleteColumn(t: PqTable, index: number): PqTable {
  if (t.columns.length <= 1 || index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  next.columns.splice(index, 1)
  for (const row of next.rows) row.splice(index, 1)
  return next
}

export function pqRenameColumn(t: PqTable, index: number, name: string): PqTable {
  const trimmed = name.trim()
  if (!trimmed || index < 0 || index >= t.columns.length) return t
  if (t.columns.some((c, i) => i !== index && c.name.toLowerCase() === trimmed.toLowerCase())) return t
  const next = clone(t)
  next.columns[index].name = trimmed
  return next
}

export function pqChangeType(t: PqTable, index: number, type: EnterDataTypeParam): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  next.columns[index].type = type
  // Values that cannot be the new type become blank instead of failing
  // the whole Close & Apply.
  if (type !== 'text') {
    for (const row of next.rows) {
      const v = row[index]
      if (v != null && v.trim() !== '' && !pqValueFits(type, v)) row[index] = null
    }
  }
  return next
}

export function pqValueFits(type: EnterDataTypeParam, value: string): boolean {
  const v = value.trim()
  switch (type) {
    case 'text':
      return true
    case 'wholeNumber':
      return /^[+-]?\d+$/.test(v)
    case 'decimalNumber':
    case 'fixedDecimalNumber':
      return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)
    case 'percentage':
      return v.endsWith('%') && /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v.slice(0, -1).trim())
    case 'trueFalse':
      return /^(true|false)$/i.test(v)
    case 'date':
      return /^\d{4}-\d{1,2}-\d{1,2}$/.test(v) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(v)
    case 'dateTime':
      return pqValueFits('date', v.split(/[ T]/)[0]) && /\d{1,2}:\d{2}/.test(v)
    case 'time':
      return /^\d{1,2}:\d{2}(:\d{2})?\s*([AaPp][Mm])?$/.test(v)
  }
}

/**
 * Add a column from a simple expression: a literal (`42`, `"text"`), a
 * column reference (`[Sales]`), or one operation between references /
 * numbers (`[Sales] * [Qty]`, `[First] & " " & [Last]` chains of `&`).
 */
export function pqAddColumn(t: PqTable, name: string, expression: string): PqTable {
  const trimmed = name.trim()
  if (!trimmed || t.columns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) return t
  const next = clone(t)
  const values = next.rows.map((row) => evalPqExpression(expression.trim(), next.columns, row))
  const numeric = values.every((v) => v === null || /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v))
  const whole = numeric && values.every((v) => v === null || /^[+-]?\d+$/.test(v))
  next.columns.push({ name: trimmed, type: whole ? 'wholeNumber' : numeric ? 'decimalNumber' : 'text' })
  next.rows.forEach((row, i) => row.push(values[i]))
  return next
}

function pqOperand(token: string, columns: PqColumn[], row: (string | null)[]): string | null {
  const ref = /^\[(.+)\]$/.exec(token.trim())
  if (ref) {
    const i = columns.findIndex((c) => c.name.toLowerCase() === ref[1].trim().toLowerCase())
    return i >= 0 ? row[i] : null
  }
  const quoted = /^"((?:[^"]|"")*)"$/.exec(token.trim())
  if (quoted) return quoted[1].replaceAll('""', '"')
  return token.trim() === '' ? null : token.trim()
}

function evalPqExpression(expr: string, columns: PqColumn[], row: (string | null)[]): string | null {
  if (expr === '') return null
  if (expr.includes('&')) {
    const parts = expr.split('&').map((p) => pqOperand(p, columns, row))
    return parts.some((p) => p === null) ? null : parts.join('')
  }
  const binary = /^(.+?)\s*([+\-*/])\s*(.+)$/.exec(expr)
  if (binary) {
    const a = pqOperand(binary[1], columns, row)
    const b = pqOperand(binary[3], columns, row)
    const x = a === null ? NaN : Number(a)
    const y = b === null ? NaN : Number(b)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const result =
      binary[2] === '+' ? x + y : binary[2] === '-' ? x - y : binary[2] === '*' ? x * y : y === 0 ? NaN : x / y
    return Number.isFinite(result) ? String(Math.round(result * 1e10) / 1e10) : null
  }
  return pqOperand(expr, columns, row)
}

export type PqFilterOp = 'equals' | 'notEquals' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'notEmpty'

export function pqFilterRows(t: PqTable, index: number, op: PqFilterOp, value: string): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  const wanted = value.trim().toLowerCase()
  const wantedNum = Number(value)
  next.rows = next.rows.filter((row) => {
    const cell = row[index]
    const text = (cell ?? '').trim()
    const num = Number(text)
    const numeric = text !== '' && Number.isFinite(num) && Number.isFinite(wantedNum)
    const compareText = !Number.isFinite(wantedNum)
    switch (op) {
      case 'empty':
        return text === ''
      case 'notEmpty':
        return text !== ''
      case 'equals':
        return numeric ? num === wantedNum : text.toLowerCase() === wanted
      case 'notEquals':
        return numeric ? num !== wantedNum : text.toLowerCase() !== wanted
      case 'contains':
        return text.toLowerCase().includes(wanted)
      case 'gt':
        return numeric ? num > wantedNum : compareText && text.toLowerCase() > wanted
      case 'gte':
        return numeric ? num >= wantedNum : compareText && text.toLowerCase() >= wanted
      case 'lt':
        return numeric ? num < wantedNum : compareText && text.toLowerCase() < wanted
      case 'lte':
        return numeric ? num <= wantedNum : compareText && text.toLowerCase() <= wanted
    }
  })
  return next
}

export function pqSortRows(t: PqTable, index: number, direction: 'asc' | 'desc'): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  const sign = direction === 'asc' ? 1 : -1
  next.rows.sort((a, b) => {
    const x = (a[index] ?? '').trim()
    const y = (b[index] ?? '').trim()
    if (x === '' && y === '') return 0
    if (x === '') return 1
    if (y === '') return -1
    const nx = Number(x)
    const ny = Number(y)
    const xNum = Number.isFinite(nx)
    const yNum = Number.isFinite(ny)
    if (xNum && yNum) return sign * (nx - ny)
    if (xNum !== yNum) return xNum ? -1 : 1
    return sign * x.localeCompare(y, undefined, { sensitivity: 'base' })
  })
  return next
}

/**
 * Remove duplicates by the selected column (Power Query semantics:
 * the chosen column(s) are the key, first row wins). Without an index
 * the whole row is the key.
 */
export function pqRemoveDuplicates(t: PqTable, index?: number): PqTable {
  const next = clone(t)
  const seen = new Set<string>()
  next.rows = next.rows.filter((row) => {
    const key = index === undefined || index < 0 || index >= t.columns.length
      ? row.map((c) => (c ?? '').trim().toLowerCase()).join('\u0000')
      : (row[index] ?? '').trim().toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return next
}

export function pqReplaceValues(
  t: PqTable,
  index: number,
  find: string,
  replace: string,
  wholeCell = true,
): PqTable {
  if (index < 0 || index >= t.columns.length || find === '') return t
  const next = clone(t)
  for (const row of next.rows) {
    const cell = row[index]
    if (cell === null) continue
    row[index] = wholeCell
      ? cell.trim().toLowerCase() === find.trim().toLowerCase()
        ? replace
        : cell
      : cell.split(find).join(replace)
  }
  return next
}
