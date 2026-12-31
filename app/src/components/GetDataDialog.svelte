<script lang="ts">
  import { untrack } from 'svelte'
  import Icon from './Icon.svelte'
  import Modal from './Modal.svelte'
  import * as backend from '../lib/backend'
  import { cleanFileName } from '../lib/format'
  import { sanitizeMessage } from '../lib/errors'
  import { isWeb } from '../lib/web'
  import { isCsvDownloadUrl, isSpreadsheetUrl, previewRows, spreadsheetDownloadUrl, tableNameFromUrl } from '../lib/getData'
  import { ops, type EnterDataOut, type WorkbookItemOut } from '../lib/ops'

  // Home → Get data / Excel workbook: import an .xlsx sheet, a CSV file,
  // or a Google Sheets / Excel online link as a new table. Rows are stored
  // in the document (Enter-data table), types are detected, and numeric
  // columns summarize by sum, so a Card shows the total right away.
  let {
    docId,
    initial = 'file',
    onclose,
    onimported,
  }: {
    docId: string
    initial?: 'file' | 'url'
    onclose: () => void
    onimported: (result: EnterDataOut) => void
  } = $props()

  let tab = $state<'file' | 'url'>(untrack(() => initial))
  let path = $state('')
  let items = $state<WorkbookItemOut[]>([])
  let item = $state('')
  let tableName = $state('')
  /** The user typed a table name: picking another sheet/file must not
   * overwrite it (it silently did on every sheet change). */
  let nameEdited = $state(false)
  let urlTableName = $state('')
  /** The workbook could not be inspected: Load stays disabled instead
   * of importing an unknown first sheet. */
  let inspectFailed = $state(false)
  let useHeaders = $state(true)
  let url = $state('')
  let busy = $state(false)
  /** Inspecting a workbook (Load must not read "Importing…" yet). */
  let inspecting = $state(false)
  let error = $state<string | null>(null)

  /** Closing mid-import used to let onimported fire into a closed dialog. */
  function close() {
    if (!busy) onclose()
  }
  const urlInvalid = $derived(url.trim() !== '' && !isSpreadsheetUrl(url))

  const isXlsx = $derived(/\.xls[xm]$/i.test(path))
  const selectedItem = $derived(items.find((i) => i.item === item) ?? null)

  function nameFrom(file: string, sheet?: string): string {
    // cleanFileName drops the server upload stamp (<millis>-sales.xlsx
    // became the table name "1755… sales").
    const stem = cleanFileName(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
    return sheet && sheet !== stem ? sheet : stem || 'Table'
  }

  async function choose() {
    error = null
    try {
      const picked = await backend.pickFile('Excel workbook or CSV', [
        { name: 'Excel workbook', extensions: ['xlsx', 'xlsm'] },
        { name: 'CSV / text', extensions: ['csv', 'tsv', 'txt'] },
      ])
      if (!picked) return
      // A typed name survives sheet changes, not a different file: the
      // old file's name was silently imported for the new one.
      if (picked !== path) nameEdited = false
      path = picked
      items = []
      item = ''
      inspectFailed = false
      if (!nameEdited) tableName = nameFrom(picked)
      if (/\.xls[xm]$/i.test(picked)) {
        busy = true
        inspecting = true
        const result = await ops.dataInspectXlsx({ path: picked })
        busy = false
        inspecting = false
        if (!result.ok) {
          error = sanitizeMessage(result.error)
          inspectFailed = true
          return
        }
        items = result.value.items
        if (items.length === 0) {
          error = 'That workbook has no readable sheets or tables.'
          inspectFailed = true
          return
        }
        const first = items.find((i) => !i.hidden) ?? items[0]
        if (first) {
          item = first.item
          if (!nameEdited) tableName = nameFrom(picked, first.name)
        }
      }
    } catch (e) {
      busy = false
      inspecting = false
      error = `Open dialog failed: ${String(e)}`
    }
  }

  function pickItem(next: string) {
    item = next
    const found = items.find((i) => i.item === next)
    if (found && !nameEdited) tableName = nameFrom(path, found.name)
  }

  async function importFile() {
    if (!path || busy || inspectFailed) return
    busy = true
    error = null
    try {
      const result = await ops.dataImportTable({
        docId,
        name: tableName.trim() || nameFrom(path),
        path,
        kind: isXlsx ? 'xlsx' : 'csv',
        item: isXlsx && item ? item : null,
        useHeaders,
        csv: { delimiter: path.toLowerCase().endsWith('.tsv') ? '\t' : null, hasHeader: useHeaders, encoding: null },
      })
      if (result.ok) onimported(result.value)
      else error = sanitizeMessage(result.error)
    } catch (e) {
      error = sanitizeMessage(e instanceof Error ? e.message : String(e))
    } finally {
      busy = false
    }
  }

  async function importUrl() {
    const target = spreadsheetDownloadUrl(url)
    if (busy) return
    if (!isSpreadsheetUrl(url)) {
      error = 'Paste a Google Sheets, Drive file or Excel online share link (https), or a direct .csv/.xlsx/.xlsm link. A Drive folder link cannot be imported.'
      return
    }
    if (!isWeb && !isCsvDownloadUrl(url)) {
      error = 'On desktop only a Google Sheets link or a direct .csv/.tsv link can be imported by link. Download the workbook and use the File tab.'
      return
    }
    busy = true
    error = null
    try {
      // On the web the server fetches it (browsers block Excel online by
      // CORS); it only allows Google/Microsoft spreadsheet hosts and
      // returns a server path. On desktop the browser fetch is tried.
      if (isWeb) {
        const response = await fetch('/api/import-url', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: target }),
        })
        const payload = (await response.json().catch(() => null)) as
          | { status: 'ok'; data: { path: string; kind: string } }
          | { status: 'error'; error: { message: string } }
          | null
        if (!payload) throw new Error(`Download failed (${response.status}). Check the link is shared as anyone with the link.`)
        if (payload.status !== 'ok') throw new Error(payload.error.message)
        if (payload.data.kind !== 'xlsx' && payload.data.kind !== 'csv')
          throw new Error('That link did not return spreadsheet data.')
        const result = await ops.dataImportTable({
          docId,
          name: urlTableName.trim() || tableNameFromUrl(url),
          path: payload.data.path,
          kind: payload.data.kind,
          useHeaders,
          csv: { delimiter: null, hasHeader: useHeaders, encoding: null },
        })
        if (!result.ok) throw new Error(result.error)
        onimported(result.value)
        return
      }
      const response = await fetch(target)
      if (!response.ok) throw new Error(`Download failed (${response.status}). Check the link is shared as anyone with the link.`)
      const text = await response.text()
      if (/^\s*</.test(text)) throw new Error('That link returned a web page, not spreadsheet data. Share it as anyone with the link, or download the file and use the File tab.')
      const result = await ops.dataImportTable({
        docId,
        name: urlTableName.trim() || tableNameFromUrl(url),
        csvText: text,
        useHeaders,
        csv: { delimiter: null, hasHeader: useHeaders, encoding: null },
      })
      if (!result.ok) throw new Error(result.error)
      onimported(result.value)
    } catch (e) {
      error = sanitizeMessage(e instanceof Error ? e.message : String(e))
    } finally {
      busy = false
    }
  }
