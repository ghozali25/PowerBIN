<script module lang="ts">
  import type { DaxQueryResult } from '../../lib/backend'

  /** One query tab of the DAX query view (kept by the parent across view switches). */
  export interface DaxTab {
    id: number
    name: string
    text: string
    result: DaxQueryResult | null
    error: string | null
    running: boolean
    cancelled: boolean
    resultIndex: number
    /** The query text the current result/error belongs to (stale check). */
    ranText: string | null
    /** The result was produced before any data was loaded. */
    ranWithoutData: boolean
  }

  export function newTab(id: number, text: string): DaxTab {
    return { id, name: `Query ${id}`, text, result: null, error: null, running: false, cancelled: false, resultIndex: 0, ranText: null, ranWithoutData: false }
  }
</script>

<script lang="ts">
  import Icon from '../Icon.svelte'
  import * as backend from '../../lib/backend'
  import { findAll, findNext, formatDax, indentLines, replaceAll, resultToTsv } from '../../lib/daxText'
  import { daxCellDisplay } from '../../lib/format'
  import { sanitizeMessage } from '../../lib/errors'

  // DAX query view: a query editor (line numbers, Ctrl/⌘ + / to comment), the command bar
  // (Run = F5 or Ctrl/⌘ + Enter, Cancel), the results grid ("Result n of m", copy as TSV) and
  // query tabs at the bottom. Queries run on the backend over the loaded data; nothing changes
  // the model.
  let {
    tabs = $bindable(),
    active = $bindable(),
    hasData,
    nextId,
  }: {
    tabs: DaxTab[]
    active: number
    /** Some table has data; `null` while the first status answer or a
     * refresh is still in flight (never claim "No data loaded" then). */
    hasData: boolean | null
    /** Allocates a query tab number. */
    nextId: () => number
  } = $props()

  let editor = $state<HTMLTextAreaElement | null>(null)
  let gutter = $state<HTMLDivElement | null>(null)
  let copied = $state(false)
  let findOpen = $state(false)
  let findText = $state('')
  let replaceText = $state('')
  let findStatus = $state('')
  let findInput = $state<HTMLInputElement | null>(null)

  const tab = $derived(tabs.find((t) => t.id === active) ?? tabs[0])
  const lineCount = $derived((tab?.text.match(/\n/g)?.length ?? 0) + 1)
  const resultIndex = $derived(
    tab?.result ? Math.min(Math.max(tab.resultIndex, 0), tab.result.tables.length - 1) : 0,
  )
  const result = $derived(tab?.result?.tables[resultIndex] ?? null)
  /** The shown result/error no longer matches the editor text (or the data). */
  const stale = $derived(
    !!tab && (tab.result != null || tab.error != null) &&
      (tab.ranText !== tab.text || (tab.ranWithoutData && hasData === true)),
  )

  function update(id: number, patch: Partial<DaxTab>) {
    tabs = tabs.map((t) => (t.id === id ? { ...t, ...patch } : t))
  }

  /**
   * Runs a query (the active tab's, or the selected text as in Desktop).
   * `targetId` runs that tab's whole text: a quick query opening a new tab
   * must not slice it with the previous tab's editor selection.
   */
  export async function run(targetId?: number) {
    const t = targetId == null ? tab : tabs.find((x) => x.id === targetId)
    // One query at a time: Cancel is global, so a second tab running
    // made Cancel ambiguous and results race the same backend slot.
    if (!t || tabs.some((x) => x.running)) return
    const selection =
      targetId == null && editor && editor.selectionStart !== editor.selectionEnd
        ? t.text.slice(editor.selectionStart, editor.selectionEnd)
        : ''
    const query = selection.trim() ? selection : t.text
    const withoutData = hasData === false
    update(t.id, { running: true, cancelled: false, error: null })
    const outcome = await backend.runDaxQuery(query)
    if (outcome.ok)
      update(t.id, { running: false, result: outcome.value, resultIndex: 0, error: null, ranText: t.text, ranWithoutData: withoutData })
    else if (outcome.kind === 'cancelled') update(t.id, { running: false, cancelled: true })
    else update(t.id, { running: false, error: sanitizeMessage(outcome.error), ranText: t.text, ranWithoutData: withoutData })
  }

  export async function cancel() {
    await backend.cancelDaxQuery()
  }

  /** Comments (`//`) or uncomments the selected lines. */
  export function comment(add: boolean) {
    const t = tab
    if (!t || !editor) return
    const { selectionStart: s, selectionEnd: e } = editor
    const start = t.text.lastIndexOf('\n', s - 1) + 1
    const endBreak = t.text.indexOf('\n', Math.max(s, e - 1))
    const end = endBreak < 0 ? t.text.length : endBreak
    const lines = t.text.slice(start, end).split('\n')
    const changed = lines.map((l) => (add ? (l.trim() === '' ? l : `// ${l}`) : l.replace(/^(\s*)\/\/ ?/, '$1'))).join('\n')
    update(t.id, { text: t.text.slice(0, start) + changed + t.text.slice(end) })
    queueMicrotask(() => editor?.setSelectionRange(start, start + changed.length))
  }

  /** Format (Home → Format): token-preserving reindent of the query. */
  export function format() {
    const t = tab
    if (!t) return
    const formatted = formatDax(t.text)
    const sel = editor ? { s: editor.selectionStart, e: editor.selectionEnd, top: editor.scrollTop } : null
    update(t.id, { text: formatted })
    if (sel)
      queueMicrotask(() => {
        editor?.setSelectionRange(Math.min(sel.s, formatted.length), Math.min(sel.e, formatted.length))
        if (editor) editor.scrollTop = sel.top
      })
  }

  /** Find / Replace (Home → Find / Replace): opens the find bar. */
  export function openFind(withReplace: boolean) {
    findOpen = true
    if (editor && editor.selectionStart !== editor.selectionEnd) {
      findText = tab?.text.slice(editor.selectionStart, editor.selectionEnd) ?? findText
    }
    queueMicrotask(() => findInput?.select())
    if (withReplace) findStatus = ''
  }

  function findStep() {
    const t = tab
    if (!t || !editor || !findText) return
    const from = editor.selectionEnd
    const match = findNext(t.text, findText, from)
    const total = findAll(t.text, findText).length
    if (!match) {
      findStatus = 'No matches'
      return
    }
    editor.focus()
    editor.setSelectionRange(match.start, match.end)
    const nth = findAll(t.text.slice(0, match.start), findText).length + 1
    findStatus = `${nth} of ${total} match${total === 1 ? '' : 'es'}`
  }

  function replaceStep(all: boolean) {
    const t = tab
    if (!t || !editor || !findText) return
    if (all) {
      const r = replaceAll(t.text, findText, replaceText)
      const at = Math.min(editor.selectionStart, r.text.length)
      update(t.id, { text: r.text })
      findStatus = `Replaced ${r.count}`
      queueMicrotask(() => editor?.setSelectionRange(at, at))
      return
    }
    const { selectionStart: s0, selectionEnd: e0 } = editor
    if (t.text.slice(s0, e0).toLowerCase() === findText.toLowerCase()) {
      update(t.id, { text: t.text.slice(0, s0) + replaceText + t.text.slice(e0) })
      queueMicrotask(() => {
        editor?.setSelectionRange(s0 + replaceText.length, s0 + replaceText.length)
        findStep()
      })
    } else findStep()
  }

  /** Opens `text` in a new query tab (Quick queries) and optionally runs it. */
  export function addQuery(text: string, runNow: boolean) {
    const t = newTab(nextId(), text)
    tabs = [...tabs, t]
    active = t.id
    if (runNow) queueMicrotask(() => void run(t.id))
  }

  function closeTab(id: number) {
    if (tabs.length <= 1) return
    if (tabs.find((t) => t.id === id)?.running) void cancel()
    const i = tabs.findIndex((t) => t.id === id)
    tabs = tabs.filter((t) => t.id !== id)
    if (active === id) active = (tabs[Math.max(0, i - 1)] ?? tabs[0]).id
  }

  function keydown(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey
    if (event.key === 'F5' || (mod && event.key === 'Enter')) {
      event.preventDefault()
      event.stopPropagation()
      void run()
    } else if (mod && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      openFind(false)
    } else if (mod && event.key === '/') {
      event.preventDefault()
      const t = tab
      if (!t || !editor) return
      // Mixed lines comment first; only an all-commented block uncomments
      // (deciding from the first line alone uncommented half a block).
      const { selectionStart: s0, selectionEnd: e0 } = editor
      const start = t.text.lastIndexOf('\n', s0 - 1) + 1
      const endBreak = t.text.indexOf('\n', Math.max(s0, e0 - 1))
      const block = t.text.slice(start, endBreak < 0 ? t.text.length : endBreak).split('\n')
      comment(block.some((l) => l.trim() !== '' && !/^\s*\/\//.test(l)))
    } else if (event.key === 'Tab' && editor) {
      event.preventDefault()
      const { selectionStart: s, selectionEnd: e } = editor
      const t = tab
      if (!t) return
      if (s === e && !event.shiftKey) {
        update(t.id, { text: `${t.text.slice(0, s)}\t${t.text.slice(e)}` })
        queueMicrotask(() => editor?.setSelectionRange(s + 1, s + 1))
      } else {
        // A selection indents/outdents its lines; it is never replaced.
        const r = indentLines(t.text, s, e, event.shiftKey)
        update(t.id, { text: r.text })
        queueMicrotask(() => editor?.setSelectionRange(r.start, r.end))
      }
    }
  }

  function syncScroll() {
    if (gutter && editor) gutter.scrollTop = editor.scrollTop
  }

  let copiedTimer: ReturnType<typeof setTimeout> | null = null
  async function copyResult() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(resultToTsv(result.columns, result.rows))
      copied = true
      if (copiedTimer) clearTimeout(copiedTimer)
      copiedTimer = setTimeout(() => (copied = false), 1200)
    } catch {
      copied = false
      findStatus = 'Copy failed: clipboard unavailable'
      findOpen = true
    }
  }
