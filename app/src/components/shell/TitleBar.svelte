<script module lang="ts">
  import type { IconName } from '../../lib/icons'

  /** A title bar search result: a ribbon command or a model field. */
  export interface SearchItem {
    kind: 'command' | 'field'
    label: string
    detail?: string
    icon: IconName
    enabled: boolean
    run: () => void
  }

  /** A Quick Access Toolbar button: its state, tooltip (with the shortcut) and action. */
  export interface QatAction {
    enabled: boolean
    title: string
    run: () => void
  }
</script>

<script lang="ts">
  import Icon from '../Icon.svelte'
  import { NOT_AVAILABLE } from '../../lib/shell'
  import { isSearchShortcut } from '../../lib/editing'

  // Title bar row: app mark, Quick Access Toolbar (Save, Undo and Redo of the document's edit
  // history), the centered document title and the search box (commands and fields).
  let { title, items, qat, docName = null, saveState = '', onrename }: { title: string; items: SearchItem[]; qat: { save: QatAction; undo: QatAction; redo: QatAction }; docName?: string | null; saveState?: string; onrename?: (name: string) => void } = $props()
  let editingName = $state<string | null>(null)
  function commitName() { const n = editingName?.trim(); editingName = null; if (n && n !== docName) onrename?.(n) }

  const qatButtons = $derived<Array<{ action: QatAction; icon: IconName; label: string }>>([
    { action: qat.save, icon: 'save', label: 'Save' },
    { action: qat.undo, icon: 'undo', label: 'Undo' },
    { action: qat.redo, icon: 'redo', label: 'Redo' },
  ])

  let query = $state('')
  let open = $state(false)
  let input = $state<HTMLInputElement | null>(null)
  let active = $state(0)

  const q = $derived(query.trim().toLowerCase())
  const results = $derived.by(() => {
    if (!q) return []
    // Every word must match somewhere: "measure new" finds
    // "New measure" (exact-phrase matching found nothing).
    const words = q.split(/\s+/)
    const hit = (i: SearchItem) => {
      const hay = `${i.label} ${i.detail ?? ''}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    }
    const commands = items.filter((i) => i.kind === 'command' && hit(i)).slice(0, 8)
    const fields = items.filter((i) => i.kind === 'field' && hit(i)).slice(0, 10)
    return [...commands, ...fields]
  })

  function run(item: SearchItem) {
    if (!item.enabled) return
    item.run()
    query = ''
    open = false
    input?.blur()
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      query = ''
      open = false
      input?.blur()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      active = results.length ? Math.min(results.length - 1, active + 1) : 0
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      active = Math.max(0, Math.min(active, results.length - 1) - 1)
    } else if (event.key === 'Enter') {
      const item = results[Math.min(active, results.length - 1)]
      if (item) run(item)
    }
  }

  $effect(() => {
    void q
    active = 0
  })

  /** Alt+Q focuses the search box, as in Desktop. */
  function globalKey(event: KeyboardEvent) {
    if (isSearchShortcut(event)) {
      event.preventDefault()
      input?.focus()
    }
  }
</script>

<svelte:window onkeydown={globalKey} />

<header class="title-bar">
  <div class="left">
    <span class="mark" aria-hidden="true"></span>
    <div class="qat" role="toolbar" aria-label="Quick access toolbar">
      {#each qatButtons as b (b.label)}
        <button disabled={!b.action.enabled} title={b.action.title} aria-label={b.action.title} onclick={b.action.run}><Icon name={b.icon} size={16} /></button>
      {/each}
    </div>
  </div>
  <div class="title" title={title}>
    {#if editingName !== null}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="name-edit" bind:value={editingName} autofocus aria-label="Document name"
        onblur={commitName}
        onkeydown={(e) => { if (e.key === 'Enter') commitName(); if (e.key === 'Escape') editingName = null }} />
    {:else if docName && onrename}
      <button class="name" title="Click to rename" onclick={() => (editingName = docName)}>{docName}</button>
    {:else}{docName ?? title}{/if}
    {#if saveState}<span class="save-state">{saveState}</span>{/if}
  </div>
  <div class="search-wrap">
    <label class="search" class:focused={open}>
      <Icon name="search" size={16} />
      <input
        bind:this={input}
        type="search"
        placeholder="Search commands and fields"
        bind:value={query}
        onfocus={() => (open = true)}
        onblur={() => setTimeout(() => (open = false), 150)}
        onkeydown={keydown}
        aria-label="Search commands and fields (Alt+Q)"
        title="Search commands and fields (Alt+Q)"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="title-search-results"
        aria-activedescendant={open && results.length ? `title-search-option-${Math.min(active, results.length - 1)}` : undefined}
      />
    </label>
    {#if open && q}
      <div class="results" id="title-search-results" role="listbox">
        {#each results as item, i (i)}
          {#if i === 0 || results[i - 1].kind !== item.kind}
            <div class="section">{item.kind === 'command' ? 'Actions' : 'Fields'}</div>
          {/if}
          <button
            id={`title-search-option-${i}`}
            role="option"
            aria-selected={i === active}
            class:active={i === active}
            disabled={!item.enabled}
            title={item.enabled ? item.detail : NOT_AVAILABLE}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => run(item)}
          >
            <Icon name={item.icon} size={16} />
            <span class="label">{item.label}</span>
            {#if item.detail}<span class="detail">{item.detail}</span>{/if}
          </button>
        {:else}
          <div class="none">No commands or fields match “{query}”.</div>
        {/each}
      </div>
    {/if}
  </div>
  <div class="right"></div>
</header>

<style>
  .title-bar {
    position: relative;
    z-index: 60;
    display: grid;
    flex: none;
    grid-template-columns: minmax(150px, 1fr) auto minmax(220px, 420px) minmax(40px, 1fr);
    align-items: center;
    gap: 16px;
    height: var(--titlebar-height);
    padding: 0 8px;
    background: var(--color-ribbon-deep);
    color: var(--color-ribbon-text);
  }

  .left {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .mark {
    width: 22px;
    height: 22px;
    margin-left: 4px;
    border-radius: 5px;
    background: #fff url('/favicon.svg') center / 82% no-repeat;
  }

  .qat {
    display: flex;
    gap: 2px;
  }

  .qat button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 26px;
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }

  .qat button:hover:not(:disabled) {
    background: var(--color-ribbon-hover);
  }

  .qat button:disabled {
    color: #7286a6;
    cursor: default;
  }

  .name { background: none; border: none; color: inherit; font: inherit; cursor: text; padding: 2px 6px; border-radius: 4px; }
  .name:hover { background: var(--color-ribbon-hover); }
  .name-edit { font: inherit; text-align: center; border: 1px solid var(--color-brand); border-radius: 4px; padding: 2px 6px; background: var(--color-pane); color: var(--color-text); caret-color: var(--color-text); }
  .save-state { margin-left: 8px; font-size: 11px; color: var(--color-ribbon-muted); }
  .title {
    overflow: hidden;
    font-size: 13px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-wrap {
    position: relative;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    background: var(--color-pane);
    color: var(--color-text-muted);
  }

  .search.focused {
    border-color: var(--color-brand);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--color-text);
    font-size: 13px;
  }

  .results {
    position: absolute;
    top: 30px;
    right: 0;
    left: 0;
    max-height: 420px;
    overflow: auto;
    padding: 4px 0;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    background: var(--color-pane);
    /* The dropdown is a light pane under the dark title bar: without an
       explicit colour the labels inherited the ribbon's near-white text
       and were invisible except on the highlighted row. */
    color: var(--color-text);
    box-shadow: 0 8px 16px rgb(0 0 0 / 0.14);
  }

  .section {
    padding: 6px 12px 2px;
    color: var(--color-text-muted);
    font-size: 11px;
    font-weight: 600;
  }

  .results button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 12px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }

  .results button.active,
  .results button:hover:not(:disabled) {
    background: var(--color-ribbon-hover);
    color: var(--color-ribbon-text);
  }

  .results button.active .detail,
  .results button:hover:not(:disabled) .detail {
    color: var(--color-ribbon-muted);
  }

  .results button:disabled {
    color: #7286a6;
    cursor: default;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    margin-left: auto;
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .none {
    padding: 8px 12px;
    color: var(--color-text-muted);
    font-style: italic;
  }

  /* Mobile (390px): the desktop grid minimums (150 + 220 + 40 + gaps)
     overflow the viewport and clip the search box; shrink to three
     columns (the empty right spacer goes) and let the title ellipsize. */
  @media (max-width: 640px) {
    .title-bar {
      grid-template-columns: auto minmax(0, 1fr) minmax(100px, 140px);
      gap: 8px;
    }
    .right { display: none; }
    .left { gap: 6px; }
    .qat button { width: 24px; }
    .title { min-width: 0; }
    .search-wrap { min-width: 0; }
  }
</style>
