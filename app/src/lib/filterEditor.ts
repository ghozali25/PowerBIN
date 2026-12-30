// Filters pane card editor: pure state, mode/operator availability by
// field type, payload building for `report.filter.set`, and the
// draft-key/scoping rules that keep one card's draft out of another
// document, page or visual. The Svelte pane renders this; tests pin it.

export type FilterMode = 'categorical' | 'advanced' | 'between' | 'relative'
export type FilterScopeName = 'report' | 'page' | 'visual'

/** The structured editor state the backend sends per card (`FilterDto.editor`). */
export interface FilterEditorState {
  mode: string
  dataType: string | null
  isMeasure: boolean
  values: string[]
  valuesTruncated: boolean
  inverted: boolean
  advanced: { logic: string; conditions: Array<{ operator: string; value: string | null }> } | null
  between: { lower: string; upper: string } | null
  relative: { anchor: string; duration: number; period: string; includeToday: boolean } | null
}

/** What the pane sends to `report.filter.set` (minus doc/report/page/visual/filter). */
export type FilterSetPayload =
  | { mode: 'categorical'; values: string[]; inverted: boolean }
  | {
      mode: 'advanced'
      operator: string
      value?: string
      logic?: string
      operator2?: string
      value2?: string
    }
  | { mode: 'between'; lower: string; upper: string }
  | { mode: 'relative'; anchor: string; duration: number; period: string; includeToday: boolean }

export interface FilterDraft {
  mode: FilterMode
  /** Categorical checked/typed values, in selection order. */
  values: string[]
  inverted: boolean
  operator: string
  value: string
  logic: 'and' | 'or'
  useSecond: boolean
  operator2: string
  value2: string
  lower: string
  upper: string
  anchor: 'last' | 'next' | 'this'
  duration: number
  period: string
  includeToday: boolean
}

const NUMERIC = new Set(['int64', 'double', 'decimal'])
export const isNumericType = (dataType: string | null) => dataType != null && NUMERIC.has(dataType)
export const isDateType = (dataType: string | null) => dataType === 'dateTime'
export const isTextType = (dataType: string | null) =>
  dataType == null || dataType === 'string' || dataType === 'automatic' || dataType === 'variant'

/**
 * The card modes Power BI offers for this field: Basic (categorical)
 * for columns, Advanced everywhere, Between for numbers/dates,
 * Relative for dates. A measure filters by value, so no Basic.
 */
export function filterModes(editor: Pick<FilterEditorState, 'dataType' | 'isMeasure'>): FilterMode[] {
  const modes: FilterMode[] = []
  if (!editor.isMeasure) modes.push('categorical')
  modes.push('advanced')
  if (isNumericType(editor.dataType) || isDateType(editor.dataType)) modes.push('between')
  if (isDateType(editor.dataType)) modes.push('relative')
  return modes
}

export const MODE_LABELS: Record<FilterMode, string> = {
  categorical: 'Basic filtering',
  advanced: 'Advanced filtering',
  between: 'Between',
  relative: 'Relative date',
}

export interface OperatorOption {
  value: string
  label: string
  needsValue: boolean
}

/** Advanced operators for the field type, in Desktop's wording. */
export function advancedOperators(dataType: string | null): OperatorOption[] {
  const blank: OperatorOption[] = [
    { value: 'isBlank', label: 'is blank', needsValue: false },
    { value: 'isNotBlank', label: 'is not blank', needsValue: false },
  ]
  if (isTextType(dataType)) {
    return [
      { value: 'contains', label: 'contains', needsValue: true },
      { value: 'doesNotContain', label: 'does not contain', needsValue: true },
      { value: 'startsWith', label: 'starts with', needsValue: true },
      { value: 'doesNotStartWith', label: 'does not start with', needsValue: true },
      { value: 'is', label: 'is', needsValue: true },
      { value: 'isNot', label: 'is not', needsValue: true },
      ...blank,
    ]
  }
  if (isDateType(dataType)) {
    return [
      { value: 'is', label: 'is', needsValue: true },
      { value: 'isNot', label: 'is not', needsValue: true },
      { value: 'lt', label: 'is before', needsValue: true },
      { value: 'lte', label: 'is on or before', needsValue: true },
      { value: 'gt', label: 'is after', needsValue: true },
      { value: 'gte', label: 'is on or after', needsValue: true },
      ...blank,
    ]
  }
  // Numbers, booleans and measures.
  const comparisons: OperatorOption[] =
    dataType === 'boolean'
      ? []
      : [
          { value: 'lt', label: 'is less than', needsValue: true },
          { value: 'lte', label: 'is less than or equal to', needsValue: true },
          { value: 'gt', label: 'is greater than', needsValue: true },
          { value: 'gte', label: 'is greater than or equal to', needsValue: true },
        ]
  return [
    { value: 'is', label: 'is', needsValue: true },
    { value: 'isNot', label: 'is not', needsValue: true },
    ...comparisons,
    ...blank,
  ]
}

