import { sanitizeMessage } from './errors.ts'
import type { MPreviewCellErrorOut, MPreviewOut } from './ops.gen.ts'

/**
 * A step-evaluation error as the Queries tab says it. A source that
 * cannot run here (`File.Contents`, `Excel.Workbook`, `Sql.Database`,
 * …) is not a broken query: the rows loaded in the model are shown
 * and Transform edits those. The raw backend text (sanitised: no
 * server paths, no internal product name) stays as the detail.
 */
export function pqPreviewErrorText(raw: string, loadedRows: boolean): { title: string; detail: string } {
  const detail = sanitizeMessage(raw)
  const source = /\b(File\.Contents|Folder\.Files|Excel\.Workbook|Csv\.Document|Web\.Contents|Sql\.Database|Odbc\.|OleDb\.|AzureStorage\.|SharePoint\.|AnalysisServices\.|PostgreSQL\.|MySQL\.|Oracle\.|Snowflake\.|Databricks\.)/.exec(raw)?.[1]
  if (source || /unsupported M function|does not evaluate|never accesses/i.test(raw)) {
    return {
      title: loadedRows
        ? `This query reads from a source PowerBIN cannot open here${source ? ` (${source})` : ''}. Showing the rows already loaded in the model; Transform edits those rows.`
        : `This query reads from a source PowerBIN cannot open here${source ? ` (${source})` : ''}, and no loaded rows are available for it.`,
      detail,
    }
  }
  return { title: 'This step could not be evaluated.', detail }
}

/** Converts an `m.preview` cell JSON value to a display string.
 * Never throws: a circular/bigint cell used to crash the whole
 * preview render, and NaN/Infinity read as data. */
export function formatPreviewCell(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'string') return value
  if (typeof value === 'bigint') return value.toString()
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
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

/** Builds the compact footer summary for an evaluated M preview step.
 * A truncated preview whose total is unknown must not state the shown
 * count as the table's row count (the footer read "100 rows" for a
 * 100-row cap), cell errors and the loaded-rows label apply to every
 * result kind, and a stale total below the shown count is not shown. */
export function previewStatusText(preview: MPreviewOut): string {
  const errCount = preview.cellErrors?.length ?? 0
  const errSuffix = errCount > 0 ? ` · ${errCount} cell ${errCount === 1 ? 'error' : 'errors'}` : ''
  const loaded = preview.loadedRows ? 'Loaded rows · ' : ''
  const cols = (n: number) => `${n} ${n === 1 ? 'col' : 'cols'}`

  switch (preview.resultKind) {
    case 'table': {
      const shown = preview.rows?.length ?? 0
      const colCount = preview.columns?.length ?? 0
      const rowPart =
        preview.truncated && preview.totalRows != null && preview.totalRows > shown
          ? `Showing ${shown} of ${preview.totalRows} rows × ${cols(colCount)}`
          : preview.truncated
            ? `Showing first ${shown} rows × ${cols(colCount)}`
            : `${shown} ${shown === 1 ? 'row' : 'rows'} × ${cols(colCount)}`
      return `${loaded}${rowPart}${errSuffix}`
    }
    case 'list': {
      const count = preview.items?.length ?? 0
      const part = preview.truncated
        ? `Showing first ${count} ${count === 1 ? 'item' : 'items'}`
        : `${count} ${count === 1 ? 'item' : 'items'}`
      return `${loaded}${part}${errSuffix}`
    }
    case 'record': {
      const count = preview.fields?.length ?? 0
      return `${loaded}${count} ${count === 1 ? 'field' : 'fields'}${errSuffix}`
    }
    case 'scalar':
      return `${loaded}Scalar value${errSuffix}`
    case 'function':
      return `${loaded}Function${errSuffix}`
    case 'binary':
      return `${loaded}Binary value${errSuffix}`
    default:
      return `${loaded}Value${errSuffix}`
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
  if (trimmed === t.columns[index].name) return t
  if (t.columns.some((c, i) => i !== index && c.name.toLowerCase() === trimmed.toLowerCase())) return t
  const next = clone(t)
  next.columns[index].name = trimmed
  return next
}

/** Insert a blank text column after `index` (Power Query: Add column /
 * Insert column), named Column, Column 2, … the first free name. */
export function pqInsertColumn(t: PqTable, index: number): PqTable {
  if (index < -1 || index >= t.columns.length) return t
  const taken = new Set(t.columns.map((c) => c.name.toLowerCase()))
  let name = 'Column'
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `Column ${n}`
  const next = clone(t)
  next.columns.splice(index + 1, 0, { name, type: 'text' })
  for (const row of next.rows) row.splice(index + 1, 0, null)
  return next
}

export function pqChangeType(t: PqTable, index: number, type: EnterDataTypeParam): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  if (t.columns[index].type === type) return t
  const next = clone(t)
  next.columns[index].type = type
  // Convert the values, as Table.TransformColumnTypes does: a
  // percentage is a fraction (25% <-> 0.25), a decimal becoming a
  // whole number truncates, formatted text ($1,200.50, 1.200,50,
  // (300)) parses, 1/0 become TRUE/FALSE and back, a date gains
  // midnight and a date/time drops its time. Only a value with no
  // reading as the new type becomes blank instead of failing the
  // whole Close & Apply. The old code only blanked whatever did not
  // already spell the new type, so percentage -> decimal (and the
  // reverse) emptied the column.
  if (type === 'text' && t.columns[index].type === 'percentage') {
    // The stored value is a fraction spelled with %: as text it is
    // the fraction (0.25), not the spelling (25%).
    for (const row of next.rows) {
      const v = row[index]
      const n = v == null ? null : pqNumber(v)
      if (n !== null) row[index] = formatPqNumber(n)
    }
  } else if (type !== 'text') {
    for (const row of next.rows) {
      const v = row[index]
      if (v != null && v.trim() !== '') row[index] = pqConvertValue(type, v)
    }
  }
  return next
}

