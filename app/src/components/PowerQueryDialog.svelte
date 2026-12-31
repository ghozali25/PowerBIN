<script lang="ts">
  import { untrack } from 'svelte'
  import Icon from './Icon.svelte'
  import QueriesView from './views/QueriesView.svelte'
  import type { ModelTreeDto } from '../lib/bindings'
  import { enterDataParams, isEnterDataTable, isTransformableTable, TYPE_OPTIONS, typeLabel } from '../lib/enterData'
  import { sanitizeMessage } from '../lib/errors'
  import { modal } from '../lib/modal'
  import { ops, type EnterDataTypeParam } from '../lib/ops'
  import {
    appendPqSteps,
    loadPqSteps,
    pqAddColumn,
    pqAddColumnProblem,
    pqChangeType,
    pqDeleteColumn,
    pqDuplicateColumn,
    pqFill,
    pqFilterRows,
    pqInsertColumn,
    pqKeepTopRows,
    pqMoveColumn,
    pqRemoveBlankRows,
    pqRemoveDuplicates,
    pqRenameColumn,
    pqReplaceValues,
    pqSortRows,
    pqTransformText,
    type PqFilterOp,
    type PqTable,
  } from '../lib/powerQuery'

  // Home → Transform data: basic Power Query transforms for imported,
  // Enter-data and PBIX tables (delete/add/rename column, change type,
  // filter, sort, remove duplicates, replace values, Close & Apply),
  // plus the read-only M queries, parameters and DAX of the model. A
  // PBIX table's loaded rows are materialised; Close & Apply replaces
  // its source query with the transformed rows (said in the dialog).
  let {
    tree,
    docId = null,
    scope = null,
    initial,
    initialTable = null,
    canEdit = false,
    onapply,
    onclose,
  }: {
    tree: ModelTreeDto
    docId?: string | null
    /** Document identity for the stored applied steps (slug or path). */
    scope?: string | null
    /** Object to show first (a parameter for Edit parameters). */
    initial: number | null
    /** Table to transform first (the selected table); else the first. */
    initialTable?: number | null
    canEdit?: boolean
    onapply?: (
      tableId: number,
      content: ReturnType<typeof enterDataParams>,
      steps: string[],
      replacesSourceQuery: boolean,
    ) => Promise<string | null>
    onclose: () => void
  } = $props()

  let selected = $state<number | null>(untrack(() => initial))
  let mode = $state<'transform' | 'queries'>(untrack(() => (initial === null ? 'transform' : 'queries')))

  const editableTables = $derived(tree.tables.filter((t) => isTransformableTable(t)))
  /** The picked table came from a source query (PBIX/import), not
   * Enter data: applying replaces that query with static rows. */
  const replacesSourceQuery = $derived.by(() => {
    const picked = editableTables.find((t) => t.id === tableId)
    return picked !== undefined && !isEnterDataTable(picked)
  })
  let tableId = $state<number | null>(null)
  let table = $state.raw<PqTable | null>(null)
  let steps = $state<string[]>([])
  /** Steps applied in earlier sessions, restored on load: Close &
   * Apply wrote the transformed rows, but the list itself was
   * dialog-local and a reload showed "No changes yet". */
  let savedSteps = $state<string[]>([])
  let history = $state.raw<PqTable[]>([])
  let column = $state(0)
  let loading = $state(false)
  let applying = $state(false)
  let error = $state<string | null>(null)
  let notice = $state<string | null>(null)

  let renameTo = $state('')
  let newColumnName = $state('')
  let newColumnExpr = $state('')
  let filterOp = $state<PqFilterOp>('equals')
  let filterValue = $state('')
  let replaceFind = $state('')
  let keepTop = $state('')
  let replaceWith = $state('')

  const dirty = $derived(steps.length > 0)
  const currentName = $derived(editableTables.find((t) => t.id === tableId)?.name ?? '')

  let loadSeq = 0
  async function loadTable(id: number) {
    if (!docId) return
    const seq = ++loadSeq
    loading = true
    error = null
    try {
      const result = await ops.modelEnterDataGet({ docId, tableId: id })
      // A slower earlier load must not overwrite the table picked last.
      if (seq !== loadSeq) return
      if (!result.ok) {
        // Show the table that was picked (not the previous one under
        // its name) with the reason it could not load.
        tableId = id
        table = null
        steps = []
        savedSteps = []
        history = []
        error = sanitizeMessage(result.error)
        return
      }
      if (!result.value.enterData) {
        tableId = id
        table = null
        steps = []
        savedSteps = []
        history = []
        error = `'${result.value.name}' cannot be transformed here: its loaded rows cannot be materialised (binary columns, too many rows, data not loaded, or "View as" filtering is on). Its query stays read-only in the Queries tab.`
        return
      }
      tableId = id
      table = {
        columns: result.value.columns.map((c) => ({ name: c.name, type: c.dataType })),
        rows: result.value.rows.map((r) => [...r]),
      }
      steps = []
      savedSteps = loadPqSteps(scope, result.value.name)
      history = []
      notice = null
      column = 0
      renameTo = table.columns[0]?.name ?? ''
    } catch (e) {
      if (seq === loadSeq) {
        tableId = id
        table = null
        error = sanitizeMessage(e instanceof Error ? e.message : String(e))
      }
    } finally {
      if (seq === loadSeq) loading = false
    }
  }

  $effect(() => {
    if (mode === 'transform' && tableId === null && editableTables.length > 0) {
      const first = editableTables.find((t) => t.id === initialTable) ?? editableTables[0]
      void loadTable(first.id)
    }
  })

  /** Queries tab: show the transformed table's M partition, not the
   * first query in the model (its partition has no DoubleAmount). */
  function showQueries() {
    if (selected === null && tableId !== null) {
      const partition = editableTables.find((t) => t.id === tableId)?.partitions[0]
      if (partition) selected = partition.id
    }
    mode = 'queries'
  }

  function applyStep(label: string, next: PqTable, unchangedNotice?: string) {
    if (!table) return
    // A transform that changed nothing (sort already sorted, replace
    // found nothing, rename to the same/duplicate name, delete the
    // last column) used to add a step anyway — or silently do
    // nothing. Say so, and keep Close & Apply honest.
    const unchanged =
      next === table ||
      (next.columns.length === table.columns.length &&
        next.rows.length === table.rows.length &&
        next.columns.every((c, i) => c.name === table!.columns[i].name && c.type === table!.columns[i].type) &&
        next.rows.every((row, r) => row.every((v, c) => v === table!.rows[r][c])))
    if (unchanged) {
      notice = unchangedNotice ?? 'Nothing changed.'
      return
    }
    notice = null
    error = null
    history = [...history, table]
    table = next
    steps = [...steps, label]
    if (column >= next.columns.length) column = Math.max(0, next.columns.length - 1)
    renameTo = next.columns[column]?.name ?? ''
  }

  function removeDuplicates() {
    if (!table) return
    const name = table.columns[column]?.name ?? ''
    const next = pqRemoveDuplicates(table, column)
    const removed = table.rows.length - next.rows.length
    if (removed === 0) {
      notice = `No duplicates in ${name} — 0 rows removed.`
      return
    }
    applyStep(`Removed duplicates in ${name} (${removed} ${removed === 1 ? 'row' : 'rows'} removed)`, next)
    notice = `${removed} duplicate ${removed === 1 ? 'row' : 'rows'} removed by ${name}; ${next.rows.length} rows remain.`
  }

  function undoStep() {
    const previous = history.at(-1)
    if (!previous) return
    error = null
    notice = null
    history = history.slice(0, -1)
    steps = steps.slice(0, -1)
    table = previous
    if (column >= previous.columns.length) column = Math.max(0, previous.columns.length - 1)
    renameTo = previous.columns[column]?.name ?? ''
  }

  async function closeApply() {
    if (!table || tableId === null || !onapply || applying) return
    applying = true
    error = null
    try {
      const grid = {
        columns: table.columns.map((c) => ({ name: c.name, type: c.type })),
        rows: table.rows.map((r) => r.map((v) => v ?? '')),
      }
      const failed = await onapply(tableId, enterDataParams(grid), [...steps], replacesSourceQuery)
      if (failed) error = sanitizeMessage(failed)
      else {
        savedSteps = appendPqSteps(scope, currentName, [...steps])
        steps = []
        onclose()
      }
    } catch (e) {
      error = sanitizeMessage(e instanceof Error ? e.message : String(e))
    } finally {
      applying = false
    }
  }

  /** Switching table or closing with unapplied steps discards them:
   * refuse once with the reason instead of losing the transforms. */
  function guardDirty(): boolean {
    if (!dirty) return false
    error = 'Unapplied steps: Close & Apply to keep them, or Discard to drop them first.'
    return true
  }

  function requestClose() {
    if (!guardDirty()) onclose()
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      requestClose()
    }
  }
