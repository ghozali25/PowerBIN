<script lang="ts">
  import Icon from '../Icon.svelte'
  import type { FilterDto, PageDto, ReportDto, VisualDto } from '../../lib/bindings'
  import type { SelectionOut } from '../../lib/ops'
  import type { SelectedId } from '../../lib/model'
  import { canonicalSummaryDates, filterCardValues, friendlyFilterSummary, parseFilterCardInput } from '../../lib/dashboard'

  // Filters pane: search, then "Filters on this visual" (with a visual
  // selected), "Filters on this page" and "Filters on all pages" filter cards. Cards hidden in
  // reading view (`isHiddenInViewMode`) are not shown (a footnote can reveal them); locked
  // cards (`isLockedInViewMode`) carry a lock. Cards expand to the filter type and the DAX-like
  // condition. The canvas's slicer selections and cross-filter are listed under the page's
  // filters as "Slicer: …" / "Selection: …" cards with a clear button.
  let {
    report,
    page,
    visual,
    selected,
    onselect,
    selections = [],
    onclearselection,
    onselectvisualname,
    canEdit = false,
    onclearfilter,
    selectedField = null,
    onaddfilter,
    onsetfilter,
  }: {
    report: ReportDto | null
    page: PageDto | null
    visual: VisualDto | null
    selected: SelectedId
    onselect: (id: number) => void
    /** Slicer selections and the cross-filter of the rendered page. */
    selections?: SelectionOut[]
    /** Clears a slicer's selection or the cross-filter of a visual. */
    onclearselection?: (visual: string) => void
    /** Selects a visual of the page by name. */
    onselectvisualname?: (name: string) => void
    /** The document can be edited: filter cards get a clear (eraser) button. */
    canEdit?: boolean
    /** Clears a filter card's condition (`report.filter.clear`); the card stays. */
    onclearfilter?: (scope: 'report' | 'page' | 'visual', filter: FilterDto) => void
    selectedField?: { label: string; ref: string } | null
    onaddfilter?: (scope: 'report' | 'page' | 'visual') => void
    /** Sets a filter card's values (`report.filter.set`); empty = (All). */
    onsetfilter?: (scope: 'report' | 'page' | 'visual', filter: FilterDto, values: string[], inverted: boolean) => void
  } = $props()

  let search = $state('')
  let open = $state<Record<number, boolean>>({})
  let showHidden = $state(false)

  const visible = (f: FilterDto) => showHidden || !f.hidden
  const hiddenCount = $derived([...(visual?.filters ?? []), ...(page?.filters ?? []), ...(report?.filters ?? [])].filter((f) => f.hidden).length)

  const q = $derived(search.trim().toLowerCase())
  const shownSelections = $derived(selections.filter((s) => !q || s.label.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)))
  const title = (f: FilterDto) => f.displayName ?? f.field?.replace(/^'?([^'[]*)'?\[(.*)\]$/, '$2') ?? f.name
  const matches = (f: FilterDto) => !q || title(f).toLowerCase().includes(q) || (f.field?.toLowerCase().includes(q) ?? false)

  const friendly = (f: FilterDto): string => friendlyFilterSummary(f.summary, f.filterType)

  /** Card editor drafts, keyed by scope + filter name (ids repeat across documents). */
  let drafts = $state<Record<string, string>>({})
  const draftKey = (scope: string, f: FilterDto) => `${scope}:${f.name}`
  const draftOf = (scope: string, f: FilterDto) =>
    drafts[draftKey(scope, f)] ?? (filterCardValues(f.summary)?.values.join(', ') ?? '')

  const sections = $derived([
    ...(visual ? [{ id: 'visual', label: 'Filters on this visual', filters: visual.filters }] : []),
    ...(page ? [{ id: 'page', label: 'Filters on this page', filters: page.filters }] : []),
    ...(report ? [{ id: 'report', label: 'Filters on all pages', filters: report.filters }] : []),
  ])
</script>