function pqConvertValue(type: EnterDataTypeParam, value: string): string | null {
  const v = value.trim()
  if (pqValueFits(type, v)) return type === 'trueFalse' ? v.toUpperCase() : v
  switch (type) {
    case 'wholeNumber':
    case 'decimalNumber':
    case 'fixedDecimalNumber': {
      if (/^(true|false)$/i.test(v)) return /^true$/i.test(v) ? '1' : '0'
      const n = pqNumber(v)
      if (n === null) return null
      return formatPqNumber(type === 'wholeNumber' ? Math.trunc(n) : n)
    }
    case 'percentage': {
      const n = pqNumber(v)
      return n === null ? null : `${formatPqNumber(n * 100)}%`
    }
    case 'trueFalse':
      if (v === '1') return 'TRUE'
      if (v === '0') return 'FALSE'
      return null
    case 'date': {
      const datePart = v.split(/[ T]/)[0]
      return pqValueFits('date', datePart) ? datePart : null
    }
    case 'dateTime':
      return pqValueFits('date', v) ? `${v} 00:00:00` : null
    case 'time': {
      const timePart = v.split(/[ T]/).slice(1).join(' ')
      return timePart && pqValueFits('time', timePart) ? timePart : null
    }
    default:
      return null
  }
}

/** A real calendar date: 2026-02-31 and 13/40/2026 are not dates. */
function pqIsCalendarDate(v: string): boolean {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
  const [year, month, day] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : us
      ? [Number(us[3]), Number(us[1]), Number(us[2])]
      : [0, 0, 0]
  if (!year || month < 1 || month > 12 || day < 1) return false
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function pqIsClockTime(v: string): boolean {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(v)
  if (!m) return false
  const hour = Number(m[1])
  const minute = Number(m[2])
  const second = m[3] === undefined ? 0 : Number(m[3])
  if (minute > 59 || second > 59) return false
  return m[4] ? hour >= 1 && hour <= 12 : hour <= 23
}

/** Sortable instant of a date / date-time cell, or null. */
function pqDateValue(v: string): number | null {
  const [datePart, ...rest] = v.trim().split(/[ T]/)
  if (!pqIsCalendarDate(datePart)) return null
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart)
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(datePart)
  const [year, month, day] = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : [Number(us![3]), Number(us![1]), Number(us![2])]
  let ms = Date.UTC(year, month - 1, day)
  const timePart = rest.join(' ').trim()
  if (timePart) {
    if (!pqIsClockTime(timePart)) return null
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(timePart)!
    let hour = Number(m[1])
    if (m[4]) hour = (hour % 12) + (/pm/i.test(m[4]) ? 12 : 0)
    ms += ((hour * 60 + Number(m[2])) * 60 + Number(m[3] ?? 0)) * 1000
  }
  return ms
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
      return pqIsCalendarDate(v)
    case 'dateTime': {
      const [datePart, ...rest] = v.split(/[ T]/)
      return pqIsCalendarDate(datePart) && rest.length > 0 && pqIsClockTime(rest.join(' ').trim())
    }
    case 'time':
      return pqIsClockTime(v)
  }
}