</script>

<div class="pq" role="dialog" aria-modal="true" aria-label="Power Query Editor" tabindex="-1" use:modal onkeydown={keydown}>
  <header>
    <Icon name="transformData" size={18} />
    <h2>Power Query Editor</h2>
    <div class="modes" role="tablist" aria-label="Power Query mode">
      <button role="tab" aria-selected={mode === 'transform'} class:active={mode === 'transform'} onclick={() => (mode = 'transform')}>Transform</button>
      <button role="tab" aria-selected={mode === 'queries'} class:active={mode === 'queries'} onclick={showQueries}>Queries</button>
    </div>
    <span class="note">
      {mode === 'transform'
        ? 'Transforms apply to PBIX, imported Excel/CSV and Enter data tables.'
        : "M queries, parameters and DAX, evaluated offline on Refresh."}
    </span>
    {#if mode === 'transform' && table}
      <button class="apply" disabled={!canEdit || applying || !dirty} onclick={closeApply}>
        {applying ? 'Applying…' : 'Close & Apply'}
      </button>
    {/if}
    <button class="close" onclick={requestClose} title="Close without applying (Esc)" aria-label="Close"><Icon name="close" size={16} /></button>
  </header>

  {#if mode === 'queries'}
    <div class="body">
      <QueriesView {tree} {docId} {selected} onselect={(id) => (selected = id)} />
    </div>
  {:else if editableTables.length === 0}
    <div class="empty">
      <p>No table to transform yet.</p>
      <p class="muted">Open a PBIX, use Home → Get data to import an Excel workbook, CSV, or Google Sheets link, or Enter data for a typed table. Then transform it here. Calculated and remote (DirectQuery) tables stay read-only.</p>
    </div>
  {:else}
    <div class="toolbar">
      <label>
        Table
        <select
          value={tableId ?? ''}
          onchange={(e) => {
            const select = e.currentTarget as HTMLSelectElement
            if (guardDirty()) {
              select.value = String(tableId ?? '')
              return
            }
            void loadTable(Number(select.value))
          }}
          disabled={loading || applying}
        >
          {#each editableTables as t (t.id)}
            <option value={t.id}>{t.name}</option>
          {/each}
        </select>
      </label>
      {#if table}
        <label>
          Column
          <select
            value={column}
            onchange={(e) => {
              column = Number((e.currentTarget as HTMLSelectElement).value)
              renameTo = table?.columns[column]?.name ?? ''
            }}
          >
            {#each table.columns as c, i (c.name)}
              <option value={i}>{c.name} ({typeLabel(c.type)})</option>
            {/each}
          </select>
        </label>
        <span class="rows">{table.rows.length} rows × {table.columns.length} columns</span>
      {/if}
      <span class="spacer"></span>
      <button disabled={!dirty || applying} onclick={undoStep}>Undo step</button>
      <button disabled={!dirty || applying} onclick={() => tableId !== null && void loadTable(tableId)}>Discard</button>
    </div>

    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    {#if notice}
      <p class="notice" role="status">{notice}</p>
    {/if}

    {#if replacesSourceQuery && table}
      <p class="notice" role="status">Close &amp; Apply replaces this table's source query with the {table.rows.length} transformed rows below. Refresh will no longer re-read the original source; Undo (Ctrl+Z) after applying brings the source query back.</p>
    {/if}

    {#if loading}
      <p class="empty muted">Loading table…</p>
    {:else if table}
      <div class="tools">
        <fieldset disabled={!canEdit || applying}>
          <legend>Column</legend>
          <div class="tool-row">
            <input bind:value={renameTo} aria-label="New column name" placeholder="New name" />
            <button onclick={() => table && applyStep(`Renamed ${table.columns[column].name} to ${renameTo.trim()}`, pqRenameColumn(table, column, renameTo), renameTo.trim() === '' ? 'Enter a new name first.' : renameTo.trim() === table.columns[column].name ? 'That is already the column name.' : `A column named '${renameTo.trim()}' already exists.`)}>Rename header</button>
            <button onclick={() => table && applyStep(`Removed column ${table.columns[column].name}`, pqDeleteColumn(table, column), 'A table keeps at least one column.')}>Delete column</button>
            <button onclick={() => table && applyStep(`Inserted column after ${table.columns[column].name}`, pqInsertColumn(table, column))}>Insert column</button>
          </div>
          <div class="tool-row">
            <label>
              Type
              <select
                value={table.columns[column]?.type}
                onchange={(e) => {
                  if (!table) return
                  const next = pqChangeType(table, column, (e.currentTarget as HTMLSelectElement).value as EnterDataTypeParam)
                  const blanked = table.rows.filter((row, r) => (row[column] ?? '').trim() !== '' && next.rows[r][column] === null).length
                  const before = steps.length
                  applyStep(`Changed type of ${table.columns[column].name}`, next)
                  if (blanked > 0 && steps.length > before) {
                    notice = `${blanked} ${blanked === 1 ? 'value' : 'values'} could not be read as the new type and ${blanked === 1 ? 'is' : 'are'} now blank. Undo step brings ${blanked === 1 ? 'it' : 'them'} back.`
                  }
                }}
              >
                {#each TYPE_OPTIONS as option (option.value)}
                  <option value={option.value}>{option.label}</option>
                {/each}
              </select>
            </label>
            <button onclick={() => table && applyStep(`Sorted by ${table.columns[column].name} ascending`, pqSortRows(table, column, 'asc'))}>Sort A→Z</button>
            <button onclick={() => table && applyStep(`Sorted by ${table.columns[column].name} descending`, pqSortRows(table, column, 'desc'))}>Sort Z→A</button>
            <button onclick={removeDuplicates} title="Keep the first row per value of the selected column">Remove duplicates</button>
          </div>
          <div class="tool-row">
            <button onclick={() => table && applyStep(`Duplicated column ${table.columns[column].name}`, pqDuplicateColumn(table, column))}>Duplicate column</button>
            <button onclick={() => table && applyStep(`Moved ${table.columns[column].name} left`, pqMoveColumn(table, column, 'left'), 'That column is already first.')}>Move left</button>
            <button onclick={() => table && applyStep(`Moved ${table.columns[column].name} right`, pqMoveColumn(table, column, 'right'), 'That column is already last.')}>Move right</button>
            <button onclick={() => table && applyStep(`Filled down ${table.columns[column].name}`, pqFill(table, column, 'down'), 'No blank below a value to fill.')}>Fill down</button>
            <button onclick={() => table && applyStep(`Filled up ${table.columns[column].name}`, pqFill(table, column, 'up'), 'No blank above a value to fill.')}>Fill up</button>
          </div>
          <div class="tool-row">
            <button onclick={() => table && applyStep(`Trimmed ${table.columns[column].name}`, pqTransformText(table, column, 'trim'))}>Trim</button>
            <button onclick={() => table && applyStep(`Cleaned ${table.columns[column].name}`, pqTransformText(table, column, 'clean'))}>Clean</button>
            <button onclick={() => table && applyStep(`Lowercased ${table.columns[column].name}`, pqTransformText(table, column, 'lowercase'))}>lowercase</button>
            <button onclick={() => table && applyStep(`Uppercased ${table.columns[column].name}`, pqTransformText(table, column, 'uppercase'))}>UPPERCASE</button>
            <button onclick={() => table && applyStep(`Capitalized ${table.columns[column].name}`, pqTransformText(table, column, 'capitalize'))}>Capitalize Each Word</button>
          </div>
        </fieldset>

        <fieldset disabled={!canEdit || applying}>
          <legend>Filter rows</legend>
          <div class="tool-row">
            <select bind:value={filterOp} aria-label="Filter operator">
              <option value="equals">equals</option>
              <option value="notEquals">does not equal</option>
              <option value="contains">contains</option>
              <option value="gt">greater than</option>
              <option value="gte">greater than or equal</option>
              <option value="lt">less than</option>
              <option value="lte">less than or equal</option>
              <option value="empty">is empty</option>
              <option value="notEmpty">is not empty</option>
            </select>
            <input bind:value={filterValue} aria-label="Filter value" placeholder="Value" disabled={filterOp === 'empty' || filterOp === 'notEmpty'} />
            <button onclick={() => table && applyStep(`Filtered ${table.columns[column].name} ${{ equals: 'equals', notEquals: 'does not equal', contains: 'contains', gt: 'greater than', gte: 'greater than or equal', lt: 'less than', lte: 'less than or equal', empty: 'is empty', notEmpty: 'is not empty' }[filterOp]}${filterOp === 'empty' || filterOp === 'notEmpty' ? '' : ` ${filterValue.trim() === '' ? '(blank)' : filterValue}`}`, pqFilterRows(table, column, filterOp, filterValue), 'Every row already matches that filter — 0 rows removed.')}>Filter</button>
          </div>
          <div class="tool-row">
            <input bind:value={replaceFind} aria-label="Find value" placeholder="Find" />
            <input bind:value={replaceWith} aria-label="Replace with" placeholder="Replace with" />
            <button onclick={() => table && applyStep(`Replaced ${replaceFind} in ${table.columns[column].name}`, pqReplaceValues(table, column, replaceFind, replaceWith), replaceFind.trim() === '' ? 'Enter a value to find first.' : `'${replaceFind}' does not occur in ${table.columns[column].name}.`)}>Replace values</button>
          </div>
        </fieldset>

        <fieldset disabled={!canEdit || applying}>
          <legend>Rows</legend>
          <div class="tool-row">
            <button onclick={() => {
              if (!table) return
              const next = pqRemoveBlankRows(table)
              const removed = table.rows.length - next.rows.length
              if (removed === 0) { notice = 'No blank rows — 0 rows removed.'; return }
              applyStep(`Removed blank rows (${removed} ${removed === 1 ? 'row' : 'rows'} removed)`, next)
            }}>Remove blank rows</button>
          </div>
          <div class="tool-row">
            <input bind:value={keepTop} aria-label="Rows to keep" placeholder="Rows to keep" inputmode="numeric" />
            <button onclick={() => {
              if (!table) return
              const count = Number(keepTop.trim())
              if (keepTop.trim() === '' || !Number.isInteger(count) || count < 0) { notice = 'Enter a whole number of rows to keep (0 or more).'; return }
              applyStep(`Kept top ${count} ${count === 1 ? 'row' : 'rows'}`, pqKeepTopRows(table, count), `The table already has ${table.rows.length} rows.`)
            }}>Keep top rows</button>
          </div>
        </fieldset>

        <fieldset disabled={!canEdit || applying}>
          <legend>Add column</legend>
          <div class="tool-row">
            <input bind:value={newColumnName} aria-label="New column name" placeholder="Name" />
            <input class="expr" bind:value={newColumnExpr} aria-label="Column expression" placeholder="[Sales] * [Qty]" />
            <button
              onclick={() => {
                if (!table) return
                const owner = tree.tables.find((t) => t.id === tableId)
                const taken = owner
                  ? [...owner.columns.map((c) => c.name), ...owner.measures.map((m) => m.name)]
                  : []
                const problem = pqAddColumnProblem(table, newColumnName, newColumnExpr, taken)
                if (problem) {
                  // Keep the typed name/expression so it can be fixed;
                  // nothing is added, so Close & Apply cannot persist a
                  // blank column.
                  error = problem
                  return
                }
                error = null
                applyStep(
                  `Added column ${newColumnName.trim()} = ${newColumnExpr.trim()}`,
                  pqAddColumn(table, newColumnName, newColumnExpr),
                )
                newColumnName = ''
                newColumnExpr = ''
              }}>Add column</button>
          </div>
          <p class="hint">Expression: [Profit] / [Sales], [A] + - * / [B] with parentheses, or [First] &amp; " " &amp; [Last]. Close &amp; Apply saves the column with the table.</p>
        </fieldset>
      </div>

      <div class="preview">
        <div class="grid-wrap">
          <table>
            <thead>
              <tr>
                <th class="row-num" aria-label="Row number">#</th>
                {#each table.columns as c, i (c.name)}
                  <th class:selected={i === column}>
                    <button onclick={() => { column = i; renameTo = c.name }}>{c.name}<span>{typeLabel(c.type)}</span></button>
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each table.rows.slice(0, 100) as row, r (r)}
                <tr>
                  <td class="row-num">{r + 1}</td>
                  {#each table.columns as c, i (c.name)}
                    <td class:selected={i === column} class:blank={row[i] === null || row[i] === ''} title={row[i] ?? ''}>{row[i] ?? ''}</td>
                  {/each}
                </tr>
              {/each}
            </tbody>
          </table>
          {#if table.rows.length > 100}
            <p class="hint">Showing first 100 of {table.rows.length} rows.</p>
          {/if}
        </div>
        <aside class="steps" aria-label="Applied steps">
          <h3>Applied steps</h3>
          {#if savedSteps.length === 0 && steps.length === 0}
            <p class="muted">No changes yet{currentName ? ` for ${currentName}` : ''}.</p>
          {:else}
            <ol>
              {#each savedSteps as step, i (`saved-${i}`)}
                <li class="saved" title="Applied in an earlier Close & Apply">{step}</li>
              {/each}
              {#each steps as step, i (i)}
                <li>{step}</li>
              {/each}
            </ol>
          {/if}
        </aside>
      </div>
    {/if}
  {/if}

  {#if mode === 'transform'}
    <!-- Status footer, always visible: rows/showing/steps and Close &
         Apply used to live in the toolbar, inside the grid scroll and
         at the bottom of the scrolling steps rail, so on a short
         viewport the apply button and the row count were below the
         fold. -->
    <footer>
      {#if table}
        <span class="foot-status" title={currentName}>
          {currentName} · {table.rows.length} {table.rows.length === 1 ? 'row' : 'rows'} × {table.columns.length} {table.columns.length === 1 ? 'column' : 'columns'}{table.rows.length > 100 ? ` · showing first 100 rows` : ''}
        </span>
        <span class="foot-steps">
          {savedSteps.length + steps.length} {savedSteps.length + steps.length === 1 ? 'step' : 'steps'}{savedSteps.length ? ` (${savedSteps.length} saved)` : ''}{dirty ? ' · unapplied changes' : ''}
        </span>
      {:else if loading}
        <span class="foot-status">Loading table…</span>
      {:else if editableTables.length === 0}
        <span class="foot-status">No table to transform</span>
      {:else}
        <span class="foot-status">No table loaded</span>
      {/if}
      <span class="spacer"></span>
      {#if !canEdit && table}
        <span class="foot-steps">Read-only document</span>
      {/if}
      <button disabled={!dirty || applying} onclick={undoStep}>Undo step</button>
      <button disabled={!dirty || applying} onclick={() => tableId !== null && void loadTable(tableId)}>Discard</button>
      <button class="apply" disabled={!canEdit || applying || !dirty || !table} onclick={closeApply}>
        {applying ? 'Applying…' : 'Close & Apply'}
      </button>
    </footer>
  {/if}
</div>

<style>
  .pq {
    position: fixed;
    inset: 24px;
    z-index: 190;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    background: var(--color-pane);
    box-shadow: 0 16px 48px rgb(0 0 0 / 0.28);
    outline: none;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px 8px 14px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-chrome);
    border-radius: 6px 6px 0 0;
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
  }
  .modes {
    display: flex;
    gap: 2px;
  }
  .modes button {
    padding: 4px 10px;
    border: 1px solid var(--color-border);
    background: transparent;
    cursor: pointer;
  }
  .modes button.active {
    background: var(--color-selected);
    font-weight: 600;
  }
  .note {
    flex: 1;
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .close {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }
  .close:hover {
    background: var(--color-hover);
  }
  .body {
    flex: 1;
    min-height: 0;
  }
  .empty {
    padding: 24px;
  }
  header,
  .toolbar,
  footer {
    flex: none;
  }
  footer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    border-top: 1px solid var(--color-border);
    background: var(--color-chrome);
    border-radius: 0 0 6px 6px;
    font-size: 12px;
  }
  footer button {
    padding: 4px 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
    background: var(--color-pane);
    cursor: pointer;
  }
  .foot-status {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .foot-steps {
    white-space: nowrap;
    color: var(--color-text-muted);
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--color-border);
    flex-wrap: wrap;
  }
  .toolbar label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .rows {
    color: var(--color-text-muted);
    font-size: 12px;
  }
  .spacer {
    flex: 1;
  }
  .tools {
    /* Short viewport: the tool rows scroll instead of crushing the
       preview and pushing the footer off the dialog. */
    max-height: 38%;
    overflow-y: auto;
    flex: none;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--color-border);
  }
  fieldset {
    border: 1px solid var(--color-border);
    border-radius: 4px;
    padding: 8px 10px 10px;
    min-width: 0;
  }
  legend {
    padding: 0 4px;
    font-size: 12px;
    font-weight: 600;
  }
  .tool-row {
    display: flex;
    gap: 6px;
    align-items: center;
    flex-wrap: wrap;
    margin-top: 6px;
  }
  .tool-row input {
    min-width: 0;
    flex: 1;
  }
  .tool-row .expr {
    flex: 2;
  }
  button,
  input,
  select {
    font: inherit;
  }
  .toolbar button,
  .tool-row button,
  .apply {
    padding: 4px 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
    background: var(--color-pane);
    cursor: pointer;
  }
  .apply {
    border-color: var(--color-brand);
    background: var(--color-brand);
    color: #fff;
    font-weight: 600;
  }
  .apply:disabled,
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .apply.wide {
    width: 100%;
    margin-top: 10px;
  }
  .hint {
    margin: 6px 0 0;
    color: var(--color-text-muted);
    font-size: 12px;
  }
  .notice {
    margin: 10px 14px 0;
    color: var(--color-text-muted);
    font-size: 12px;
  }
  .error {
    margin: 10px 14px 0;
    color: var(--color-danger);
    overflow-wrap: anywhere;
  }
  .preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 230px;
    flex: 1;
    min-height: 0;
  }
  .grid-wrap {
    overflow: auto;
    padding: 10px 14px;
  }
  table {
    border-collapse: collapse;
    min-width: 100%;
  }
  th,
  td {
    border: 1px solid var(--color-border);
    padding: 4px 8px;
    text-align: left;
    white-space: nowrap;
  }
  th {
    background: var(--color-chrome);
    position: sticky;
    top: -10px;
    z-index: 1;
  }
  td {
    max-width: 320px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .row-num {
    width: 36px;
    text-align: right;
    color: var(--color-text-muted);
    background: var(--color-chrome);
    font-variant-numeric: tabular-nums;
  }
  td.blank {
    background: repeating-linear-gradient(45deg, transparent, transparent 6px, rgb(127 127 127 / 0.06) 6px, rgb(127 127 127 / 0.06) 12px);
  }
  .steps li.saved {
    color: var(--color-text-muted);
  }
  .steps li {
    overflow-wrap: anywhere;
  }
  th button {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    border: none;
    background: transparent;
    cursor: pointer;
    font-weight: 600;
    padding: 0;
  }
  th button span {
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 400;
  }
  th.selected,
  td.selected {
    background: var(--color-selected);
  }
  .steps {
    border-left: 1px solid var(--color-border);
    padding: 10px 14px;
    overflow: auto;
  }
  .steps h3 {
    margin: 0 0 8px;
    font-size: 13px;
  }
  .steps ol {
    margin: 0;
    padding-left: 20px;
  }
  .steps li {
    margin: 4px 0;
  }
</style>
