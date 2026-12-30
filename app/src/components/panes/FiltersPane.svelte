<script lang="ts">
  import Icon from '../Icon.svelte'
  import type { FilterDto, PageDto, ReportDto, VisualDto } from '../../lib/bindings'
  import type { SelectionOut } from '../../lib/ops'
  import type { SelectedId } from '../../lib/model'
  import { canonicalSummaryDates, dropdownSummary, friendlyFilterSummary, parseFilterCardInput } from '../../lib/dashboard'
  import {
    MODE_LABELS,
    RELATIVE_PERIODS,
    advancedOperators,
    cardEditable,
    checklistValues,
    draftError,
    draftFromEditor,
    draftBaseKey,
    draftIsCurrent,
    draftIsUnchanged,
    draftPayload,
    filterDraftKey,
    filterModes,
    isDateType,
    isNumericType,
    parseColumnRef,
    relativePeriodLabel,
    toggleValue,
    type FilterDraft,
    type FilterMode,
    type FilterScopeName,
    type FilterSetPayload,
  } from '../../lib/filterEditor'

  // Filters pane: search, then "Filters on this visual" (with a visual
  // selected), "Filters on this page" and "Filters on all pages" filter cards. Cards hidden in
  // reading view (`isHiddenInViewMode`) are not shown (a footnote can reveal them in authoring);
  // locked cards (`isLockedInViewMode`) carry a lock and are authoring-only. Every other card
  // expands to its editor — Basic (shadcn multi-select dropdown over the column's distinct
  // values), Advanced, Between and Relative date, as the field type allows — in authoring and
  // in reading (view) mode alike, as in Power BI. The canvas's slicer selections and
  // cross-filter are listed under the page's filters as "Slicer: …" / "Selection: …" cards.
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
    canFilterEdit = false,
    docKey = '',
    onclearfilter,
    selectedField = null,
    onaddfilter,
    onsetfilter,
    onloaddistinct,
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
    /** Authoring: add cards, edit locked cards, reveal hidden cards. */
    canEdit?: boolean
    /** Cards can be edited at all (authoring or reading mode). */
    canFilterEdit?: boolean
    /** Document+report+page+visual identity: drafts never cross it. */
    docKey?: string
    /** Clears a filter card's condition (`report.filter.clear`); the card stays. */
    onclearfilter?: (scope: FilterScopeName, filter: FilterDto) => void
    selectedField?: { label: string; ref: string } | null
    onaddfilter?: (scope: FilterScopeName) => void
    /** Applies a card editor draft (`report.filter.set`). */
    onsetfilter?: (scope: FilterScopeName, filter: FilterDto, payload: FilterSetPayload) => void
    /** Distinct values of the card's column, when safely available. */
    onloaddistinct?: (filter: FilterDto) => Promise<{ values: string[]; truncated: boolean } | null>
  } = $props()

  let search = $state('')
  let open = $state<Record<string, boolean>>({})
  let showHidden = $state(false)
  /** The Basic dropdown whose popover is open (one at a time), by draft key. */
  let openDropdown = $state<string | null>(null)
  let valueSearch = $state<Record<string, string>>({})

  const visible = (f: FilterDto) => (canEdit && showHidden) || !f.hidden
  const hiddenCount = $derived([...(visual?.filters ?? []), ...(page?.filters ?? []), ...(report?.filters ?? [])].filter((f) => f.hidden).length)

  const q = $derived(search.trim().toLowerCase())
  const shownSelections = $derived(selections.filter((s) => !q || s.label.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)))
  const title = (f: FilterDto) => f.displayName ?? f.field?.replace(/^'?([^'[]*)'?\[(.*)\]$/, '$2') ?? f.name
  const matches = (f: FilterDto) => !q || title(f).toLowerCase().includes(q) || (f.field?.toLowerCase().includes(q) ?? false)

  const friendly = (f: FilterDto): string => friendlyFilterSummary(f.summary, f.filterType)

  const keyOf = (scope: FilterScopeName, f: FilterDto) => filterDraftKey(docKey, scope, f.name)

  /** Editor drafts, keyed by document+page+visual+scope+name and the
   *  editor state they were drafted against, so a draft cannot leak into a
   *  same-named card on another page/visual/document or survive an
   *  apply/undo that changed the card under it. */
  let drafts = $state<Record<string, { baseSummary: string; draft: FilterDraft }>>({})
  const draftOf = (scope: FilterScopeName, f: FilterDto): FilterDraft => {
    const stored = drafts[keyOf(scope, f)]
    return draftIsCurrent(stored, draftBaseKey(f.editor)) ? stored.draft : draftFromEditor(f.editor)
  }
  const setDraft = (scope: FilterScopeName, f: FilterDto, draft: FilterDraft) => {
    drafts = { ...drafts, [keyOf(scope, f)]: { baseSummary: draftBaseKey(f.editor), draft } }
  }
  const patchDraft = (scope: FilterScopeName, f: FilterDto, patch: Partial<FilterDraft>) =>
    setDraft(scope, f, { ...draftOf(scope, f), ...patch })

  /** Distinct values per card, loaded lazily on expand. */
  let distinct = $state<Record<string, { values: string[]; truncated: boolean } | 'loading' | 'unavailable'>>({})
  const loadDistinct = (scope: FilterScopeName, f: FilterDto) => {
    const key = keyOf(scope, f)
    if (!onloaddistinct || distinct[key] || !parseColumnRef(f.field)) return
    distinct = { ...distinct, [key]: 'loading' }
    const forKey = key
    void onloaddistinct(f).then((result) => {
      // A late answer for a card of a document/page already left must
      // not paint its values into the card now shown under this key.
      if (!forKey.startsWith(`${docKey}\0`)) return
      // Do not cache "unavailable": data may still be refreshing, and
      // a cached miss left the dropdown with only the selected values
      // for the whole session. Clearing the key retries on next open.
      if (!result || result.values.length === 0) {
        const next = { ...distinct }
        delete next[forKey]
        distinct = next
        return
      }
      distinct = { ...distinct, [forKey]: result }
    })
  }

  const editable = (f: FilterDto) =>
    onsetfilter != null &&
    f.field != null &&
    cardEditable({ canEdit, canFilterEdit, locked: f.locked, mode: f.editor.mode })

  const apply = (scope: FilterScopeName, f: FilterDto) => {
    const draft = draftOf(scope, f)
    if (draftError(draft, f.editor)) return
    openDropdown = null
    onsetfilter?.(scope, f, draftPayload(draft))
  }

  const sections = $derived([
    ...(visual ? [{ id: 'visual' as FilterScopeName, label: 'Filters on this visual', filters: visual.filters }] : []),
    ...(page ? [{ id: 'page' as FilterScopeName, label: 'Filters on this page', filters: page.filters }] : []),
    ...(report ? [{ id: 'report' as FilterScopeName, label: 'Filters on all pages', filters: report.filters }] : []),
  ])

  const inputType = (f: FilterDto) => (isDateType(f.editor.dataType) ? 'date' : 'text')
  const inputMode = (f: FilterDto) => (isNumericType(f.editor.dataType) ? 'decimal' : undefined)