/**
 * Add a custom column from an expression (`[Profit] / [Sales]`,
 * `[Sales] * [Qty]`, `([A] + [B]) / [C]`, `[First] & " " & [Last]`):
 * column references, numbers and text literals combined with
 * `+ - * /`, parentheses, unary minus and `&` concatenation, with the
 * usual precedence. The values are computed per row here and written
 * with the table on Close & Apply, so the column and its values are in
 * the saved M query and model column after a reload. A blank or
 * duplicate name, an unknown column or a malformed expression returns
 * the table unchanged; `pqAddColumnProblem` says why.
 */
export function pqAddColumn(t: PqTable, name: string, expression: string): PqTable {
  if (pqAddColumnProblem(t, name, expression) !== null) return t
  const trimmed = name.trim()
  const ast = parsePqExpression(expression.trim())
  if (ast === null) return t
  const next = clone(t)
  const values = next.rows.map((row) => {
    const value = evalPqNode(ast, next.columns, row)
    return value === null ? null : typeof value === 'number' ? formatPqNumber(value) : value
  })
  // No values to judge by (empty table, all blank): the expression
  // decides — text/concatenation is text, arithmetic is decimal. The
  // vacuous `every` used to call every such column wholeNumber.
  const hasValue = values.some((v) => v !== null)
  const numeric = hasValue
    ? values.every((v) => v === null || /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v))
    : ast.kind !== 'text' && !(ast.kind === 'binary' && ast.op === '&')
  const whole = hasValue && numeric && values.every((v) => v === null || /^[+-]?\d+$/.test(v))
  next.columns.push({ name: trimmed, type: whole ? 'wholeNumber' : numeric ? 'decimalNumber' : 'text' })
  next.rows.forEach((row, i) => row.push(values[i]))
  return next
}

/** Why `pqAddColumn` would not add the column, or `null` when it will. */
export function pqAddColumnProblem(
  t: PqTable,
  name: string,
  expression: string,
  taken: readonly string[] = [],
): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Enter a name for the new column.'
  if (
    t.columns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase()) ||
    taken.some((n) => n.toLowerCase() === trimmed.toLowerCase())
  ) {
    return `A column named '${trimmed}' already exists.`
  }
  if (expression.trim() === '') return 'Enter an expression for the new column, for example [Profit] / [Sales].'
  const ast = parsePqExpression(expression.trim())
  if (ast === null) return `The expression '${expression.trim()}' could not be read. Use column references like [Sales], numbers, "text", + - * / and &.`
  for (const ref of pqColumnRefs(ast)) {
    if (!t.columns.some((c) => c.name.toLowerCase() === ref.toLowerCase())) {
      return `There is no column named '${ref}' in this table.`
    }
  }
  return null
}

type PqNode =
  | { kind: 'column'; name: string }
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'negate'; inner: PqNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '&'; left: PqNode; right: PqNode }