</script>

<div class="dax-view" onkeydown={(e) => { if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) { e.preventDefault(); void run() } }}>
  <div class="command-bar">
    {#if tab?.running}
      <button class="run cancel" onclick={() => void cancel()} title="Cancel the running query">
        <Icon name="stop" size={16} /> Cancel
      </button>
    {:else}
      <button class="run" onclick={() => void run()} disabled={!tab || !backend.hasBackend || tabs.some((t) => t.running)} title={!backend.hasBackend ? 'Run needs the PowerBIN backend' : tabs.some((t) => t.running) ? 'Another query is running; cancel it first' : 'Run the query, or the selected lines (F5, Ctrl+Enter)'}>
        <Icon name="play" size={16} /> Run
      </button>
    {/if}
    <span class="hint">
      {#if tab?.running}<span class="spinner" aria-hidden="true"></span> Running…
      {:else if hasData === null}Loading data…
      {:else if !hasData}No data loaded: Refresh first, or queries return empty / blank results.
      {:else}Read-only: queries never change the model.{/if}
    </span>
  </div>

  {#if findOpen}
    <div class="find-bar" role="search">
      <input bind:this={findInput} bind:value={findText} placeholder="Find" aria-label="Find" oninput={() => (findStatus = '')} onkeydown={(e) => { if (e.key === 'Enter') findStep(); else if (e.key === 'Escape') { e.stopPropagation(); findOpen = false; editor?.focus() } }} />
      <button onclick={findStep}>Find next</button>
      <input bind:value={replaceText} placeholder="Replace with" aria-label="Replace with" onkeydown={(e) => { if (e.key === 'Enter') replaceStep(false); else if (e.key === 'Escape') { e.stopPropagation(); findOpen = false; editor?.focus() } }} />
      <button onclick={() => replaceStep(false)}>Replace</button>
      <button onclick={() => replaceStep(true)}>Replace all</button>
      <span class="muted">{findStatus}</span>
      <button onclick={() => (findOpen = false)} aria-label="Close find">✕</button>
    </div>
  {/if}

  <div class="editor-wrap">
    <div class="gutter" bind:this={gutter} aria-hidden="true">
      {#each Array.from({ length: lineCount }, (_, i) => i + 1) as n (n)}<div>{n}</div>{/each}
    </div>
    {#if tab}
      <textarea
        bind:this={editor}
        class="editor"
        spellcheck="false"
        autocomplete="off"
        wrap="off"
        value={tab.text}
        oninput={(e) => { findStatus = ''; update(tab.id, { text: (e.currentTarget as HTMLTextAreaElement).value }) }}
        onkeydown={keydown}
        onscroll={syncScroll}
        aria-label="DAX query"
      ></textarea>
    {/if}
  </div>

  <section class="results" aria-label="Results">
    <header>
      <strong>Results</strong>
      {#if tab?.result && !tab.error && tab.result.tables.length > 1}
        <select value={resultIndex} onchange={(e) => { copied = false; update(tab.id, { resultIndex: Number((e.currentTarget as HTMLSelectElement).value) }) }} aria-label="Result table">
          {#each tab.result.tables as _, i (i)}<option value={i}>Result {i + 1} of {tab.result.tables.length}</option>{/each}
        </select>
      {/if}
      {#if result && !tab?.error}
        <span class="muted">
          {result.totalRows.toLocaleString()} row{result.totalRows === 1 ? '' : 's'}{result.truncated ? ` (first ${result.rows.length.toLocaleString()} shown)` : ''} · {tab?.result?.durationMs.toLocaleString()} ms
        </span>
        <button class="cmd" onclick={copyResult} title={result.truncated ? `Copy the first ${result.rows.length.toLocaleString()} rows as tab-separated text` : 'Copy the result as tab-separated text'}><Icon name="copy" size={14} /> {copied ? 'Copied' : result.truncated ? `Copy first ${result.rows.length.toLocaleString()}` : 'Copy'}</button>
      {/if}
      {#if tab?.cancelled && tab.result && !tab.error}<span class="muted">Last run cancelled; showing the previous result.</span>{/if}
      {#if stale && !tab?.running}<span class="muted">{tab?.ranWithoutData && hasData ? 'Ran before data loaded; run again for current values.' : 'Query changed since this result.'}</span>{/if}
    </header>
    <div class="grid">
      {#if tab?.error}
        <p class="error" role="alert"><Icon name="error" size={14} /> {tab.error}</p>
      {:else if tab?.cancelled && !tab.result}
        <p class="empty-hint">The query was cancelled.</p>
      {:else if !tab?.result}
        <p class="empty-hint">Run a query to see its results here.</p>
      {:else if !result}
        <p class="empty-hint">The query returned no table.</p>
      {:else}
        <table>
          <thead>
            <tr>{#each result.columns as c, i (i)}<th scope="col" class:num={c.numeric} title={`${c.name} · ${c.dataType}${c.formatString ? ` · ${c.formatString}` : ''}`}>{c.name}</th>{/each}</tr>
          </thead>
          <tbody>
            {#each result.rows as row, r (r)}
              <tr>{#each row as cell, i (i)}<td class:num={result.columns[i]?.numeric} class:blank={cell.isBlank} title={cell.isBlank ? undefined : cell.text}>{cell.isBlank ? '' : daxCellDisplay(cell.text, result.columns[i]?.formatString, result.columns[i]?.numeric)}</td>{/each}</tr>
            {/each}
          </tbody>
        </table>
        {#if result.rows.length === 0}<p class="empty-hint">The query returned 0 rows.</p>{/if}
      {/if}
    </div>
  </section>

  <nav class="query-tabs" aria-label="Queries">
    {#each tabs as t (t.id)}
      <span class="qtab" class:active={t.id === tab?.id}>
        <button class="qname" onclick={(e) => { copied = false; active = t.id; (e.currentTarget as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' }) }}>
          {#if t.running}<span class="spinner" aria-hidden="true" title="Running"></span>
          {:else if t.error}<span class="state error" title="Error"><Icon name="error" size={12} /></span>
          {:else if t.cancelled}<span class="state" title="Cancelled"><Icon name="stop" size={12} /></span>
          {:else if t.result}<span class="state ok" title="Succeeded"><Icon name="check" size={12} /></span>{/if}
          {t.name}
        </button>
        {#if tabs.length > 1}
          <button class="qclose" onclick={() => closeTab(t.id)} title="Close the query" aria-label={`Close ${t.name}`}><Icon name="close" size={10} /></button>
        {/if}
      </span>
    {/each}
    <button class="qadd" onclick={() => addQuery('EVALUATE\n\t', false)} title="New query" aria-label="New query"><Icon name="add" size={16} /></button>
  </nav>
</div>

<style>
  .dax-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: var(--color-pane);
  }

  .command-bar {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--color-border);
  }

  .run {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 14px;
    border: none;
    border-radius: 4px;
    background: var(--color-brand);
    color: #fff;
    font-weight: 600;
    cursor: pointer;
  }

  .run:hover:not(:disabled) {
    background: var(--color-brand-hover);
  }

  .run:disabled {
    background: var(--color-border-strong);
    cursor: default;
  }

  .run.cancel {
    background: var(--color-danger);
  }

  .state {
    display: inline-flex;
    color: var(--color-text-muted);
  }

  .state.ok {
    color: var(--color-brand);
  }

  .state.error {
    color: var(--color-danger);
  }

  .cmd {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    background: var(--color-pane);
    font-size: 12px;
    cursor: pointer;
  }

  .cmd:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .cmd:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  .hint {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 8px;
    color: var(--color-text-muted);
    font-size: 12px;
  }

  .editor-wrap {
    display: flex;
    flex: 1 1 50%;
    min-height: 120px;
    border-bottom: 1px solid var(--color-border-strong);
  }

  .gutter {
    flex: none;
    width: 48px;
    padding: 8px 8px 8px 0;
    overflow: hidden;
    background: var(--color-code-bg);
    color: var(--color-text-subtle);
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 20px;
    text-align: right;
    user-select: none;
    -webkit-user-select: none;
  }

  .editor {
    flex: 1;
    min-width: 0;
    padding: 8px 10px;
    border: none;
    outline: none;
    resize: none;
    background: var(--color-pane);
    color: var(--color-text);
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 20px;
    tab-size: 4;
    white-space: pre;
  }

  .results {
    display: flex;
    flex: 1 1 50%;
    flex-direction: column;
    min-height: 100px;
  }

  .results header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 10px;
    padding: 4px 10px;
    border-bottom: 1px solid var(--color-border);
    font-size: 12px;
  }

  .results select {
    font-size: 12px;
  }

  .grid {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  table {
    border-collapse: collapse;
    font-size: 12px;
    white-space: nowrap;
  }

  th,
  td {
    max-width: 360px;
    padding: 3px 10px;
    overflow: hidden;
    border-right: 1px solid var(--color-border);
    border-bottom: 1px solid var(--color-border);
    text-align: left;
    text-overflow: ellipsis;
  }

  th {
    position: sticky;
    top: 0;
    background: var(--color-chrome);
    font-weight: 600;
  }

  .num {
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  tbody tr:nth-child(even) {
    background: #fafafa;
  }

  .error {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    margin: 10px;
    color: var(--color-danger);
    font-family: var(--font-mono);
    font-size: 12px;
    white-space: pre-wrap;
  }

  .query-tabs {
    display: flex;
    flex: none;
    height: var(--pagetabs-height);
    overflow-x: auto;
    overflow-y: hidden;
    border-top: 1px solid var(--color-border);
    background: var(--color-pagetabs);
  }

  .qtab {
    flex: none;
  }

  .qtab {
    position: relative;
    display: inline-flex;
    align-items: center;
    border-right: 1px solid var(--color-border);
  }

  .qtab.active {
    background: var(--color-pane);
  }

  .qtab.active::after {
    content: '';
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 3px;
    background: var(--color-brand);
  }

  .qname {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 100%;
    padding: 0 8px 0 16px;
    border: none;
    background: transparent;
    font-size: 13px;
    cursor: pointer;
  }

  .qtab.active .qname {
    font-weight: 600;
  }

  .qclose,
  .qadd {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    margin-right: 6px;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .qadd {
    position: sticky;
    right: 0;
    flex: none;
    width: 40px;
    height: 100%;
    margin: 0;
    background: var(--color-pagetabs);
  }

  .qclose:hover,
  .qadd:hover {
    background: var(--color-hover);
  }

  .spinner {
    width: 12px;
    height: 12px;
    border: 2px solid var(--color-border);
    border-top-color: var(--color-brand);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .find-bar { display: flex; gap: 6px; align-items: center; padding: 6px 8px; border-bottom: 1px solid var(--border, #ddd); }
  .find-bar input { padding: 3px 6px; }
</style>