</script>

<Modal title="Get data" width={640} onclose={close}>
  <div class="tabs" role="tablist" aria-label="Data source">
    <button role="tab" aria-selected={tab === 'file'} class:active={tab === 'file'} disabled={busy} onclick={() => { tab = 'file'; error = null }}>Excel / CSV file</button>
    <button role="tab" aria-selected={tab === 'url'} class:active={tab === 'url'} disabled={busy} onclick={() => { tab = 'url'; error = null }}>Google Sheets / Excel online link</button>
  </div>

  {#if tab === 'file'}
    <div class="form">
      <span class="label">File</span>
      <div class="file">
        <span class="path mono" title={path ? cleanFileName(path) : ''}>{path ? cleanFileName(path) : 'No file chosen'}</span>
        <button onclick={choose} disabled={!backend.hasBackend || busy}><Icon name="excel" size={14} /> Choose…</button>
      </div>
      {#if isXlsx && items.length > 0}
        <label class="label" for="getdata-sheet">Sheet / table</label>
        <select id="getdata-sheet" value={item} onchange={(e) => pickItem((e.currentTarget as HTMLSelectElement).value)}>
          {#each items as entry (entry.item)}
            <option value={entry.item}>{entry.name}{entry.kind === 'table' ? ' (table)' : ''}{entry.hidden ? ' (hidden)' : ''}{entry.columnNames.length > 0 && previewRows(entry, useHeaders) != null ? ` — ${previewRows(entry, useHeaders)} rows` : ''}</option>
          {/each}
        </select>
        {#if selectedItem?.hidden}
          <span class="label"></span>
          <span class="columns">This sheet is hidden in the workbook.</span>
        {/if}
        {#if selectedItem && selectedItem.columnNames.length > 0}
          <span class="label">Columns</span>
          <span class="columns">{useHeaders || selectedItem.kind === 'table' ? selectedItem.columnNames.join(', ') : selectedItem.columnNames.map((_, i) => `Column${i + 1}`).join(', ') + ' (first row loads as data)'}</span>
        {/if}
      {/if}
      <label class="label" for="getdata-name">Table name</label>
      <input id="getdata-name" bind:value={tableName} oninput={() => (nameEdited = true)} placeholder="Table" onkeydown={(e) => e.key === 'Enter' && void importFile()} />
      <span class="label">Header</span>
      <label class="check"><input type="checkbox" bind:checked={useHeaders} /> First row holds column names</label>
    </div>
    <p class="muted note">Column types are detected from the values. Numeric columns summarize by sum. The rows are stored in this document, so Save and Publish keep them.</p>
  {:else}
    <div class="form">
      <label class="label" for="getdata-url">Link</label>
      <input id="getdata-url" bind:value={url} placeholder="https://docs.google.com/spreadsheets/d/… or Excel online share link" oninput={() => (error = null)} onkeydown={(e) => e.key === 'Enter' && void importUrl()} />
      <label class="label" for="getdata-url-name">Table name</label>
      <input id="getdata-url-name" bind:value={urlTableName} placeholder={url.trim() ? tableNameFromUrl(url) : 'Spreadsheet'} onkeydown={(e) => e.key === 'Enter' && void importUrl()} />
      <span class="label">Header</span>
      <label class="check"><input type="checkbox" bind:checked={useHeaders} /> First row holds column names</label>
    </div>
    {#if urlInvalid}<p class="error" role="alert">Paste a Google Sheets, Drive file or Excel online share link (https), or a direct .csv/.xlsx/.xlsm link. A folder link cannot be imported.</p>{/if}
    <p class="muted note">The sheet must be shared as anyone with the link. Google Sheets imports the first sheet (or the sheet in the link); Excel online imports the first sheet. The rows are stored in this document.</p>
  {/if}

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  {#snippet footer()}
    <button onclick={close} disabled={busy}>Cancel</button>
    {#if tab === 'file'}
      <button class="primary" onclick={importFile} disabled={!path || busy || inspectFailed}>{inspecting ? 'Inspecting…' : busy ? 'Importing…' : 'Load'}</button>
    {:else}
      <button class="primary" onclick={importUrl} disabled={!url.trim() || busy || urlInvalid}>{busy ? 'Importing…' : 'Load'}</button>
    {/if}
  {/snippet}
</Modal>

<style>
  .tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--color-border);
  }
  .tabs button {
    padding: 6px 10px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    cursor: pointer;
  }
  .tabs button.active {
    border-bottom-color: var(--color-brand);
    font-weight: 600;
  }
  .form {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
    gap: 10px 12px;
  }
  .label {
    color: var(--color-text-muted);
  }
  .file {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .path {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .file button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
    background: var(--color-pane);
    cursor: pointer;
  }
  input,
  select {
    font: inherit;
    min-width: 0;
  }
  .columns {
    overflow-wrap: anywhere;
    font-size: 12px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .note {
    margin: 12px 0 0;
    font-size: 12px;
  }
  .error {
    margin: 12px 0 0;
    color: var(--color-danger);
    overflow-wrap: anywhere;
  }
  .mono {
    font-family: var(--font-mono);
  }
</style>