function pqColumnRefs(node: PqNode, out: string[] = []): string[] {
  if (node.kind === 'column') out.push(node.name)
  else if (node.kind === 'negate') pqColumnRefs(node.inner, out)
  else if (node.kind === 'binary') {
    pqColumnRefs(node.left, out)
    pqColumnRefs(node.right, out)
  }
  return out
}

type PqToken =
  | { kind: 'column'; name: string }
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'op'; op: string }

function tokenizePqExpression(expr: string): PqToken[] | null {
  const tokens: PqToken[] = []
  let i = 0
  while (i < expr.length) {
    const ch = expr[i]
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++
    } else if (ch === '[') {
      // Column reference; `]]` inside is an escaped `]`.
      let name = ''
      i++
      let closed = false
      while (i < expr.length) {
        if (expr[i] === ']' && expr[i + 1] === ']') {
          name += ']'
          i += 2
        } else if (expr[i] === ']') {
          closed = true
          i++
          break
        } else {
          name += expr[i]
          i++
        }
      }
      if (!closed || name.trim() === '') return null
      tokens.push({ kind: 'column', name: name.trim() })
    } else if (ch === '"') {
      let value = ''
      i++
      let closed = false
      while (i < expr.length) {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          value += '"'
          i += 2
        } else if (expr[i] === '"') {
          closed = true
          i++
          break
        } else {
          value += expr[i]
          i++
        }
      }
      if (!closed) return null
      tokens.push({ kind: 'text', value })
    } else if (/[0-9.]/.test(ch)) {
      const match = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?%?/.exec(expr.slice(i))
      if (!match) return null
      const percent = match[0].endsWith('%')
      const value = Number(match[0].replace(/%$/, '')) / (percent ? 100 : 1)
      if (!Number.isFinite(value)) return null
      tokens.push({ kind: 'number', value })
      i += match[0].length
    } else if ('+-*/&()'.includes(ch)) {
      tokens.push({ kind: 'op', op: ch })
      i++
    } else {
      return null
    }
  }
  return tokens
}

function parsePqExpression(expr: string): PqNode | null {
  const tokens = tokenizePqExpression(expr)
  if (tokens === null || tokens.length === 0) return null
  let at = 0
  const peekOp = (...ops: string[]) => {
    const token = tokens[at]
    return token?.kind === 'op' && ops.includes(token.op) ? token.op : null
  }
  const parseConcat = (): PqNode | null => {
    let left = parseAdditive()
    if (left === null) return null
    while (peekOp('&') !== null) {
      at++
      const right = parseAdditive()
      if (right === null) return null
      left = { kind: 'binary', op: '&', left, right }
    }
    return left
  }
  const parseAdditive = (): PqNode | null => {
    let left = parseTerm()
    if (left === null) return null
    for (let op = peekOp('+', '-'); op !== null; op = peekOp('+', '-')) {
      at++
      const right = parseTerm()
      if (right === null) return null
      left = { kind: 'binary', op: op as '+' | '-', left, right }
    }
    return left
  }
  const parseTerm = (): PqNode | null => {
    let left = parseFactor()
    if (left === null) return null
    for (let op = peekOp('*', '/'); op !== null; op = peekOp('*', '/')) {
      at++
      const right = parseFactor()
      if (right === null) return null
      left = { kind: 'binary', op: op as '*' | '/', left, right }
    }
    return left
  }
  const parseFactor = (): PqNode | null => {
    if (peekOp('-') !== null) {
      at++
      const inner = parseFactor()
      return inner === null ? null : { kind: 'negate', inner }
    }
    if (peekOp('+') !== null) {
      at++
      return parseFactor()
    }
    const token = tokens[at]
    if (token === undefined) return null
    if (token.kind === 'op' && token.op === '(') {
      at++
      const inner = parseConcat()
      if (inner === null || peekOp(')') === null) return null
      at++
      return inner
    }
    if (token.kind === 'column' || token.kind === 'number' || token.kind === 'text') {
      at++
      return token.kind === 'column'
        ? { kind: 'column', name: token.name }
        : token.kind === 'number'
          ? { kind: 'number', value: token.value }
          : { kind: 'text', value: token.value }
    }
    return null
  }
  const ast = parseConcat()
  return ast !== null && at === tokens.length ? ast : null
}

