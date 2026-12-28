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
  const numeric = values.every((v) => v === null || /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v))
  const whole = numeric && values.every((v) => v === null || /^[+-]?\d+$/.test(v))
  next.columns.push({ name: trimmed, type: whole ? 'wholeNumber' : numeric ? 'decimalNumber' : 'text' })
  next.rows.forEach((row, i) => row.push(values[i]))
  return next
}

/** Why `pqAddColumn` would not add the column, or `null` when it will. */
export function pqAddColumnProblem(t: PqTable, name: string, expression: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Enter a name for the new column.'
  if (t.columns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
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

/** Drops a table's stored steps (its content was replaced outside Power Query). */
export function clearPqSteps(scope: string | null, tableName: string): void {
  const key = pqStepsKey(scope, tableName)
  if (!key) return
  const map = pqStepsMap()
  if (!(key in map)) return
  delete map[key]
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