export const RELATIVE_PERIODS: Array<{ value: string; label: string }> = [
  { value: 'days', label: 'Days' },
  { value: 'weeks', label: 'Weeks' },
  { value: 'calendarWeeks', label: 'Weeks (Calendar)' },
  { value: 'months', label: 'Months' },
  { value: 'calendarMonths', label: 'Months (Calendar)' },
  { value: 'years', label: 'Years' },
  { value: 'calendarYears', label: 'Years (Calendar)' },
  { value: 'minutes', label: 'Minutes' },
  { value: 'hours', label: 'Hours' },
]

/** Period label agreeing with the duration: "last 1 Day", "last 3
 *  Days", "this Day" (anchor `this` is always one period). */
export function relativePeriodLabel(period: string, duration: number, anchor: string): string {
  const label = RELATIVE_PERIODS.find((p) => p.value === period)?.label ?? period
  const singular = anchor === 'this' || duration === 1
  return singular ? label.replace(/s(?= \(|$)/, '') : label
}

/** The draft a card opens with: its current condition, in its current mode. */
export function draftFromEditor(editor: FilterEditorState): FilterDraft {
  const modes = filterModes(editor)
  const wanted = editor.mode as FilterMode
  const mode = modes.includes(wanted) ? wanted : modes[0]
  const [first, second] = editor.advanced?.conditions ?? []
  const dateValue = (v: string | null | undefined) =>
    isDateType(editor.dataType) && v ? v.slice(0, 10) : (v ?? '')
  const boolValue = (v: string | null | undefined) =>
    editor.dataType === 'boolean' && !v ? 'true' : dateValue(v)
  const operators = advancedOperators(editor.dataType)
  const fallbackOperator = operators[0]?.value ?? 'is'
  return {
    mode,
    values: [...editor.values],
    inverted: editor.inverted,
    operator: first?.operator ?? fallbackOperator,
    value: boolValue(first?.value),
    logic: editor.advanced?.logic === 'or' ? 'or' : 'and',
    useSecond: second != null,
    operator2: second?.operator ?? fallbackOperator,
    value2: boolValue(second?.value),
    lower: dateValue(editor.between?.lower),
    upper: dateValue(editor.between?.upper),
    anchor:
      editor.relative?.anchor === 'next' || editor.relative?.anchor === 'this'
        ? editor.relative.anchor
        : 'last',
    duration: Math.max(1, editor.relative?.duration ?? 1),
    period: editor.relative?.period ?? 'days',
    includeToday: editor.relative?.includeToday ?? true,
  }
}

/**
 * Identity of one card's draft. Scope + filter name alone leaked: the
 * same card name on another page, on another visual, or in another
 * document inherited the draft typed elsewhere. The caller passes a
 * key naming document, report, page and visual.
 */
export function filterDraftKey(
  docKey: string,
  scope: FilterScopeName,
  filterName: string,
): string {
  return `${docKey}\0${scope}\0${filterName}`
}

/**
 * A stored draft is only reused while the card still shows the
 * condition it was drafted against (`baseSummary`); after an Apply,
 * undo, clear or a switch to a same-named card elsewhere, the editor
 * re-seeds from the card instead of resurrecting stale input.
 */
export function draftIsCurrent(
  stored: { baseSummary: string } | undefined,
  summary: string,
): boolean {
  return stored != null && stored.baseSummary === summary
}

/**
 * Identity of the condition a draft was drafted against: the full
 * editor state, not the card summary. The summary is truncated
 * (long IN lists, long bounds), so two different conditions can
 * share one summary string — a Between draft typed against January
 * resurfaced after the card moved to June under the same truncated
 * summary, and Apply would have re-sent the stale bounds.
 */
export function draftBaseKey(editor: FilterEditorState): string {
  return JSON.stringify([
    editor.mode,
    editor.dataType,
    editor.isMeasure,
    editor.values,
    editor.valuesTruncated,
    editor.inverted,
    editor.advanced,
    editor.between,
    editor.relative,
  ])
}

/** Validation message for a draft, or null when it can be applied. */
export function draftError(draft: FilterDraft, editor: FilterEditorState): string | null {
  switch (draft.mode) {
    case 'categorical':
      if (editor.valuesTruncated && editor.mode === 'categorical') {
        return 'This card holds more values than the editor can list; clear it or switch mode instead of applying a partial list.'
      }
      return null
    case 'advanced': {
      const operators = advancedOperators(editor.dataType)
      const check = (operator: string, value: string, which: string) => {
        const option = operators.find((o) => o.value === operator)
        if (!option) return `Choose ${which} operator.`
        if (option.needsValue && !value.trim()) return `Enter ${which} value.`
        if (option.needsValue && isNumericType(editor.dataType) && !Number.isFinite(Number(value.replace(/,/g, ''))))
          return `Enter ${which} value as a number.`
        if (option.needsValue && isDateType(editor.dataType) && !isValidDate(value.trim()))
          return `Enter ${which} value as a date.`
        return null
      }
      return (
        check(draft.operator, draft.value, 'a') ??
        (draft.useSecond ? check(draft.operator2, draft.value2, 'the second') : null)
      )
    }
    case 'between': {
      if (!draft.lower.trim() || !draft.upper.trim()) return 'Enter both bounds.'
      if (isNumericType(editor.dataType) && [draft.lower, draft.upper].some((v) => !Number.isFinite(Number(v.replace(/,/g, '')))))
        return 'Enter both bounds as numbers.'
      if (isDateType(editor.dataType) && [draft.lower, draft.upper].some((v) => !isValidDate(v.trim())))
        return 'Enter both bounds as dates.'
      const lo = boundKey(draft.lower)
      const hi = boundKey(draft.upper)
      if (lo != null && hi != null && lo > hi) return 'The lower bound is after the upper bound.'
      return null
    }
    case 'relative':
      if (draft.anchor !== 'this' && (!Number.isFinite(draft.duration) || draft.duration < 1)) {
        return 'Enter a duration of at least 1.'
      }
      if (draft.anchor !== 'this' && !Number.isInteger(draft.duration)) {
        return 'Enter a whole number of periods.'
      }
      return null
  }
}

/** A real calendar date in `yyyy-mm-dd` form (2026-99-99 is not one). */
function isValidDate(text: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

/**
 * The draft still describes the card's current condition: Apply and
 * Clear would send the same state again and churn auto-save on a
 * published dashboard, so the pane disables them.
 */
export function draftIsUnchanged(draft: FilterDraft, editor: FilterEditorState): boolean {
  return JSON.stringify(draftPayload(draft)) === JSON.stringify(draftPayload(draftFromEditor(editor)))
}

function boundKey(text: string): number | null {
  const t = text.trim()
  const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(t)
  if (date) return Date.UTC(+date[1], +date[2] - 1, +date[3])
  const n = Number(t.replace(/,/g, ''))
  return Number.isFinite(n) && t !== '' ? n : null
}

/** The `report.filter.set` payload for a valid draft. */
export function draftPayload(draft: FilterDraft): FilterSetPayload {
  switch (draft.mode) {
    case 'categorical':
      return { mode: 'categorical', values: [...draft.values], inverted: draft.inverted }
    case 'advanced': {
      const payload: Extract<FilterSetPayload, { mode: 'advanced' }> = {
        mode: 'advanced',
        operator: draft.operator,
      }
      if (draft.value.trim()) payload.value = draft.value.trim()
      if (draft.useSecond) {
        payload.logic = draft.logic
        payload.operator2 = draft.operator2
        if (draft.value2.trim()) payload.value2 = draft.value2.trim()
      }
      return payload
    }
    case 'between':
      return { mode: 'between', lower: draft.lower.trim(), upper: draft.upper.trim() }
    case 'relative':
      return {
        mode: 'relative',
        anchor: draft.anchor,
        duration: Math.max(1, Math.floor(draft.duration) || 1),
        period: draft.period,
        includeToday: draft.includeToday,
      }
  }
}

/**
 * Distinct values for the Basic checklist, with any selected value the
 * distinct list does not hold (truncated list, value since removed)
 * kept as its own checked entry, so Apply never drops it silently.
 * `(Blank)` sorts first, as in Desktop.
 */
export function checklistValues(distinct: readonly string[], selected: readonly string[]): string[] {
  const seen = new Set(distinct)
  const extra = selected.filter((v) => !seen.has(v))
  const all = [...extra, ...distinct]
  return all.sort((a, b) =>
    a === '(Blank)' ? -1 : b === '(Blank)' ? 1 : a.localeCompare(b, undefined, { numeric: true }),
  )
}

/** Toggle one checklist value, keeping selection order stable. */
export function toggleValue(values: readonly string[], value: string, on: boolean): string[] {
  if (on) return values.includes(value) ? [...values] : [...values, value]
  return values.filter((v) => v !== value)
}

/**
 * `Table[Column]` / `'Table Name'[Column]` / `Table[Column]]x]` →
 * table + column for the distinct-values lookup; null for measures,
 * hierarchy levels and anything else without a plain column.
 */
export function parseColumnRef(field: string | null): { table: string; column: string } | null {
  if (!field) return null
  const quoted = /^'((?:[^']|'')+)'\[((?:[^\]]|\]\])+)\]$/.exec(field.trim())
  if (quoted) {
    return { table: quoted[1].replace(/''/g, "'"), column: quoted[2].replace(/\]\]/g, ']') }
  }
  const plain = /^([^\[\]']+)\[((?:[^\]]|\]\])+)\]$/.exec(field.trim())
  if (plain) return { table: plain[1].trim(), column: plain[2].replace(/\]\]/g, ']') }
  return null
}

/**
 * Whether a card can be edited from the pane. Reading (view) mode
 * edits unlocked cards, as in Power BI; locked cards are authoring
 * only. `canEdit` is the authoring gate, `canFilterEdit` the wider
 * one (backend + local model + not the read-only sample).
 */
export function cardEditable(opts: {
  canEdit: boolean
  canFilterEdit: boolean
  locked: boolean
  mode: string
}): boolean {
  if (!opts.canFilterEdit) return false
  if (opts.mode === 'other') return false
  if (opts.locked && !opts.canEdit) return false
  return true
}