function evalPqNode(node: PqNode, columns: PqColumn[], row: (string | null)[]): string | number | null {
  switch (node.kind) {
    case 'column': {
      const i = columns.findIndex((c) => c.name.toLowerCase() === node.name.toLowerCase())
      return i >= 0 ? (row[i] ?? null) : null
    }
    case 'number':
      return node.value
    case 'text':
      return node.value
    case 'negate': {
      const value = pqNumber(evalPqNode(node.inner, columns, row))
      return value === null ? null : -value
    }
    case 'binary': {
      const left = evalPqNode(node.left, columns, row)
      const right = evalPqNode(node.right, columns, row)
      if (node.op === '&') {
        if (left === null || right === null) return null
        const text = (v: string | number) => (typeof v === 'number' ? formatPqNumber(v) : v)
        return text(left) + text(right)
      }
      const x = pqNumber(left)
      const y = pqNumber(right)
      if (x === null || y === null) return null
      const result = node.op === '+' ? x + y : node.op === '-' ? x - y : node.op === '*' ? x * y : y === 0 ? NaN : x / y
      return Number.isFinite(result) ? result : null
    }
  }
}

/**
 * A cell as a number: plain values as stored, plus the formatted shapes
 * an imported text column can carry (`$1,200.50`, `1.200,50`, `25%`,
 * `(1,200)`). `null` when the cell is blank or not a number.
 */
function pqNumber(value: string | number | null): number | null {
  if (value === null) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  let text = value.trim()
  if (text === '') return null
  let sign = 1
  if (text.startsWith('(') && text.endsWith(')')) {
    sign = -1
    text = text.slice(1, -1).trim()
  }
  let percent = false
  if (text.endsWith('%')) {
    percent = true
    text = text.slice(0, -1).trim()
  }
  // The sign may sit before the currency (-$1,200) or after it
  // ($-1,200); both spellings blanked / mis-filtered before.
  if (/^[+-]/.test(text)) {
    if (text.startsWith('-')) sign = -sign
    text = text.slice(1).trim()
  }
  text = text.replace(/^(?:[$€£]|Rp)\s*/i, '').replace(/\s/g, '')
  if (/^[+-]/.test(text)) {
    if (text.startsWith('-')) sign = -sign
    text = text.slice(1)
  }
  const hasDot = text.includes('.')
  const hasComma = text.includes(',')
  if (hasDot && hasComma) {
    // The last separator is the decimal one: 1,200.50 or 1.200,50.
    text =
      text.lastIndexOf(',') > text.lastIndexOf('.')
        ? text.replaceAll('.', '').replace(',', '.')
        : text.replaceAll(',', '')
  } else if (hasComma) {
    text = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replaceAll(',', '') : text.replace(',', '.')
  } else if (hasDot && /^\d{1,3}(\.\d{3}){2,}$/.test(text)) {
    text = text.replaceAll('.', '')
  }
  if (!/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text)) return null
  const parsed = sign * Number(text) * (percent ? 0.01 : 1)
  return Number.isFinite(parsed) ? parsed : null
}

function formatPqNumber(value: number): string {
  return String(Math.round(value * 1e10) / 1e10)
}

export type PqFilterOp = 'equals' | 'notEquals' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'notEmpty'

