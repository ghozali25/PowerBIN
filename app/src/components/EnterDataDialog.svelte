<script lang="ts">
  import { tick } from 'svelte'
  import Modal from './Modal.svelte'
  import Menu from './shell/Menu.svelte'
  import type { MenuItem } from '../lib/shell'
  import type { EnterDataTypeParam } from '../lib/ops.gen'
  import {
    TYPE_OPTIONS,
    addColumn,
    addRow,
    clipboardPasteText,
    columnType,
    deleteColumn,
    deleteRow,
    enterDataParams,
    gridProblem,
    moveFrom,
    pasteTextInto,
    promoteHeaders,
    renameColumn,
    setCell,
    setColumnType,
    typeLabel,
    type EnterDataGrid,
    type Move,
  } from '../lib/enterData'

  // Home → Enter data (Create Table) and the Data pane's Edit data: a grid to type or paste a small
  // table into, each column's type detected from its values (or chosen), and Load, which creates
  // the table (`model.enterData`) or replaces its content (`model.enterData.update`) as one undo
  // step. Click a cell to edit; Tab / Shift+Tab / Enter / arrows move; `*` adds a row or column;
  // double-click a column header to rename it; right-click for Delete row / Delete column; paste
  // tab-separated text (Excel) into a cell to fill the grid from there.
  let {
    title,
    initialName,
    nameEditable,
    initial,
    taken,
    load,
    onclose,
  }: {
    title: string
    initialName: string
    /** A new table's name can be chosen; an edited table keeps its name. */
    nameEditable: boolean
    initial: EnterDataGrid
    /** Names of the model's other tables and queries. */
    taken: string[]
    /** Loads the grid; resolves an error message, or `null` once it is done. */
    load: (name: string, content: ReturnType<typeof enterDataParams>) => Promise<string | null>
    onclose: () => void
  } = $props()

  // svelte-ignore state_referenced_locally
  let grid = $state.raw<EnterDataGrid>(initial)
  // svelte-ignore state_referenced_locally
  let name = $state(initialName)
  let renaming = $state<number | null>(null)
  let error = $state<string | null>(null)
  let busy = $state(false)
  let menu = $state<{ items: MenuItem[]; x: number; y: number } | null>(null)
  let body = $state<HTMLDivElement | null>(null)
  /** The last focused cell: a paste that lands outside a cell (the dialog
   * opens with no cell focused, focus on a header or the Load button)
   * still fills the grid from here instead of being lost. */
  let anchor = $state({ row: 0, column: 0 })

  async function focusCell(row: number, column: number) {
    await tick()
    const input = body?.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${column}"]`)
    input?.focus()
    input?.select()
  }

  function edit(next: EnterDataGrid) {
    grid = next
    error = null
  }

  function keydown(event: KeyboardEvent, row: number, column: number) {
    const moves: Record<string, Move> = { Tab: event.shiftKey ? 'previous' : 'next', Enter: 'down', ArrowDown: 'down', ArrowUp: 'up' }
    const move = moves[event.key]
    if (!move || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    const to = moveFrom(grid, row, column, move)
    if (to.addRow) {
      // Arrow down stops at the last row; Tab and Enter go on to a new one, as the `*` row does.
      if (event.key === 'ArrowDown') return
      edit(addRow(grid))
    }
    void focusCell(to.row, to.column)
  }

  function pasteText(text: string, row: number, column: number): boolean {
    const next = pasteTextInto(grid, row, column, text)
    if (!next) return false
    renaming = null
    anchor = { row, column }
    edit(next)
    void focusCell(row, column)
    return true
  }

  /**
   * One paste handler for the whole dialog: a TSV paste parses into the
   * grid wherever focus sits (a cell, a column header, the type list, or
   * nowhere yet when the dialog just opened). Per-cell handlers alone
   * lost every paste that did not start inside a cell input, and the
   * tabs then acted as focus moves / were stripped by the input.
   * Plain single-cell text is left to the focused field.
   */
  function onpaste(event: ClipboardEvent) {
    const target = event.target instanceof HTMLElement ? event.target : null
    const cell = target?.closest<HTMLInputElement>('input[data-row][data-col]')
    const row = cell ? Number(cell.dataset.row) : anchor.row
    const column = cell ? Number(cell.dataset.col) : anchor.column
    if (pasteText(clipboardPasteText(event.clipboardData), row, column)) event.preventDefault()
  }

  // Some paste paths never fire `paste`, and a real paste's
  // `beforeinput` carries the text in `dataTransfer`, not `data`:
  // without this the <input> strips the tabs/newlines and cells merge.
  function onbeforeinput(event: InputEvent, row: number, column: number) {
    const text = event.data ?? clipboardPasteText(event.dataTransfer)
    if (text && pasteText(text, row, column)) event.preventDefault()
  }

  function newColumn() {
    edit(addColumn(grid))
    void focusCell(0, grid.columns.length - 1)
  }

  function newRow() {
    edit(addRow(grid))
    void focusCell(grid.rows.length - 1, 0)
  }

  async function startRename(column: number) {
    renaming = column
    await tick()
    const input = body?.querySelector<HTMLInputElement>('input.header-name')
    input?.focus()
    input?.select()
  }

  function finishRename(column: number, value: string | null) {
    if (renaming !== column) return
    renaming = null
    if (value !== null && value.trim() !== '') edit(renameColumn(grid, column, value.trim()))
  }

  function openMenu(event: MouseEvent, row: number | null, column: number | null) {
    event.preventDefault()
    const items: MenuItem[] = []
    if (column !== null) {
      const label = grid.columns[column]?.name ?? ''
      items.push({ label: `Rename column '${label}'`, onclick: () => void startRename(column) })
      items.push({
        label: `Delete column '${label}'`,
        enabled: grid.columns.length > 1,
        title: grid.columns.length > 1 ? undefined : 'A table needs at least one column',
        onclick: () => edit(deleteColumn(grid, column)),
      })
    }
    if (row !== null) items.push({ label: `Delete row ${row + 1}`, onclick: () => edit(deleteRow(grid, row)) })
    menu = { items, x: event.clientX, y: event.clientY }
  }

  function chooseType(column: number, value: string) {
    edit(setColumnType(grid, column, value === '' ? null : (value as EnterDataTypeParam)))
  }

  async function submit() {
    if (busy) return
    const problem = gridProblem(name, grid, nameEditable ? taken : [])
    if (problem) {
      error = problem
      return
    }
    busy = true
    error = null
    const failed = await load(name.trim(), enterDataParams(grid))
    busy = false
    if (failed) error = failed
    else onclose()
  }
</script>

<!-- The paste handler sits on the window, not the grid div: the
     dialog opens with focus on the dialog element itself (outside
     .content), and the header/footer buttons are outside it too, so
     a TSV paste there never bubbled through .content and was lost.
     The dialog is modal, so no other surface can receive the paste. -->
<svelte:window onpaste={onpaste} />
<Modal {title} width={820} {onclose}>
  <div class="content" bind:this={body}>
    <div class="scroller">
      <table aria-label="Table data">
        <thead>
          <tr>
            <th class="corner" scope="col"><span class="sr-only">Row</span></th>
            {#each grid.columns as column, ci (ci)}
              <th scope="col" class="column" oncontextmenu={(e) => openMenu(e, null, ci)}>
                {#if renaming === ci}
                  <input
                    class="header-name"
                    data-row={0}
                    data-col={ci}
                    aria-label="Column name"
                    value={column.name}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        finishRename(ci, e.currentTarget.value)
                        void focusCell(0, ci)
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        e.stopPropagation()
                        finishRename(ci, null)
                      }
                    }}
                    onblur={(e) => finishRename(ci, e.currentTarget.value)}
                    onbeforeinput={(e) => onbeforeinput(e, 0, ci)}
                  />
                {:else}
                  <button class="header" title="Double-click to rename; right-click for more" ondblclick={() => void startRename(ci)} onkeydown={(e) => e.key === 'F2' && void startRename(ci)}>{column.name}</button>
                {/if}
                <select aria-label={`Data type of ${column.name}`} value={column.type ?? ''} onchange={(e) => chooseType(ci, e.currentTarget.value)}>
                  <option value="">Auto: {typeLabel(columnType(grid, ci))}</option>
                  {#each TYPE_OPTIONS as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
                </select>
              </th>
            {/each}
            <th class="add" scope="col"><button title="Add a column" aria-label="Add a column" onclick={newColumn}>*</button></th>
          </tr>
        </thead>
        <tbody>
          {#each grid.rows as row, ri (ri)}
            <tr>
              <th scope="row" class="number" oncontextmenu={(e) => openMenu(e, ri, null)}>{ri + 1}</th>
              {#each row as cell, ci (ci)}
                <td oncontextmenu={(e) => openMenu(e, ri, ci)}>
                  <input
                    data-row={ri}
                    data-col={ci}
                    aria-label={`Row ${ri + 1}, ${grid.columns[ci]?.name ?? ''}`}
                    value={cell}
                    oninput={(e) => { if (!pasteText(e.currentTarget.value, ri, ci)) edit(setCell(grid, ri, ci, e.currentTarget.value)) }}
                    onkeydown={(e) => keydown(e, ri, ci)}
                    onfocus={() => (anchor = { row: ri, column: ci })}
                    onbeforeinput={(e) => onbeforeinput(e, ri, ci)}
                  />
                </td>
              {/each}
              <td class="filler"></td>
            </tr>
          {/each}
          <tr>
            <th scope="row" class="number"><button title="Add a row" aria-label="Add a row" onclick={newRow}>*</button></th>
            <td class="filler" colspan={grid.columns.length + 1}></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="name">
      <label for="enter-data-name">Name:</label>
      <input id="enter-data-name" bind:value={name} disabled={!nameEditable} title={nameEditable ? undefined : 'Rename the table in the Data pane'} />
      <span class="spacer"></span>
      <button class="secondary" title="The first row becomes the column names" onclick={() => edit(promoteHeaders(grid))}>Use first row as headers</button>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </div>
  {#snippet footer()}
    <button class="primary" onclick={() => void submit()} aria-disabled={busy}>{busy ? 'Loading…' : 'Load'}</button>
    <button onclick={onclose}>Cancel</button>
  {/snippet}
</Modal>

{#if menu}
  <Menu items={menu.items} x={menu.x} y={menu.y} label="Grid" onclose={() => (menu = null)} />
{/if}

<style>
  .content {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 13px;
  }

  .scroller {
    max-height: 50vh;
    overflow: auto;
    border: 1px solid var(--color-border);
  }

  table {
    border-collapse: collapse;
    font-size: 12px;
  }

  th,
  td {
    padding: 0;
    border: 1px solid var(--color-border);
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-chrome);
  }

  th.column {
    min-width: 120px;
    text-align: left;
  }

  th.column select {
    width: 100%;
    height: 22px;
    border: none;
    border-top: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-muted);
    font: inherit;
  }

  button.header {
    display: block;
    width: 100%;
    height: 24px;
    padding: 0 6px;
    border: none;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: default;
  }

  input.header-name {
    width: 100%;
    height: 24px;
    box-sizing: border-box;
    padding: 0 6px;
    border: none;
    font: inherit;
    font-weight: 600;
  }

  th.corner,
  th.number {
    width: 36px;
    min-width: 36px;
    background: var(--color-chrome);
    color: var(--color-text-muted);
    font-weight: 400;
    text-align: center;
  }

  th.add {
    width: 36px;
  }

  th.add button,
  th.number button {
    width: 100%;
    height: 24px;
    border: none;
    background: transparent;
    color: var(--color-text-muted);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }

  th.add button:hover,
  th.number button:hover {
    background: var(--color-hover);
  }

  td input {
    display: block;
    width: 100%;
    min-width: 120px;
    height: 24px;
    box-sizing: border-box;
    padding: 0 6px;
    border: none;
    background: transparent;
    color: var(--color-text);
    font: inherit;
  }

  td.filler {
    min-width: 36px;
    border: none;
  }

  input:focus-visible,
  select:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--color-brand);
    outline-offset: -2px;
  }

  .name {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .name input {
    width: 260px;
    height: 26px;
    padding: 0 6px;
    border: 1px solid var(--color-border-strong);
    border-bottom-color: var(--color-border-accessible);
    border-radius: 2px;
    background: var(--color-pane);
    color: var(--color-text);
    font: inherit;
  }

  .name input:disabled {
    color: var(--color-text-muted);
  }

  .spacer {
    flex: 1;
  }

  button.secondary {
    height: 26px;
    padding: 0 12px;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
    background: var(--color-pane);
    cursor: pointer;
  }

  .error {
    margin: 0;
    color: var(--color-danger);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