</script>

<svelte:window
  onclick={(e) => {
    if (openDropdown && !(e.target as HTMLElement).closest('[data-filter-dropdown]')) openDropdown = null
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') openDropdown = null
  }}
/>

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
        {@const key = keyOf(s.id, f)}
        {@const expanded = open[key] ?? false}
        {@const draft = draftOf(s.id, f)}
        {@const error = draftError(draft, f.editor)}
        {@const unchanged = draftIsUnchanged(draft, f.editor)}
        <div class="card" class:selected={selected === f.id} class:hidden-card={f.hidden}>
          <div class="card-head">
            <button class="card-title" onclick={() => onselect(f.id)} title={`${f.field ?? f.name}\n${f.summary}`}>
              <span class="name">{title(f)}</span>
              <span class="condition">{friendly(f)}</span>
            </button>
            <span class="flags">
              {#if editable(f) && onclearfilter && f.summary && f.summary !== 'All values (no condition)'}
                <button class="chev" onclick={() => onclearfilter?.(s.id, f)} title="Clear filter (the card stays, showing (All))" aria-label={`Clear filter ${title(f)}`}>
                  <Icon name="close" size={14} />
                </button>
              {/if}
              {#if f.locked}<span title="Locked: report readers cannot change this filter"><Icon name="lock" size={14} /></span>{/if}
              {#if f.hidden}<span title="Hidden: report readers do not see this filter"><Icon name="hidden" size={14} /></span>{/if}
              <button
                class="chev"
                onclick={() => {
                  open = { ...open, [key]: !expanded }
                  if (!expanded) loadDistinct(s.id, f)
                }}
                aria-expanded={expanded}
                aria-label={expanded ? 'Collapse the filter card' : 'Expand the filter card'}
              >
                <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={14} />
              </button>
            </span>
          </div>
          {#if expanded}
            {#if editable(f)}
              <div class="editor">
                <label class="field">
                  <span>Filter type</span>
                  <select
                    class="select"
                    aria-label={`Filter type for ${title(f)}`}
                    value={draft.mode}
                    onchange={(e) => patchDraft(s.id, f, { mode: (e.target as HTMLSelectElement).value as FilterMode })}
                  >
                    {#each filterModes(f.editor) as mode (mode)}
                      <option value={mode}>{MODE_LABELS[mode]}</option>
                    {/each}
                  </select>
                </label>

                {#if draft.mode === 'categorical'}
                  {@const loaded = distinct[key]}
                  {@const options = loaded && loaded !== 'loading' && loaded !== 'unavailable' ? checklistValues(loaded.values, draft.values) : []}
                  {@const needle = (valueSearch[key] ?? '').trim().toLowerCase()}
                  {@const listed = needle ? options.filter((v) => v.toLowerCase().includes(needle)) : options}
                  <div class="filter-dropdown" data-filter-dropdown>
                    <button
                      type="button"
                      class="dropdown-trigger"
                      aria-haspopup="listbox"
                      aria-expanded={openDropdown === key}
                      aria-label={`Values for ${title(f)}`}
                      onclick={() => {
                        openDropdown = openDropdown === key ? null : key
                        loadDistinct(s.id, f)
                      }}
                    >
                      <span class="dropdown-value" class:is-all={draft.values.length === 0}>
                        {draft.values.length === 0 ? 'All' : dropdownSummary(draft.values)}
                      </span>
                      <svg class="dropdown-chevron" class:open={openDropdown === key} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                    {#if openDropdown === key}
                      <div class="dropdown-popover" role="listbox" aria-multiselectable="true" aria-label={`Values for ${title(f)}`}>
                        {#if loaded === 'loading'}
                          <span class="dropdown-empty">Loading values…</span>
                        {:else if options.length > 0}
                          <label class="dropdown-search">
                            <Icon name="search" size={13} />
                            <input
                              type="search"
                              placeholder="Search"
                              aria-label={`Search values for ${title(f)}`}
                              value={valueSearch[key] ?? ''}
                              oninput={(e) => (valueSearch = { ...valueSearch, [key]: (e.target as HTMLInputElement).value })}
                            />
                          </label>
                          <div class="dropdown-list">
                            {#each listed.slice(0, 200) as value (value)}
                              {@const checked = draft.values.includes(value)}
                              <label class="dropdown-item" class:checked>
                                <input
                                  type="checkbox"
                                  {checked}
                                  onchange={(e) =>
                                    patchDraft(s.id, f, {
                                      values: toggleValue(draft.values, value, (e.target as HTMLInputElement).checked),
                                    })}
                                />
                                <span class="dropdown-checkbox" aria-hidden="true">{checked ? '✓' : ''}</span>
                                <span class="dropdown-item-label" title={value}>{value}</span>
                              </label>
                            {:else}
                              <span class="dropdown-empty">No matching values.</span>
                            {/each}
                            {#if listed.length > 200}<span class="dropdown-empty">Showing 200 of {listed.length}; search to narrow.</span>{/if}
                          </div>
                          <div class="dropdown-footer">
                            <button type="button" class="dropdown-link" onclick={() => patchDraft(s.id, f, { values: [...new Set([...draft.values, ...listed])] })}>Select all</button>
                            <button type="button" class="dropdown-link" disabled={draft.values.length === 0} onclick={() => patchDraft(s.id, f, { values: [] })}>Clear</button>
                            <span>{draft.values.length} selected</span>
                          </div>
                        {:else}
                          <label class="field">
                            <span>Values (comma separated, empty = All)</span>
                            <input
                              type="text"
                              class="text-input"
                              value={draft.values.join(', ')}
                              placeholder="All"
                              aria-label={`Values for ${title(f)}`}
                              onchange={(e) =>
                                patchDraft(s.id, f, { values: parseFilterCardInput((e.target as HTMLInputElement).value) })}
                            />
                          </label>
                          <span class="dropdown-empty">Distinct values are not available for this field.</span>
                        {/if}
                      </div>
                    {/if}
                  </div>
                  {#if loaded && loaded !== 'loading' && loaded !== 'unavailable' && loaded.truncated}
                    <p class="editor-note">More distinct values exist than listed; search covers the loaded list only.</p>
                  {/if}
                  <label class="check">
                    <input
                      type="checkbox"
                      checked={draft.inverted}
                      onchange={(e) => patchDraft(s.id, f, { inverted: (e.target as HTMLInputElement).checked })}
                    />
                    Exclude selected values
                  </label>
                {:else if draft.mode === 'advanced'}
                  {@const operators = advancedOperators(f.editor.dataType)}
                  {#snippet conditionRow(which: 1 | 2)}
                    {@const operator = which === 1 ? draft.operator : draft.operator2}
                    {@const value = which === 1 ? draft.value : draft.value2}
                    {@const needsValue = operators.find((o) => o.value === operator)?.needsValue ?? true}
                    <div class="condition-row">
                      <select
                        class="select"
                        aria-label={`${which === 1 ? 'Operator' : 'Second operator'} for ${title(f)}`}
                        value={operator}
                        onchange={(e) =>
                          patchDraft(s.id, f, which === 1 ? { operator: (e.target as HTMLSelectElement).value } : { operator2: (e.target as HTMLSelectElement).value })}
                      >
                        {#each operators as option (option.value)}
                          <option value={option.value}>{option.label}</option>
                        {/each}
                      </select>
                      {#if needsValue}
                        {#if f.editor.dataType === 'boolean'}
                          <select
                            class="select"
                            aria-label={`Value for ${title(f)}`}
                            value={value || 'true'}
                            onchange={(e) =>
                              patchDraft(s.id, f, which === 1 ? { value: (e.target as HTMLSelectElement).value } : { value2: (e.target as HTMLSelectElement).value })}
                          >
                            <option value="true">true</option>
                            <option value="false">false</option>
                          </select>
                        {:else}
                          <input
                            type={inputType(f)}
                            inputmode={inputMode(f)}
                            class="text-input"
                            {value}
                            placeholder="Value"
                            aria-label={`${which === 1 ? 'Value' : 'Second value'} for ${title(f)}`}
                            oninput={(e) =>
                              patchDraft(s.id, f, which === 1 ? { value: (e.target as HTMLInputElement).value } : { value2: (e.target as HTMLInputElement).value })}
                          />
                        {/if}
                      {/if}
                    </div>
                  {/snippet}
                  {@render conditionRow(1)}
                  {#if draft.useSecond}
                    <div class="logic-row" role="radiogroup" aria-label="Combine conditions">
                      {#each ['and', 'or'] as logic (logic)}
                        <label class="check">
                          <input
                            type="radio"
                            name={`logic-${key}`}
                            checked={draft.logic === logic}
                            onchange={() => patchDraft(s.id, f, { logic: logic as 'and' | 'or' })}
                          />
                          {logic === 'and' ? 'And' : 'Or'}
                        </label>
                      {/each}
                      <button type="button" class="dropdown-link" onclick={() => patchDraft(s.id, f, { useSecond: false })}>Remove second condition</button>
                    </div>
                    {@render conditionRow(2)}
                  {:else}
                    <button type="button" class="dropdown-link add-condition" onclick={() => patchDraft(s.id, f, { useSecond: true })}>Add condition</button>
                  {/if}
                {:else if draft.mode === 'between'}
                  <div class="between-row">
                    <label class="field">
                      <span>From</span>
                      <input
                        type={inputType(f)}
                        inputmode={inputMode(f)}
                        class="text-input"
                        value={draft.lower}
                        placeholder="From"
                        aria-label={`Lower bound for ${title(f)}`}
                        oninput={(e) => patchDraft(s.id, f, { lower: (e.target as HTMLInputElement).value })}
                      />
                    </label>
                    <label class="field">
                      <span>To</span>
                      <input
                        type={inputType(f)}
                        inputmode={inputMode(f)}
                        class="text-input"
                        value={draft.upper}
                        placeholder="To"
                        aria-label={`Upper bound for ${title(f)}`}
                        oninput={(e) => patchDraft(s.id, f, { upper: (e.target as HTMLInputElement).value })}
                      />
                    </label>
                  </div>
                  <p class="editor-note">Both bounds are included.</p>
                {:else if draft.mode === 'relative'}
                  <div class="relative-row" class:this-anchor={draft.anchor === 'this'}>
                    <select
                      class="select"
                      aria-label={`Relative anchor for ${title(f)}`}
                      value={draft.anchor}
                      onchange={(e) => patchDraft(s.id, f, { anchor: (e.target as HTMLSelectElement).value as FilterDraft['anchor'] })}
                    >
                      <option value="last">is in the last</option>
                      <option value="next">is in the next</option>
                      <option value="this">is in this</option>
                    </select>
                    {#if draft.anchor !== 'this'}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        class="text-input duration"
                        value={Number.isNaN(draft.duration) ? '' : draft.duration}
                        aria-label={`Relative duration for ${title(f)}`}
                        oninput={(e) => { const raw = (e.target as HTMLInputElement).value; patchDraft(s.id, f, { duration: raw === '' ? Number.NaN : Number(raw) }) }}
                      />
                    {/if}
                    <select
                      class="select"
                      aria-label={`Relative period for ${title(f)}`}
                      value={draft.period}
                      onchange={(e) => patchDraft(s.id, f, { period: (e.target as HTMLSelectElement).value })}
                    >
                      {#each RELATIVE_PERIODS as period (period.value)}
                        <option value={period.value}>{relativePeriodLabel(period.value, draft.duration, draft.anchor)}</option>
                      {/each}
                    </select>
                  </div>
                  {#if draft.anchor !== 'this' && !draft.period.startsWith('calendar') && draft.period !== 'minutes' && draft.period !== 'hours'}
                    <label class="check">
                      <input
                        type="checkbox"
                        checked={draft.includeToday}
                        onchange={(e) => patchDraft(s.id, f, { includeToday: (e.target as HTMLInputElement).checked })}
                      />
                      Include today
                    </label>
                  {/if}
                {/if}

                {#if error}<p class="editor-error" role="alert">{error}</p>{/if}
                <div class="editor-actions">
                  <button type="button" disabled={error != null || unchanged} title={unchanged ? 'No change to apply' : undefined} onclick={() => apply(s.id, f)}>Apply filter</button>
                  <button
                    type="button"
                    class="ghost"
                    disabled={unchanged && draft.mode === 'categorical' && draft.values.length === 0 && !draft.inverted}
                    onclick={() => {
                      openDropdown = null
                      onsetfilter?.(s.id, f, { mode: 'categorical', values: [], inverted: false })
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            {:else}
              <dl class="details">
                <dt>Filter type</dt>
                <dd>{f.filterType}</dd>
                {#if f.field}<dt>Field</dt><dd class="mono">{f.field}</dd>{/if}
                <dt>Condition</dt>
                <dd class="mono">{f.summary || '—'}</dd>
              </dl>
              {#if f.editor.mode === 'other'}
                <p class="none editor-note">{f.filterType} filter: change it in its own editor, or clear the card.</p>
              {:else if f.locked && !canEdit}
                <p class="none editor-note">Locked: report readers cannot change this filter.</p>
              {/if}
            {/if}
          {/if}
        </div>
      {:else}
        {#if q && s.filters.length > 0 && !(s.id === 'page' && shownSelections.length > 0)}<p class="none">No matching filters.</p>{/if}
      {/each}
      {#if canEdit}
        <button type="button" class="drop" disabled={!selectedField}
          title={!selectedField ? 'Select a column or measure in the Data pane first' : `Add ${selectedField.label} filter`}
          onclick={() => onaddfilter?.(s.id)}>
          {selectedField ? `+ Add ${selectedField.label}` : 'Add data fields here'}
        </button>
      {/if}
    </section>
  {/each}

  {#if canEdit && hiddenCount > 0}
    <label class="hidden-note" title="Filter cards hidden in reading view (isHiddenInViewMode) still apply">
      <input type="checkbox" bind:checked={showHidden} />
      Show {hiddenCount} hidden filter card{hiddenCount === 1 ? '' : 's'}
    </label>
  {/if}
</div>

<style>
  .filters-pane {
    min-width: 0;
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
    min-width: 0;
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

  .none {
    margin: 0 0 6px;
    color: var(--color-text-subtle);
    font-size: 12px;
  }

  /* Card editor (Basic/Advanced/Between/Relative). */
  .editor {
    display: flex;
    flex-direction: column;
    min-width: 0;
    gap: 8px;
    padding: 8px 10px 10px;
    border-top: 1px solid var(--color-border);
    font-size: 12px;
  }
  .editor .field { display: flex; flex-direction: column; gap: 4px; color: var(--color-text-muted); min-width: 0; }
  .select, .text-input {
    box-sizing: border-box;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    background: #fff;
    color: var(--color-text);
    font-size: 12.5px;
    box-shadow: 0 1px 2px rgba(0,0,0,.05);
  }
  .select:focus-visible, .text-input:focus-visible { outline: 2px solid var(--color-brand); outline-offset: 1px; }
  .check { display: flex; align-items: center; gap: 6px; color: var(--color-text); cursor: pointer; }
  /* Stacked rows: side-by-side halves clipped the operator label
     ("is less than or equal to"), the date inputs and the period
     ("Months (Calendar)") at pane width. */
  .condition-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .between-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; align-items: end; }
  .relative-row { display: grid; grid-template-columns: minmax(0, 1fr) 56px; gap: 6px; }
  .relative-row .select:last-child { grid-column: 1 / -1; }
  .relative-row.this-anchor .select:first-child { grid-column: 1 / -1; }
  .editor input[type='date'] { padding: 0 4px; font-size: 11.5px; }
  .logic-row { display: flex; align-items: center; gap: 12px; }
  .add-condition { align-self: flex-start; }
  .editor-note { margin: 0; color: var(--color-text-muted); }
  .editor-error { margin: 0; color: var(--color-danger); }
  .editor-actions { display: flex; gap: 6px; }
  .editor-actions button {
    height: 28px;
    padding: 0 12px;
    border: 1px solid var(--color-brand);
    border-radius: 6px;
    background: var(--color-brand);
    color: #fff;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .editor-actions button:disabled { opacity: .55; cursor: default; }
  .editor-actions button.ghost { background: transparent; color: var(--color-text); border-color: var(--color-border-strong); }

  /* Basic filtering dropdown (shadcn pattern, same as the slicer
     dropdown): trigger + chevron, popover, search, checkbox rows. */
  .filter-dropdown { position: relative; min-width: 0; }
  .dropdown-trigger {
    box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    width: 100%; height: 32px; padding: 0 10px;
    border: 1px solid var(--color-border-strong); border-radius: 6px;
    background: #fff; color: var(--color-text);
    font-size: 12.5px; font-weight: 500; cursor: pointer; text-align: left;
    box-shadow: 0 1px 2px rgba(0,0,0,.05);
  }
  .dropdown-trigger:hover { background: var(--color-hover); }
  .dropdown-trigger:focus-visible { outline: 2px solid var(--color-brand); outline-offset: 1px; }
  .dropdown-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dropdown-value.is-all { color: var(--color-text-muted); }
  .dropdown-chevron { flex: none; opacity: .55; transition: transform .15s; }
  .dropdown-chevron.open { transform: rotate(180deg); }
  .dropdown-popover {
    /* In flow, not absolute: an absolute popover inside the pane's
       scroll container is clipped at the scrollport's bottom/right
       edge, hiding its lower rows and footer. In flow the card
       grows and the pane scrolls to the whole list. */
    margin-top: 4px;
    margin-inline: 1px;
    margin-bottom: 2px;
    padding: 4px; border: 1px solid var(--color-border); border-radius: 8px;
    background: #fff; color: var(--color-text);
    box-shadow: 0 10px 15px -3px rgba(0,0,0,.12), 0 4px 6px -4px rgba(0,0,0,.12);
  }
  .dropdown-search {
    display: flex; align-items: center; gap: 6px; height: 30px; margin-bottom: 4px;
    padding: 0 8px; border-bottom: 1px solid var(--color-border); color: var(--color-text-muted);
  }
  .dropdown-search input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 12.5px; }
  .dropdown-list { max-height: 220px; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; }
  .dropdown-item {
    position: relative; display: flex; align-items: center; gap: 8px;
    padding: 6px 8px; border-radius: 6px; font-size: 12.5px; font-weight: 500; cursor: pointer;
  }
  .dropdown-item:hover { background: var(--color-hover); }
  .dropdown-item input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .dropdown-item:has(input:focus-visible) { outline: 2px solid var(--color-brand); outline-offset: -2px; }
  .dropdown-checkbox {
    box-sizing: border-box; flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 15px; height: 15px; border: 1px solid var(--color-brand); border-radius: 4px;
    background: #fff; color: #fff; font-size: 11px; line-height: 1;
  }
  .dropdown-item.checked .dropdown-checkbox { background: var(--color-brand); }
  .dropdown-item-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dropdown-empty { display: block; padding: 6px 8px; color: var(--color-text-muted); }
  .dropdown-footer {
    display: flex; align-items: center; gap: 12px; margin-top: 4px;
    padding: 6px 8px 2px; border-top: 1px solid var(--color-border);
    font-size: 11.5px; color: var(--color-text-muted);
  }
  .dropdown-footer span { margin-left: auto; }
  .dropdown-link { border: 0; background: none; padding: 0; font-size: 11.5px; font-weight: 600; color: var(--color-text); cursor: pointer; }
  .dropdown-link:disabled { opacity: .45; cursor: default; }
</style>
