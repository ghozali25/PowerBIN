/* PowerBIN landing: motion + live dashboards + publish form.
   Adapted from the Lumen template (MIT, see ../LICENSE-lumen). */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const GL = () => window.LUMEN && window.LUMEN.S;
  const setS = (k, v) => { const S = GL(); if (S) S[k] = v; };
  const hasGsap = typeof gsap !== 'undefined';
  const swalBase = { confirmButtonColor: '#f97316', cancelButtonColor: '#64748b', background: '#16213a', color: '#f4f7fc' };
  const toast = (icon, title) => window.Swal && Swal.fire({ ...swalBase, toast: true, position: 'bottom-end', icon, title, showConfirmButton: false, timer: 3000, timerProgressBar: true });
  const hasST = typeof ScrollTrigger !== 'undefined';
  const hasSplit = typeof SplitText !== 'undefined';
  if (hasGsap && hasST) gsap.registerPlugin(ScrollTrigger);
  if (hasGsap && hasSplit) gsap.registerPlugin(SplitText);

  /* ---------- Dashboard management table (live from this server) ---------- */
  const rowsEl = $('#dashRows'), countEl = $('#dashCount'), searchEl = $('#dashSearch'), pagerEl = $('#dashPager');
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let dashboards = [], dashPage = 1, dashSort = null, dashLoadSeq = 0;
  const PAGE_SIZE = 5;
  const renderDashboards = () => {
    const q = (searchEl.value || '').trim().toLowerCase();
    // Every word must match somewhere: "sales 2026" finds
    // "2026 Sales overview" (exact-phrase matching found nothing).
    const words = q.split(/\s+/).filter(Boolean);
    const list = dashboards.filter((d) => {
      const hay = `${d.title || ''} ${d.slug || ''} ${d.source || ''} /d/${d.slug || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (dashSort) {
      const { key, dir } = dashSort;
      list.sort((a, b) => dir * String(a[key] || '').localeCompare(String(b[key] || ''), undefined, { sensitivity: 'base' }));
    }
    countEl.textContent = q
      ? `${list.length} of ${dashboards.length} dashboard${dashboards.length === 1 ? '' : 's'}`
      : `${dashboards.length} dashboard${dashboards.length === 1 ? '' : 's'}`;
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    dashPage = Math.max(1, Math.min(dashPage, pages));
    const page = list.slice((dashPage - 1) * PAGE_SIZE, dashPage * PAGE_SIZE);
    rowsEl.innerHTML = page.length ? page.map((d) => {
      const url = `${location.origin}/d/${d.slug}`;
      const sample = d.slug === 'acme-outfitters';
      return `<tr>
        <td><a href="/d/${esc(d.slug)}"><strong>${esc(d.title)}</strong></a></td>
        <td>${esc(d.source || '—')}</td>
        <td class="dash-url-cell"><a class="dash-url" href="/d/${esc(d.slug)}">${esc(url)}</a> <button type="button" class="dash-act dash-ghost" data-copy="${esc(url)}" title="Copy URL" aria-label="Copy URL for ${esc(d.title)}">Copy</button> <span class="copy-status" role="status" aria-live="polite"></span></td>
        <td>${esc((d.updated || '').slice(0, 10) || '—')}</td>
        <td class="dash-actions">
          <a class="dash-act dash-ghost" href="/d/${esc(d.slug)}">Open view</a>
          <span class="dash-menu-wrap">
            <button type="button" class="dash-act dash-ghost dash-icon" data-menu aria-haspopup="menu" aria-expanded="false" aria-label="More actions for ${esc(d.title)}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></svg></button>
            <span class="dash-menu" role="menu" hidden>
              <button type="button" role="menuitem" data-copy="${esc(url)}">Copy URL</button>
              ${sample
                ? `<button type="button" role="menuitem" disabled title="The bundled sample cannot be renamed">Rename</button>
              <a role="menuitem" href="/d/${esc(d.slug)}?edit=1">Edit</a>
              <button type="button" role="menuitem" disabled title="The bundled sample cannot be deleted">Delete</button>`
                : `<button type="button" role="menuitem" data-rename="${esc(d.slug)}" data-title="${esc(d.title)}">Rename</button>
              <a role="menuitem" href="/d/${esc(d.slug)}?edit=1">Edit</a>
              <button type="button" role="menuitem" class="dash-del" data-slug="${esc(d.slug)}">Delete</button>`}
            </span>
          </span>
        </td></tr>`;
    }).join('') : `<tr><td colspan="5">${dashboards.length ? 'No dashboards match the search.<button type="button" class="dash-empty-clear">Clear search</button>' : 'No dashboards yet. Publish one below.'}</td></tr>`;
    rowsEl.querySelector('.dash-empty-clear')?.addEventListener('click', () => {
      searchEl.value = ''; dashPage = 1; renderDashboards(); searchEl.focus();
    });
    // Numbered pager: prev/next plus page numbers, windowed with
    // ellipses when there are many pages (first, last, current ±1).
    const pageNums = [];
    for (let n = 1; n <= pages; n++) {
      if (n === 1 || n === pages || Math.abs(n - dashPage) <= 1) pageNums.push(n);
      else if (pageNums[pageNums.length - 1] !== null) pageNums.push(null);
    }
    const chevL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>', chevR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
    const ellipsis = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></svg>';
    pagerEl.innerHTML = pages > 1
      ? '<ul class="dash-pager-list">'
        + `<li><button type="button" class="dash-act dash-ghost dash-pager-step" data-page="prev" aria-label="Previous page" ${dashPage === 1 ? 'disabled' : ''}>${chevL}<span>Previous</span></button></li>`
        + pageNums.map((n) => n === null
          ? `<li><span class="dash-pager-gap" aria-hidden="true">${ellipsis}</span></li>`
          : `<li><button type="button" class="dash-act dash-pager-num ${n === dashPage ? 'dash-outline' : 'dash-ghost'}" data-page="${n}" aria-label="Page ${n}"${n === dashPage ? ' aria-current="page"' : ''}>${n}</button></li>`).join('')
        + `<li><button type="button" class="dash-act dash-ghost dash-pager-step" data-page="next" aria-label="Next page" ${dashPage === pages ? 'disabled' : ''}><span>Next</span>${chevR}</button></li>`
        + '</ul>'
      : '';
    pagerEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => {
      dashPage = b.dataset.page === 'next' ? dashPage + 1
        : b.dataset.page === 'prev' ? dashPage - 1
        : Number(b.dataset.page);
      renderDashboards();
      // The pager re-renders: keep keyboard focus on the page control
      // instead of dropping it on <body>.
      pagerEl.querySelector(`[data-page="${dashPage}"]`)?.focus();
    }));
    rowsEl.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => {
      const menu = b.nextElementSibling, open = menu.hidden;
      rowsEl.querySelectorAll('.dash-menu').forEach((m) => { m.hidden = true; });
      rowsEl.querySelectorAll('[data-menu]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
      menu.hidden = !open;
      if (open) {
        const r = b.getBoundingClientRect();
        // Flip above the button near the viewport bottom instead of
        // clipping Rename/Edit/Delete off-screen (shadcn dropdown).
        const below = r.bottom + 6;
        menu.style.top = `${below + menu.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - menu.offsetHeight - 6) : below}px`;
        menu.style.left = `${Math.max(8, Math.min(r.right - 160, innerWidth - 168))}px`;
      }
      b.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('button:not(:disabled), a')?.focus();
    }));
    rowsEl.querySelectorAll('.dash-menu').forEach((menu) => menu.addEventListener('keydown', (e) => {
      const items = [...menu.querySelectorAll('button:not(:disabled), a')];
      const i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
      else if (e.key === 'End') { e.preventDefault(); items.at(-1)?.focus(); }
      else if (e.key === 'Tab') closeDashMenus();
    }));
    rowsEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      closeDashMenus();
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        if (b.closest('.dash-menu')) { toast('success', 'URL copied'); return; }
        b.textContent = 'Copied';
        const note = b.parentElement.querySelector('.copy-status');
        if (note) note.textContent = 'URL copied to clipboard';
        setTimeout(() => { b.textContent = 'Copy'; if (note) note.textContent = ''; }, 2000);
      }
      catch { Swal.fire({ ...swalBase, title: 'Copy this URL', input: 'text', inputValue: b.dataset.copy }); }
    }));
    rowsEl.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', async () => {
      closeDashMenus();
      const r0 = await Swal.fire({ ...swalBase, title: 'Rename dashboard', input: 'text', inputLabel: 'Dashboard title', inputValue: b.dataset.title, showCancelButton: true, inputValidator: (v) => !v.trim() ? 'Title is required' : [...v.trim()].length > 120 ? 'Use at most 120 characters' : null });
      const title = r0.isConfirmed ? String(r0.value).trim() : null;
      if (!title || title === b.dataset.title) return;
      let body = null, statusCode = 0;
      try {
        const res = await fetch(`/api/dashboards/${encodeURIComponent(b.dataset.rename)}`, {
          method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }),
        });
        statusCode = res.status;
        body = await res.json().catch(() => null);
        if (!body) body = { error: { message: String(statusCode) } };
      } catch (err) { Swal.fire({ ...swalBase, icon: 'error', title: 'Rename failed', text: err.message }); return; }
      if (body && body.status === 'ok') { loadDashboards(); toast('success', 'Dashboard renamed'); }
      else Swal.fire({ ...swalBase, icon: 'error', title: 'Rename failed', text: (body.error && body.error.message) || String(statusCode) });
    }));
    rowsEl.querySelectorAll('.dash-del').forEach((btn) => btn.addEventListener('click', async () => {
      closeDashMenus();
      const conf = await Swal.fire({ ...swalBase, title: 'Delete dashboard?', text: `/d/${btn.dataset.slug} will be deleted. This cannot be undone.`, icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#dc2626' });
      if (!conf.isConfirmed) return;
      btn.disabled = true;
      try {
        const res = await fetch(`/api/dashboards/${encodeURIComponent(btn.dataset.slug)}`, { method: 'DELETE' });
        const body = await res.json();
        if (body && body.status === 'ok') {
          if (status.innerHTML.includes(`/d/${btn.dataset.slug}`)) status.textContent = 'That dashboard was deleted.';
          loadDashboards(); toast('success', 'Dashboard deleted');
        }
        else { Swal.fire({ ...swalBase, icon: 'error', title: 'Delete failed', text: (body.error && body.error.message) || String(res.status) }); btn.disabled = false; }
      } catch (err) { Swal.fire({ ...swalBase, icon: 'error', title: 'Delete failed', text: err.message }); btn.disabled = false; }
    }));
  };
  const loadDashboards = () => {
    const seq = ++dashLoadSeq;
    const refreshBtn = $('#dashRefresh');
    if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.setAttribute('aria-busy', 'true'); }
    const done = () => { if (refreshBtn && seq === dashLoadSeq) { refreshBtn.disabled = false; refreshBtn.removeAttribute('aria-busy'); } };
    return fetch('/api/dashboards')
      .then((r) => r.json())
      .then((body) => {
        done();
        if (seq !== dashLoadSeq) return; // a slower earlier load must not overwrite a newer one
        dashboards = (body && body.data) || [];
        renderDashboards();
      })
      .catch(() => {
        done();
        if (seq !== dashLoadSeq) return;
        dashboards = []; countEl.textContent = '';
        pagerEl.innerHTML = '';
        rowsEl.innerHTML = '<tr><td colspan="5">Could not load the dashboard list.<button type="button" class="dash-empty-clear" id="dashRetry">Retry</button></td></tr>';
        rowsEl.querySelector('#dashRetry')?.addEventListener('click', loadDashboards);
      });
  };
  $$('.dash-sort').forEach((b) => b.addEventListener('click', () => {
    const key = b.dataset.sort;
    dashSort = dashSort && dashSort.key === key ? { key, dir: -dashSort.dir } : { key, dir: 1 };
    $$('.dash-sort').forEach((x) => {
      const th = x.closest('th');
      if (th) th.setAttribute('aria-sort', x === b ? (dashSort.dir === 1 ? 'ascending' : 'descending') : 'none');
      x.textContent = x.textContent.replace(/ [▲▼]$/, '') + (x === b ? (dashSort.dir === 1 ? ' ▲' : ' ▼') : '');
    });
    dashPage = 1;
    renderDashboards();
  }));
  searchEl.addEventListener('input', () => { dashPage = 1; renderDashboards(); });
  $('#dashRefresh').addEventListener('click', loadDashboards);
  loadDashboards();
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.dash-menu-wrap')) {
      rowsEl.querySelectorAll('.dash-menu').forEach((m) => { m.hidden = true; });
      rowsEl.querySelectorAll('[data-menu]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
    }
  });
  const closeDashMenus = () => {
    rowsEl.querySelectorAll('.dash-menu').forEach((m) => { m.hidden = true; });
    rowsEl.querySelectorAll('[data-menu]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const openBtn = rowsEl.querySelector('[data-menu][aria-expanded="true"]');
    closeDashMenus();
    if (openBtn && rowsEl.contains(document.activeElement)) openBtn.focus();
  });
  // The menu is positioned once on open; scrolling or resizing left it
  // floating away from its button.
  addEventListener('scroll', closeDashMenus, { passive: true });
  addEventListener('resize', closeDashMenus);

  /* ---------- Footer server status ---------- */
  fetch('/api/version')
    .then((r) => r.json())
    .then((v) => { $('#footStatus').textContent = `${v.name} ${v.version} online`; })
    .catch(() => { $('#footStatus').textContent = 'Server status unknown'; });

  /* ---------- Publish form ---------- */
  const form = $('#pubForm'), status = $('#pubStatus');
  const slugify = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'dashboard';
  const titleEl = form.elements.title, slugEl = form.elements.slug, slugError = $('#slugError');
  const checkSlug = () => {
    const v = slugEl.value.trim();
    const bad = v !== '' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
    slugEl.setCustomValidity(bad ? 'Use lowercase letters, numbers and single hyphens.' : '');
    if (slugError) slugError.textContent = bad ? 'Use lowercase letters, numbers and single hyphens. No spaces or slashes.' : '';
    return !bad;
  };
  titleEl.addEventListener('input', () => {
    slugEl.placeholder = titleEl.value.trim() ? `auto: ${slugify(titleEl.value.trim())}` : 'auto: sales-overview';
  });
  slugEl.addEventListener('input', () => { slugEl.value = slugEl.value.toLowerCase(); checkSlug(); });
  const dropZone = $('#dropZone'), dropLabel = $('#dropLabel'), fileEl = form.elements.file;
  const showFile = () => { if (dropLabel) dropLabel.textContent = fileEl.files[0] ? fileEl.files[0].name : 'Drop the file here, or choose a file.'; };
  fileEl.addEventListener('change', showFile);
  if (dropZone) {
    ['dragenter', 'dragover'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add('dragging'); }));
    ['dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove('dragging'); }));
    dropZone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files[0];
      if (!file) return;
      if (!/\.(pbix|pbit)$/i.test(file.name)) { status.textContent = 'Choose a .pbix or .pbit file.'; return; }
      const dt = new DataTransfer(); dt.items.add(file); fileEl.files = dt.files; showFile();
    });
  }
  form.addEventListener('submit', async (e) => {
    if (!checkSlug()) { e.preventDefault(); slugEl.reportValidity(); slugEl.focus(); return; }
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    status.textContent = 'Publishing…';
    try {
      const title = form.elements.title.value.trim();
      let slug = form.elements.slug.value.trim() || slugify(title);
      let body = null;
      for (let attempt = 0; attempt < 20; attempt++) {
        const data = new FormData(form);
        const suffix = attempt === 0 ? '' : `-${attempt + 1}`;
        data.set('slug', slug.slice(0, 64 - suffix.length).replace(/-+$/, '') + suffix);
        const res = await fetch('/api/dashboards', { method: 'POST', body: data });
        body = await res.json();
        if (body && body.status === 'ok') break;
        const msg = (body && body.error && body.error.message) || '';
        if (!/exist|overwrite|already/i.test(msg)) break;
        status.textContent = `Slug "${data.get('slug')}" is taken, trying a new one…`;
      }
      if (body && body.status === 'ok' && body.data && body.data.slug) {
        status.innerHTML = `Published: <a href="/d/${esc(body.data.slug)}">Open view</a> · <a href="/d/${esc(body.data.slug)}?edit=1">Edit</a> (/d/${esc(body.data.slug)}). It is in the list above.`;
        form.reset();
        slugEl.placeholder = 'auto: sales-overview';
        showFile();
        loadDashboards();
        toast('success', `Published /d/${body.data.slug}`);
      } else {
        status.textContent = 'Publish failed: ' + ((body && body.error && body.error.message) || 'unknown error');
        Swal.fire({ ...swalBase, icon: 'error', title: 'Publish failed', text: (body && body.error && body.error.message) || 'unknown error' });
      }
    } catch (err) {
      status.textContent = 'Publish failed: ' + err.message;
    } finally {
      btn.disabled = false;
    }
  });

  if (!hasGsap || !hasST) {
    // No animation library: never leave hero copy or morph tags hidden.
    document.documentElement.classList.add('no-motion');
    $$('[data-hero-fade]').forEach((e) => { e.style.opacity = 1; });
    return;
  }

  /* ---------- Smooth scroll ---------- */
  let lenis = null;
  if (!reduce && typeof Lenis !== 'undefined') {
    lenis = new Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.95 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const el = $(id); if (!el) return;
    e.preventDefault();
    lenis ? lenis.scrollTo(el, { offset: id === '#top' ? 0 : -20, duration: 1.6 }) : el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }));

  /* ---------- Nav ---------- */
  const nav = $('#nav');
  let lastY = 0;
  const onScroll = () => {
    const y = scrollY;
    nav.classList.toggle('scrolled', y > 40);
    nav.classList.toggle('hide', y > 600 && y > lastY + 4);
    if (y < lastY - 4) nav.classList.remove('hide');
    lastY = y;
  };
  addEventListener('scroll', onScroll, { passive: true });

  /* ---------- WebGL visibility governor ---------- */
  const glSections = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => en.isIntersecting ? glSections.add(en.target) : glSections.delete(en.target));
    window.LUMEN && window.LUMEN.setActive(glSections.size > 0);
  }, { rootMargin: '10% 0px' });
  $$('[data-gl]').forEach((s) => io.observe(s));

  /* ---------- FAQ ---------- */
  $$('.qa button').forEach((b) => b.addEventListener('click', () => {
    const qa = b.parentElement, open = !qa.classList.contains('open');
    $$('.qa').forEach((q) => { q.classList.remove('open'); $('button', q).setAttribute('aria-expanded', 'false'); });
    if (open) { qa.classList.add('open'); b.setAttribute('aria-expanded', 'true'); }
    setTimeout(() => ScrollTrigger.refresh(), 600);
  }));

  /* ---------- Spotlight + magnetic ---------- */
  $$('.spot').forEach((c) => c.addEventListener('pointermove', (e) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--x', e.clientX - r.left + 'px'); c.style.setProperty('--y', e.clientY - r.top + 'px');
  }));
  if (fine && !reduce) $$('.magnetic').forEach((el) => {
    el.addEventListener('mousemove', (e) => {
      const r = el.getBoundingClientRect();
      gsap.to(el, { x: (e.clientX - r.left - r.width / 2) * 0.22, y: (e.clientY - r.top - r.height / 2) * 0.3, duration: 0.4, ease: 'power3.out' });
    });
    el.addEventListener('mouseleave', () => gsap.to(el, { x: 0, y: 0, duration: 0.7, ease: 'power3.out' }));
  });

  /* ---------- Morph stages ---------- */
  const stages = $$('.stage'), railBar = $('#railBar');
  let curStage = -1;
  const showStage = (i) => {
    if (i === curStage) return;
    const prev = curStage; curStage = i;
    stages.forEach((s, k) => {
      if (k === i) {
        s.classList.add('on');
        if (!reduce) gsap.fromTo(s.children, { y: 34, opacity: 0, filter: 'blur(8px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.8, ease: 'expo.out', stagger: 0.06, overwrite: true });
      } else if (k === prev && !reduce) {
        gsap.to(s.children, { y: -24, opacity: 0, filter: 'blur(6px)', duration: 0.35, ease: 'power2.in', stagger: 0.02, overwrite: true, onComplete: () => s.classList.remove('on') });
      } else s.classList.remove('on');
    });
  };

  const init = () => {
    if (reduce) {
      $$('[data-hero-fade]').forEach((e) => e.style.opacity = 1);
      showStage(0);
      return;
    }
    // Scroll replay: entrance animations play once per viewport entry.
    // Leaving re-arms the element; staying visible never loops. The
    // first entry plays the (paused) tween, later entries restart it.
    const replayOnEnter = (el, tween, startArmed = true) => {
      if (!el || !tween) return;
      let armed = startArmed;
      new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting && en.intersectionRatio >= 0.15) {
            if (armed) tween.restart();
            armed = false;
          } else if (!en.isIntersecting) armed = true;
        });
      }, { threshold: [0, 0.15] }).observe(el);
    };
    const h1 = $('.hero h1');
    if (hasSplit) SplitText.create(h1, {
      type: 'words,lines', mask: 'lines', autoSplit: true,
      onSplit(self) {
        return gsap.from(self.words, { yPercent: 115, rotate: 4, opacity: 0, duration: 1.25, ease: 'expo.out', stagger: 0.075, delay: 0.25 });
      },
    });
    const heroFade = gsap.fromTo('[data-hero-fade]', { y: 26, opacity: 0, filter: 'blur(6px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.1, ease: 'power3.out', stagger: 0.09, delay: 0.55, clearProps: 'filter' });
    replayOnEnter($('.hero'), heroFade, false);
    gsap.from('.nav', { y: -30, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.2 });
    const startIntro = () => window.LUMEN && window.LUMEN.intro && window.LUMEN.intro();
    window.LUMEN ? startIntro() : addEventListener('lumen:ready', startIntro, { once: true });

    gsap.to('.hero-copy', { yPercent: -18, opacity: 0.0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 15%', scrub: true } });

    ScrollTrigger.create({ trigger: '.hero', start: 'top top', endTrigger: '.morph', end: 'bottom 70%', scrub: true, onUpdate: (s) => setS('hero', s.progress) });
    ScrollTrigger.create({ trigger: '.morph', start: 'top bottom', end: 'top top', onUpdate: (s) => setS('morphIn', s.progress) });
    ScrollTrigger.create({ trigger: '.cta', start: 'top bottom', end: 'top 15%', onUpdate: (s) => setS('cta', s.progress) });

    const map = (p) => {
      if (p < 0.14) return 0;
      if (p < 0.42) return (p - 0.14) / 0.28;
      if (p < 0.58) return 1;
      if (p < 0.86) return 1 + (p - 0.58) / 0.28;
      return 2;
    };
    ScrollTrigger.create({
      trigger: '.morph', start: 'top top', end: () => '+=' + innerHeight * 3.2, pin: true, scrub: true,
      onUpdate: (s) => {
        const m = map(s.progress);
        setS('morph', m);
        railBar.style.transform = `scaleX(${s.progress})`;
        showStage(m < 0.5 ? 0 : m < 1.5 ? 1 : 2);
      },
    });
    showStage(0);


    $$('[data-split]').forEach((el) => SplitText.create(el, {
      type: 'lines', mask: 'lines', autoSplit: true,
      onSplit(self) {
        const tween = gsap.from(self.lines, { yPercent: 105, duration: 1.15, ease: 'expo.out', stagger: 0.1, paused: true });
        replayOnEnter(el, tween);
        return tween;
      },
    }));
    $$('[data-reveal-one]').forEach((el) => replayOnEnter(el,
      gsap.from(el, { y: 24, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.15, paused: true })));
    $$('[data-reveal]').forEach((g) => replayOnEnter(g,
      gsap.fromTo(g.children, { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: 'power3.out', stagger: 0.08, paused: true })));

    gsap.fromTo('.cta h2', { scale: 0.92 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.cta', start: 'top bottom', end: 'top 20%', scrub: true } });

    addEventListener('load', () => ScrollTrigger.refresh());
  };

  document.fonts.ready.then(init);
})();