export function pqFilterRows(t: PqTable, index: number, op: PqFilterOp, value: string): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  const wanted = value.trim().toLowerCase()
  // A blank filter value means blank cells only: Number('') is 0, so
  // "equals (blank)" used to match every zero as well. Numbers compare
  // through pqNumber, so $1,200, 25% and 1.200,50 filter as numbers;
  // dates compare as instants, not as m/d/yyyy text.
  const wantedNum = wanted === '' ? null : pqNumber(value)
  const wantedDate = wanted === '' ? null : pqDateValue(value)
  next.rows = next.rows.filter((row) => {
    const cell = row[index]
    const text = (cell ?? '').trim()
    if (op === 'empty') return text === ''
    if (op === 'notEmpty') return text !== ''
    if (op === 'contains') return text.toLowerCase().includes(wanted)
    if (wanted === '') return op === 'equals' ? text === '' : op === 'notEquals' ? text !== '' : false
    const cellNum = text === '' ? null : pqNumber(text)
    const cellDate = text === '' ? null : pqDateValue(text)
    // A numeric/date filter against a cell with no such reading:
    // not equal, and no ordering (bad > 10 is not true). A date cell
    // has no numeric reading and a numeric cell no date reading, so
    // "greater than 0" must not match 2026-01-01 by text comparison.
    if (wantedNum !== null && cellNum === null) return op === 'notEquals'
    if (wantedNum === null && wantedDate !== null && cellDate === null) return op === 'notEquals'
    const cmp =
      wantedNum !== null && cellNum !== null
        ? Math.sign(cellNum - wantedNum)
        : wantedDate !== null && cellDate !== null
          ? Math.sign(cellDate - wantedDate)
          : text.toLowerCase() < wanted
            ? -1
            : text.toLowerCase() > wanted
              ? 1
              : 0
    switch (op) {
      case 'equals':
        return cmp === 0
      case 'notEquals':
        return cmp !== 0
      case 'gt':
        return cmp > 0
      case 'gte':
        return cmp >= 0
      case 'lt':
        return cmp < 0
      case 'lte':
        return cmp <= 0
      default:
        return true
    }
  })
  return next
}

export function pqSortRows(t: PqTable, index: number, direction: 'asc' | 'desc'): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  const sign = direction === 'asc' ? 1 : -1
  // Numbers sort as numbers even when formatted ($1,200, 25%), dates
  // as instants (12/31/2025 before 01/01/2026); blanks and text in a
  // numeric column stay last in both directions.
  const key = (v: string): { rank: number; value: number } => {
    const n = pqNumber(v)
    if (n !== null) return { rank: 0, value: n }
    const d = pqDateValue(v)
    if (d !== null) return { rank: 1, value: d }
    return { rank: 2, value: 0 }
  }
  next.rows.sort((a, b) => {
    const x = (a[index] ?? '').trim()
    const y = (b[index] ?? '').trim()
    if (x === '' && y === '') return 0
    if (x === '') return 1
    if (y === '') return -1
    const kx = key(x)
    const ky = key(y)
    if (kx.rank !== ky.rank) return kx.rank - ky.rank
    if (kx.rank < 2) return sign * (kx.value - ky.value)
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
    // 1, 1.0 and $1 are one value; text keys stay case-insensitive.
    const cellKey = (c: string | null) => {
      const text = (c ?? '').trim()
      const n = text === '' ? null : pqNumber(text)
      if (n !== null) return `n:${n}`
      // 2026-01-01 and 1/1/2026 are one date value.
      const d = text === '' ? null : pqDateValue(text)
      return d !== null ? `d:${d}` : text.toLowerCase()
    }
    const key = index === undefined || index < 0 || index >= t.columns.length
      ? row.map(cellKey).join('\u0000')
      : cellKey(row[index])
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
  // A whitespace-only whole-cell find trimmed to '' and matched
  // every blank cell; as a substring it is a real search (replace
  // the spaces), so only the whole-cell form refuses it.
  if (index < 0 || index >= t.columns.length || find === '' || (wholeCell && find.trim() === '')) return t
  const next = clone(t)
  for (const row of next.rows) {
    const cell = row[index]
    if (cell === null) continue
    if (wholeCell) {
      if (cell.trim().toLowerCase() === find.trim().toLowerCase()) {
        row[index] = replace === '' ? null : replace
      }
    } else {
      // Substring replace matches the whole-cell rule: case-insensitive,
      // and a cell emptied by the replace becomes blank, not ''.
      const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const next = cell.replace(new RegExp(escaped, 'gi'), () => replace)
      row[index] = next === '' ? null : next
    }
  }
  return next
}


// -------------------------------------------------------------------------------------------------
// More ribbon transforms (Transform / Add column tabs of Power Query):
// text cleanup, blank-row removal, keep-top, duplicate/move column and
// fill down/up. Same contract as above: a new table, or the same table
// when nothing would change (the dialog then says so instead of adding
// a step).
// -------------------------------------------------------------------------------------------------

export type PqTextTransform = 'trim' | 'clean' | 'lowercase' | 'uppercase' | 'capitalize'

/** Text.Transform / Text.Trim / Text.Clean over one column. Clean drops
 * control characters (tab/newline included, as M does); capitalize is
 * Text.Proper (first letter of each word up, the rest down). */
export function pqTransformText(t: PqTable, index: number, kind: PqTextTransform): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const apply = (v: string): string => {
    switch (kind) {
      case 'trim':
        return v.trim()
      case 'clean':
        return v.replace(/[\u0000-\u001f\u007f]/g, '')
      case 'lowercase':
        return v.toLowerCase()
      case 'uppercase':
        return v.toUpperCase()
      case 'capitalize':
        return v.toLowerCase().replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
    }
  }
  const next = clone(t)
  for (const row of next.rows) {
    const v = row[index]
    if (v !== null) row[index] = apply(v)
  }
  return next
}