<div class="filters-pane">
  <label class="search">
    <Icon name="search" size={14} />
    <input type="search" placeholder="Search" bind:value={search} aria-label="Search filter cards" />
  </label>

  {#if !report}
    <p class="empty-hint">No report.</p>
  {/if}

  {#each sections as s (s.id)}
    {@const shown = s.filters.filter((f) => visible(f) && matches(f))}
    <section>
      <h3>{s.label}</h3>
      {#if s.id === 'page'}
        {#each shownSelections as sel (`${sel.kind}:${sel.visual}`)}
          <div class="card selection-card">
            <div class="card-head">
              <button class="card-title" onclick={() => onselectvisualname?.(sel.visual)} title={`${sel.fields.join(', ')}\n${sel.summary}`}>
                <span class="name">{sel.kind === 'slicer' ? 'Slicer' : 'Selection'}: {sel.label}</span>
                <span class="condition">{canonicalSummaryDates(sel.summary)}</span>
              </button>
              <span class="flags">
                <button class="chev" onclick={() => onclearselection?.(sel.visual)} title={sel.kind === 'slicer' ? 'Clear selections' : 'Clear the selection'} aria-label="Clear">
                  <Icon name="close" size={12} />
                </button>
              </span>
            </div>
          </div>
        {/each}
      {/if}
      {#each shown as f (f.id)}
        {@const expanded = open[f.id] ?? false}
        <div class="card" class:selected={selected === f.id} class:hidden-card={f.hidden}>
          <div class="card-head">
            <button class="card-title" onclick={() => onselect(f.id)} title={`${f.field ?? f.name}\n${f.summary}`}>
              <span class="name">{title(f)}</span>
              <span class="condition">{friendly(f)}</span>
            </button>
            <span class="flags">
              {#if canEdit && onclearfilter && f.summary && f.summary !== 'All values (no condition)'}
                <button class="chev" onclick={() => onclearfilter?.(s.id as 'report' | 'page' | 'visual', f)} title="Clear filter (the card stays, showing (All))" aria-label={`Clear filter ${title(f)}`}>
                  <Icon name="close" size={14} />
                </button>
              {/if}
              {#if f.locked}<span title="Locked: report readers cannot change this filter"><Icon name="lock" size={14} /></span>{/if}
              {#if f.hidden}<span title="Hidden: report readers do not see this filter"><Icon name="hidden" size={14} /></span>{/if}
              <button class="chev" onclick={() => (open[f.id] = !expanded)} aria-expanded={expanded} aria-label={expanded ? 'Collapse the filter card' : 'Expand the filter card'}>
                <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={14} />
              </button>
            </span>
          </div>
          {#if expanded}
            <dl class="details">
              <dt>Filter type</dt>
              <dd>{f.filterType}</dd>
              {#if f.field}<dt>Field</dt><dd class="mono">{f.field}</dd>{/if}
              <dt>Condition</dt>
              <dd class="mono">{f.summary || '—'}</dd>
            </dl>
            {#if canEdit && onsetfilter && f.field}
              {@const parsed = filterCardValues(f.summary)}
              {#if parsed || !f.summary || f.summary === 'All values (no condition)'}
                <div class="editor">
                  <label>
                    <span>{parsed?.inverted ? 'Exclude values' : 'Keep values'} (comma separated, empty = All)</span>
                    <input
                      type="text"
                      value={draftOf(s.id, f)}
                      placeholder="All"
                      aria-label={`Values for ${title(f)}`}
                      oninput={(e) => (drafts = { ...drafts, [draftKey(s.id, f)]: (e.target as HTMLInputElement).value })}
                      onkeydown={(e) => {
                        if (e.key === 'Enter') onsetfilter?.(s.id as 'report' | 'page' | 'visual', f, parseFilterCardInput(draftOf(s.id, f)), parsed?.inverted ?? false)
                      }}
                    />
                  </label>
                  <div class="editor-actions">
                    <button type="button" onclick={() => onsetfilter?.(s.id as 'report' | 'page' | 'visual', f, parseFilterCardInput(draftOf(s.id, f)), parsed?.inverted ?? false)}>Apply</button>
                    <button type="button" class="ghost" onclick={() => { drafts = { ...drafts, [draftKey(s.id, f)]: '' }; onsetfilter?.(s.id as 'report' | 'page' | 'visual', f, [], false) }}>Clear</button>
                  </div>
                </div>
              {:else}
                <p class="none editor-note">Range or advanced condition: change it on the slicer, or clear the card.</p>
              {/if}
            {/if}
          {/if}
        </div>
      {:else}
        {#if q && s.filters.length > 0 && !(s.id === 'page' && shownSelections.length > 0)}<p class="none">No matching filters.</p>{/if}
      {/each}
      <button type="button" class="drop" disabled={!canEdit || !selectedField}
        title={!canEdit ? 'Editing requires a local model' : !selectedField ? 'Select a column or measure in the Data pane first' : `Add ${selectedField.label} filter`}
        onclick={() => onaddfilter?.(s.id as 'report' | 'page' | 'visual')}>
        {selectedField ? `+ Add ${selectedField.label}` : 'Add data fields here'}
      </button>
    </section>
  {/each}

  {#if hiddenCount > 0}
    <label class="hidden-note" title="Filter cards hidden in reading view (isHiddenInViewMode) still apply">
      <input type="checkbox" bind:checked={showHidden} />
      Show {hiddenCount} hidden filter card{hiddenCount === 1 ? '' : 's'}
    </label>
  {/if}
</div>

<style>
  .filters-pane {
    padding: 0 12px 16px;
  }

  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    margin-bottom: 6px;
    padding: 0 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    background: var(--color-pane);
    box-shadow: 0 1px 2px rgba(0,0,0,.05);
    color: var(--color-text-muted);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
  }

  .search:focus-within {
    outline: 2px solid var(--color-border-strong);
    outline-offset: 1px;
  }

  h3 {
    margin: 12px 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  /* shadcn Card pattern (local, no dependency): border, rounded-lg,
     subtle shadow; selected gets the ring. */
  .card {
    margin-bottom: 8px;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-pane);
    box-shadow: 0 1px 2px rgba(0,0,0,.05);
    overflow: hidden;
  }

  .card.selected {
    border-color: var(--color-brand);
    box-shadow: 0 0 0 1px var(--color-brand);
  }

  .hidden-card .name {
    color: var(--color-text-muted);
  }

  .card-head {
    display: flex;
    align-items: flex-start;
  }

  .card-title {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    padding: 6px 4px 6px 10px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }

  .name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .condition {
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flags {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 4px 0 0;
    color: var(--color-text-muted);
  }

  .flags > span {
    display: inline-flex;
  }

  .chev {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }

  .chev:hover {
    background: var(--color-hover);
  }

  .details {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 3px 10px;
    margin: 0;
    padding: 4px 10px 8px;
    border-top: 1px solid var(--color-border);
    font-size: 12px;
  }

  dt {
    color: var(--color-text-muted);
  }

  dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .mono {
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .drop {
    width: 100%;
    text-align: left;
    background: transparent;
    cursor: pointer;
    padding: 7px 10px;
    border: 1px dashed var(--color-border-strong);
    border-radius: 6px;
    color: var(--color-text-subtle);
    font-size: 12px;
  }

  .selection-card {
    border-left: 3px solid var(--color-brand);
  }

  .hidden-note {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 12px;
    color: var(--color-text-muted);
    font-size: 12px;
  }

  .editor {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px 10px 8px;
    border-top: 1px solid var(--color-border);
    font-size: 12px;
  }
  .editor label { display: flex; flex-direction: column; gap: 4px; color: var(--color-text-muted); }
  .editor input {
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    background: var(--color-pane);
    color: var(--color-text);
  }
  .editor-actions { display: flex; gap: 6px; }
  .editor-actions button {
    height: 26px;
    padding: 0 12px;
    border: 1px solid var(--color-brand);
    border-radius: 6px;
    background: var(--color-brand);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .editor-actions button.ghost { background: transparent; color: var(--color-text); border-color: var(--color-border-strong); }
  .editor-note { padding: 4px 10px 8px; }

  .none {
    margin: 0 0 6px;
    color: var(--color-text-subtle);
    font-size: 12px;
  }
</style>
