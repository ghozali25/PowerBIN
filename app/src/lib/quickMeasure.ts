// Quick measure templates (Home / Modeling / Measure tools → Quick measure):
// simple, honest DAX built from the selected measure or numeric column, as in
// BIcraft's enabled-by-state command scheme — the menu only offers templates
// the current selection can actually feed, and time-intelligence templates
// only when the model has a marked date table with a key date column.

import type { ColumnDto, MeasureDto, TableDto } from './bindings.ts'
import { isDateTable, markedDateColumn } from './modeling.ts'

export interface QuickMeasure {
  id: string
  label: string
  /** New measure name (uniquified by the caller against the model). */
  name: string
  expression: string
  /** Home table for the new measure. */
  table: string
}

const NUMERIC = new Set(['int64', 'double', 'decimal'])
const quoteTable = (name: string) => `'${name.replace(/'/g, "''")}'`
const quoteColumn = (name: string) => `[${name.replace(/]/g, ']]')}]`
const quoteMeasure = (name: string) => `[${name.replace(/]/g, ']]')}]`

/** The model's marked date table and its key date column, if any. */
export function dateColumnOf(tables: TableDto[]): { table: string; column: string } | null {
  for (const t of tables) {
    if (!isDateTable(t)) continue
    const column = markedDateColumn(t)
    if (column) return { table: t.name, column }
  }
  return null
}

/**
 * Templates for the selection: a measure gets share-of-total and (with a date
 * table) YTD / previous-year / YoY %; a numeric column gets aggregations.
 * Anything else gets none (the ribbon explains why instead).
 */
export function quickMeasures(
  selection: { kind: 'measure'; measure: MeasureDto; table: TableDto } | { kind: 'column'; column: ColumnDto; table: TableDto } | { kind: 'table'; table: TableDto } | null,
  tables: TableDto[],
): QuickMeasure[] {
  if (!selection || selection.kind === 'table') return []
  const date = dateColumnOf(tables)
  const dateRef = date ? `${quoteTable(date.table)}${quoteColumn(date.column)}` : null
  if (selection.kind === 'column') {
    const { column, table } = selection
    if (!NUMERIC.has(column.dataType) || column.kind === 'rowNumber') return []
    const ref = `${quoteTable(table.name)}${quoteColumn(column.name)}`
    const out: QuickMeasure[] = [
      { id: 'total', label: `Total ${column.name}`, name: `Total ${column.name}`, expression: `SUM(${ref})`, table: table.name },
      { id: 'average', label: `Average ${column.name}`, name: `Average ${column.name}`, expression: `AVERAGE(${ref})`, table: table.name },
      { id: 'max', label: `Max ${column.name}`, name: `Max ${column.name}`, expression: `MAX(${ref})`, table: table.name },
      { id: 'distinct', label: `Distinct count of ${column.name}`, name: `${column.name} distinct count`, expression: `DISTINCTCOUNT(${ref})`, table: table.name },
    ]
    if (dateRef) {
      out.push({
        id: 'ytd',
        label: `${column.name} YTD`,
        name: `${column.name} YTD`,
        expression: `TOTALYTD(SUM(${ref}), ${dateRef})`,
        table: table.name,
      })
    }
    return out
  }
  const { measure, table } = selection
  const ref = quoteMeasure(measure.name)
  const out: QuickMeasure[] = [
    {
      id: 'share',
      label: `${measure.name} % of total`,
      name: `${measure.name} % of total`,
      expression: `DIVIDE(${ref}, CALCULATE(${ref}, ALLSELECTED()))`,
      table: table.name,
    },
  ]
  if (dateRef) {
    out.push(
      { id: 'ytd', label: `${measure.name} YTD`, name: `${measure.name} YTD`, expression: `TOTALYTD(${ref}, ${dateRef})`, table: table.name },
      {
        id: 'py',
        label: `${measure.name} previous year`,
        name: `${measure.name} PY`,
        expression: `CALCULATE(${ref}, SAMEPERIODLASTYEAR(${dateRef}))`,
        table: table.name,
      },
      {
        id: 'yoy',
        label: `${measure.name} YoY %`,
        name: `${measure.name} YoY %`,
        expression: `DIVIDE(${ref} - CALCULATE(${ref}, SAMEPERIODLASTYEAR(${dateRef})), CALCULATE(${ref}, SAMEPERIODLASTYEAR(${dateRef})))`,
        table: table.name,
      },
    )
  }
  return out
}

/** Why Quick measure cannot run for this selection, or `null` when it can. */
export function quickMeasureBlocker(
  selection: Parameters<typeof quickMeasures>[0],
  tables: TableDto[],
  editable: boolean,
): string | null {
  if (!editable) return 'Quick measure needs a document with a local model'
  if (!selection) return 'Select a measure or a numeric column in the Data pane first'
  if (selection.kind === 'table') return 'Select a measure or a numeric column of the table first'
  if (quickMeasures(selection, tables).length === 0) return 'Quick measure needs a measure or a numeric column'
  return null
}

/** `name`, or `name 2`, `name 3`, … when a measure already has it. */
export function uniqueMeasureName(name: string, tables: TableDto[]): string {
  const taken = new Set(tables.flatMap((t) => t.measures.map((m) => m.name.toLowerCase())))
  if (!taken.has(name.toLowerCase())) return name
  for (let i = 2; ; i++) {
    const candidate = `${name} ${i}`
    if (!taken.has(candidate.toLowerCase())) return candidate
  }
}