/** Remove blank rows: every cell blank (null or whitespace). */
export function pqRemoveBlankRows(t: PqTable): PqTable {
  const next = clone(t)
  next.rows = next.rows.filter((row) => row.some((v) => v !== null && v.trim() !== ''))
  return next
}

/** Keep the top `count` rows (Table.FirstN). A count at or past the
 * row count, or not a positive whole number, changes nothing. */
export function pqKeepTopRows(t: PqTable, count: number): PqTable {
  if (!Number.isInteger(count) || count < 0 || count >= t.rows.length) return t
  const next = clone(t)
  next.rows = next.rows.slice(0, count)
  return next
}

/** Duplicate a column after itself, named "Name - Copy", "Name - Copy 2", … */
export function pqDuplicateColumn(t: PqTable, index: number): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const taken = new Set(t.columns.map((c) => c.name.toLowerCase()))
  let name = `${t.columns[index].name} - Copy`
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${t.columns[index].name} - Copy ${n}`
  const next = clone(t)
  next.columns.splice(index + 1, 0, { name, type: t.columns[index].type })
  for (const row of next.rows) row.splice(index + 1, 0, row[index])
  return next
}

/** Move a column one place left/right; at the edge nothing changes. */
export function pqMoveColumn(t: PqTable, index: number, direction: 'left' | 'right'): PqTable {
  const target = direction === 'left' ? index - 1 : index + 1
  if (index < 0 || index >= t.columns.length || target < 0 || target >= t.columns.length) return t
  const next = clone(t)
  const swap = <T,>(arr: T[]) => {
    const tmp = arr[index]
    arr[index] = arr[target]
    arr[target] = tmp
  }
  swap(next.columns)
  for (const row of next.rows) swap(row)
  return next
}

/** Fill down/up (Table.FillDown/FillUp): blanks take the nearest
 * non-blank value above (down) or below (up). Leading blanks in a
 * fill-down (trailing in fill-up) stay blank. */
export function pqFill(t: PqTable, index: number, direction: 'down' | 'up'): PqTable {
  if (index < 0 || index >= t.columns.length) return t
  const next = clone(t)
  let carry: string | null = null
  const order = direction === 'down' ? next.rows : [...next.rows].reverse()
  for (const row of order) {
    const v = row[index]
    if (v === null || v.trim() === '') {
      if (carry !== null) row[index] = carry
    } else {
      carry = v
    }
  }
  return next
}

// -------------------------------------------------------------------------------------------------
// Applied steps persistence. Close & Apply writes the transformed rows
// into the table, but the step list itself lived only in the dialog:
// reopening Power Query (or reloading the page) showed "No changes
// yet" for a table that had been transformed. The M query is
// regenerated from the rows on every apply (and a PBIX model cannot be
// written back at all), so the steps cannot ride inside the file;
// they are kept per document + table in this browser, like the
// per-visual styles, and restored when the dialog reopens.
// -------------------------------------------------------------------------------------------------

const PQ_STEPS_KEY = 'powerbin.powerQuerySteps'

type PqStepsMap = Record<string, string[]>

function pqStepsMap(): PqStepsMap {
  try {
    const parsed = JSON.parse(localStorage.getItem(PQ_STEPS_KEY) ?? '{}') as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const map: PqStepsMap = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) map[key] = value.filter((v): v is string => typeof v === 'string')
    }
    return map
  } catch {
    return {}
  }
}

function pqStepsStore(map: PqStepsMap): void {
  try {
    localStorage.setItem(PQ_STEPS_KEY, JSON.stringify(map))
  } catch {
    // Storage blocked: steps stay session-only, as before.
  }
}

/** Storage key for one table's steps: document scope + table name. */
export function pqStepsKey(scope: string | null, tableName: string): string | null {
  return scope && tableName ? JSON.stringify([scope, tableName]) : null
}

/** Steps applied to this table in earlier sessions, oldest first. */
export function loadPqSteps(scope: string | null, tableName: string): string[] {
  const key = pqStepsKey(scope, tableName)
  return key ? [...(pqStepsMap()[key] ?? [])] : []
}

/** Appends a Close & Apply's steps to the stored list; returns the full list. */
export function appendPqSteps(scope: string | null, tableName: string, steps: string[]): string[] {
  const key = pqStepsKey(scope, tableName)
  if (!key || steps.length === 0) return loadPqSteps(scope, tableName)
  const map = pqStepsMap()
  map[key] = [...(map[key] ?? []), ...steps]
  pqStepsStore(map)
  return [...map[key]]
}

/**
 * Removes one Close & Apply's steps from the stored list (Undo of
 * that apply): only when they are still the newest stored steps, so
 * a later apply's steps are never dropped by an older undo.
 */
export function removePqSteps(scope: string | null, tableName: string, steps: string[]): string[] {
  const key = pqStepsKey(scope, tableName)
  if (!key || steps.length === 0) return loadPqSteps(scope, tableName)
  const map = pqStepsMap()
  const stored = map[key] ?? []
  const tail = stored.slice(stored.length - steps.length)
  if (tail.length !== steps.length || tail.some((s, i) => s !== steps[i])) return [...stored]
  map[key] = stored.slice(0, stored.length - steps.length)
  if (map[key].length === 0) delete map[key]
  pqStepsStore(map)
  return [...(map[key] ?? [])]
}

/** Drops a table's stored steps (its content was replaced outside Power Query). */
export function clearPqSteps(scope: string | null, tableName: string): void {
  const key = pqStepsKey(scope, tableName)
  if (!key) return
  const map = pqStepsMap()
  if (!(key in map)) return
  delete map[key]
  pqStepsStore(map)
}

/** Moves a table's stored steps to its new name (table rename): the
 * steps belong to the table, not to the name a later table reuses. */
export function renamePqSteps(scope: string | null, fromTable: string, toTable: string): void {
  const from = pqStepsKey(scope, fromTable)
  const to = pqStepsKey(scope, toTable)
  if (!from || !to || from === to) return
  const map = pqStepsMap()
  if (!(from in map)) return
  map[to] = [...(map[to] ?? []), ...map[from]]
  delete map[from]
  pqStepsStore(map)
}

/** Moves stored steps when the document's scope changes (draft materialisation). */
export function migratePqSteps(fromScope: string | null, toScope: string | null): void {
  if (!fromScope || !toScope || fromScope === toScope) return
  const map = pqStepsMap()
  let changed = false
  for (const key of Object.keys(map)) {
    try {
      const [scope, table] = JSON.parse(key) as [string, string]
      if (scope !== fromScope) continue
      const next = pqStepsKey(toScope, table)
      if (!next) continue
      map[next] = [...(map[next] ?? []), ...map[key]]
      delete map[key]
      changed = true
    } catch {
      // Not a steps key this version wrote; leave it.
    }
  }
  if (changed) pqStepsStore(map)
}
