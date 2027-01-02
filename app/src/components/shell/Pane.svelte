<script lang="ts">
  import type { Snippet } from 'svelte'
  import { untrack } from 'svelte'
  import Icon, { type IconName } from '../Icon.svelte'
  import { resetPaneScroll } from '../../lib/shell'

  // A Desktop right-side pane: title + collapse chevron (»), or collapsed to a narrow strip
  // with « and the vertical title. Panes that can be hidden (Selection) also get ✕.
  let {
    title,
    icon,
    collapsed,
    ontogglecollapse,
    onclose,
    width = 252,
    resetKey = null,
    header,
    children,
  }: {
    title: string
    icon?: IconName
    collapsed: boolean
    ontogglecollapse: () => void
    onclose?: () => void
    width?: number
    /** Identity of what the pane lists (document, report or page —
     * see paneResetKey): when it changes, the pane scrolls back to
     * the top instead of keeping the previous list's position. */
    resetKey?: string | null
    /** Extra controls under the title (tabs, search). */
    header?: Snippet
    children: Snippet
  } = $props()

  let contentEl = $state<HTMLDivElement | null>(null)
  let lastResetKey: string | null | undefined = undefined
  // A reset owed while collapsed: the pane is display:none then, and
  // writing scrollTop on a non-rendered box is dropped, so the old
  // position came back on expand (page switch while Filters was
  // collapsed, then expand on the new page mid-list).
  let resetOwed = false
  $effect(() => {
    const key = resetKey
    const isCollapsed = collapsed
    untrack(() => {
      if (lastResetKey !== undefined && lastResetKey !== key) resetOwed = true
      lastResetKey = key
      if (resetOwed && !isCollapsed) {
        resetPaneScroll(contentEl)
        resetOwed = false
      }
    })
  })
</script>

{#if collapsed}
  <section class="strip" aria-label={`${title} (collapsed)`}>
    <button class="expand" onclick={ontogglecollapse} title={`Expand the ${title} pane`} aria-label={`Expand the ${title} pane`}>
      <Icon name="chevronDoubleLeft" size={16} />
    </button>
    <button class="vertical" onclick={ontogglecollapse} title={`Expand the ${title} pane`}>
      {#if icon}<span class="strip-icon"><Icon name={icon} size={16} /></span>{/if}
      <span class="vertical-text">{title}</span>
    </button>
  </section>
{/if}
  <section class="pane" class:pane-hidden={collapsed} style:width={`${width}px`} aria-label={title} aria-hidden={collapsed}>
    <header>
      <h2>{title}</h2>
      <span class="actions">
        {#if onclose}
          <button onclick={onclose} title={`Close the ${title} pane`} aria-label={`Close the ${title} pane`}><Icon name="close" size={14} /></button>
        {/if}
        <button onclick={ontogglecollapse} title={`Collapse the ${title} pane`} aria-label={`Collapse the ${title} pane`}>
          <Icon name="chevronDoubleRight" size={16} />
        </button>
      </span>
    </header>
    {#if header}<div class="sub">{@render header()}</div>{/if}
    <div class="content" bind:this={contentEl}>{@render children()}</div>
  </section>

<style>
  .pane-hidden {
    display: none !important;
  }

  .pane {
    display: flex;
    /* Panes give up width (down to a usable floor) instead of pushing the
       last pane off-screen: at 800px the Data pane was clipped by 112px,
       and at 1600px opening Properties+Bookmarks+Selection pushed Data
       entirely off the right edge. Shrinking only kicks in on overflow,
       so normal widths keep each pane's declared width. */
    flex: 0 1 auto;
    flex-direction: column;
    min-width: 120px;
    min-height: 0;
    /* The pane box is the workspace height, never its content's:
       without a cap a tall pane stretched the row and its scroll
       region ended below the status bar, last items unreachable. */
    max-height: 100%;
    overflow: hidden;
    border-left: 1px solid var(--color-border);
    background: var(--color-pane);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 8px 6px 4px 12px;
  }

  /* A shrunk pane (120px floor) ellipsises its title instead of
     pushing the close/collapse actions off the right edge. */
  h2 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: 16px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    flex: none;
    gap: 2px;
  }

  .actions button,
  .expand {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .actions button:hover,
  .expand:hover,
  .vertical:hover {
    background: var(--color-hover);
    color: var(--color-text);
  }

  .sub {
    flex: none;
    padding: 0 12px 6px;
  }

  .content {
    flex: 1;
    min-height: 0;
    min-width: 0;
    /* Vertical only: a wide row (long field name, editor control)
       used to widen the scroll area, clipping the pane's right
       edge until a horizontal scroll; rows ellipsise instead.
       Contained overscroll keeps the wheel in this pane. */
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-gutter: stable;
    scroll-padding-bottom: 16px;
  }

  .strip {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: var(--pane-strip-width);
    min-height: 0;
    padding-top: 8px;
    overflow: hidden;
    border-left: 1px solid var(--color-border);
    background: var(--color-pane-strip);
  }

  .vertical {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    min-height: 0;
    padding: 6px 0;
    overflow: hidden;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
  }

  .strip-icon {
    display: inline-flex;
    transform: rotate(90deg);
  }

  .vertical-text {
    max-height: 100%;
    overflow: hidden;
    font-size: 15px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
    writing-mode: vertical-rl;
  }
</style>
