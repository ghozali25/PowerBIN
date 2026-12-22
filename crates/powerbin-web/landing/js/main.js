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
  const hasScrollTrigger = hasGsap && typeof ScrollTrigger !== 'undefined';
  const hasSplitText = hasGsap && typeof SplitText !== 'undefined';
  if (!hasGsap || !hasScrollTrigger) document.documentElement.classList.add('no-gsap');
  const swalBase = { confirmButtonColor: '#f97316', cancelButtonColor: '#64748b', background: '#16213a', color: '#f4f7fc' };
  const toast = (icon, title) => window.Swal && Swal.fire({ ...swalBase, toast: true, position: 'bottom-end', icon, title, showConfirmButton: false, timer: 3000, timerProgressBar: true });
  if (hasScrollTrigger) gsap.registerPlugin(ScrollTrigger);
  if (hasSplitText) gsap.registerPlugin(SplitText);

  /* ---------- Dashboard management table (live from this server) ---------- */
  const rowsEl = $('#dashRows'), countEl = $('#dashCount'), searchEl = $('#dashSearch'), pagerEl = $('#dashPager');
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let dashboards = [], dashPage = 1;
  const PAGE_SIZE = 10;
  const renderDashboards = () => {
    const q = (searchEl.value || '').trim().toLowerCase();
    const list = dashboards.filter((d) => !q || `${d.title} ${d.slug} ${d.source || ''} /d/${d.slug}`.toLowerCase().includes(q));
    countEl.textContent = q
      ? `${list.length} of ${dashboards.length} dashboard${dashboards.length === 1 ? '' : 's'}`
      : `${dashboards.length} dashboard${dashboards.length === 1 ? '' : 's'}`;
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    dashPage = Math.min(dashPage, pages);
    const page = list.slice((dashPage - 1) * PAGE_SIZE, dashPage * PAGE_SIZE);
    rowsEl.innerHTML = page.length ? page.map((d) => {
      const url = `${location.origin}/d/${d.slug}`;
      const sample = d.slug === 'acme-outfitters';
      return `<tr>
        <td><a href="/d/${esc(d.slug)}"><strong>${esc(d.title)}</strong></a></td>
        <td>${esc(d.source || '—')}</td>
        <td><a class="dash-url" href="/d/${esc(d.slug)}">${esc(url)}</a> <button type="button" class="dash-act" data-copy="${esc(url)}" title="Copy URL" aria-label="Copy URL for ${esc(d.title)}">Copy</button> <span class="copy-status" role="status" aria-live="polite"></span></td>
        <td>${esc((d.updated || '').slice(0, 10) || '—')}</td>
        <td class="dash-actions">
          <a class="dash-act" href="/d/${esc(d.slug)}" title="Open">↗</a>
          ${sample ? '' : `<button type="button" class="dash-act" data-rename="${esc(d.slug)}" data-title="${esc(d.title)}" title="Rename">T</button>
          <a class="dash-act" href="/d/${esc(d.slug)}" title="Edit">✎</a>
          <button type="button" class="dash-act dash-del" data-slug="${esc(d.slug)}" title="Delete">🗑</button>`}
        </td></tr>`;
    }).join('') : '<tr><td colspan="5">No dashboards match. Publish one below.</td></tr>';
    pagerEl.innerHTML = pages > 1
      ? `<button type="button" class="dash-act" data-page="prev" ${dashPage === 1 ? 'disabled' : ''}>‹</button>
         <span>${dashPage} / ${pages}</span>
         <button type="button" class="dash-act" data-page="next" ${dashPage === pages ? 'disabled' : ''}>›</button>`
      : '';
    pagerEl.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => {
      dashPage += b.dataset.page === 'next' ? 1 : -1; renderDashboards();
    }));
    rowsEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        b.textContent = 'Copied';
        const note = b.parentElement.querySelector('.copy-status');
        if (note) note.textContent = 'Copied';
        setTimeout(() => { b.textContent = 'Copy'; if (note) note.textContent = ''; }, 2000);
      }
      catch { Swal.fire({ ...swalBase, title: 'Copy this URL', input: 'text', inputValue: b.dataset.copy }); }
    }));
    rowsEl.querySelectorAll('[data-rename]').forEach((b) => b.addEventListener('click', async () => {
      const r0 = await Swal.fire({ ...swalBase, title: 'Rename dashboard', input: 'text', inputLabel: 'Dashboard title', inputValue: b.dataset.title, showCancelButton: true, inputValidator: (v) => v.trim() ? null : 'Title is required' });
      const title = r0.isConfirmed ? String(r0.value).trim() : null;
      if (!title || title === b.dataset.title) return;
      const res = await fetch(`/api/dashboards/${encodeURIComponent(b.dataset.rename)}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }),
      });
      const body = await res.json();
      if (body && body.status === 'ok') { loadDashboards(); toast('success', 'Dashboard renamed'); }
      else Swal.fire({ ...swalBase, icon: 'error', title: 'Rename failed', text: (body.error && body.error.message) || String(res.status) });
    }));
    rowsEl.querySelectorAll('.dash-del').forEach((btn) => btn.addEventListener('click', async () => {
      const conf = await Swal.fire({ ...swalBase, title: 'Delete dashboard?', text: `/d/${btn.dataset.slug} — this cannot be undone.`, icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete', confirmButtonColor: '#dc2626' });
      if (!conf.isConfirmed) return;
      btn.disabled = true;
      try {
        const res = await fetch(`/api/dashboards/${encodeURIComponent(btn.dataset.slug)}`, { method: 'DELETE' });
        const body = await res.json();
        if (body && body.status === 'ok') { loadDashboards(); toast('success', 'Dashboard deleted'); }
        else { Swal.fire({ ...swalBase, icon: 'error', title: 'Delete failed', text: (body.error && body.error.message) || String(res.status) }); btn.disabled = false; }
      } catch (err) { Swal.fire({ ...swalBase, icon: 'error', title: 'Delete failed', text: err.message }); btn.disabled = false; }
    }));
  };
  const loadDashboards = () => fetch('/api/dashboards')
    .then((r) => r.json())
    .then((body) => { dashboards = (body && body.data) || []; renderDashboards(); })
    .catch(() => { rowsEl.innerHTML = '<tr><td colspan="5">Could not load the dashboard list.</td></tr>'; });
  searchEl.addEventListener('input', () => { dashPage = 1; renderDashboards(); });
  $('#dashRefresh').addEventListener('click', loadDashboards);
  loadDashboards();

  /* ---------- Footer server status ---------- */
  fetch('/api/version')
    .then((r) => r.json())
    .then((v) => { $('#footStatus').textContent = `${v.name} ${v.version} online`; })
    .catch(() => { $('#footStatus').textContent = 'Server status unknown'; });

  /* ---------- Publish form ---------- */
  const form = $('#pubForm'), status = $('#pubStatus');
  const slugify = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'dashboard';
  const titleEl = form.elements.title, slugEl = form.elements.slug, slugError = $('#slugError');
  const checkSlug = () => {
    const v = slugEl.value.trim();
    const bad = v !== '' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
    slugEl.setCustomValidity(bad ? 'That slug is not valid.' : '');
    if (bad) slugEl.setAttribute('aria-invalid', 'true'); else slugEl.removeAttribute('aria-invalid');
    if (slugError) slugError.textContent = bad ? 'That slug is not valid. Remove spaces, slashes and symbols.' : '';
    return !bad;
  };
  titleEl.addEventListener('input', () => {
    titleEl.removeAttribute('aria-invalid');
    slugEl.placeholder = titleEl.value.trim() ? `auto: ${slugify(titleEl.value.trim())}` : 'auto: sales-overview-2026';
  });
  slugEl.addEventListener('input', checkSlug);
  const dropZone = $('#dropZone'), dropLabel = $('#dropLabel'), fileEl = form.elements.file;
  const showFile = () => { fileEl.removeAttribute('aria-invalid'); if (dropLabel) dropLabel.textContent = fileEl.files[0] ? fileEl.files[0].name : 'Drop the file here, or choose a file.'; };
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
    e.preventDefault();
    if (!titleEl.value.trim()) { titleEl.setAttribute('aria-invalid', 'true'); status.textContent = 'Add a dashboard title.'; titleEl.focus(); return; }
    if (!checkSlug()) { slugEl.focus(); return; }
    if (!fileEl.files[0]) { fileEl.setAttribute('aria-invalid', 'true'); status.textContent = 'Choose a .pbix or .pbit file.'; fileEl.focus(); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    status.textContent = 'Publishing…';
    try {
      const title = form.elements.title.value.trim();
      let slug = form.elements.slug.value.trim() || slugify(title);
      let body = null;
      for (let attempt = 0; attempt < 20; attempt++) {
        const data = new FormData(form);
        data.set('slug', attempt === 0 ? slug : `${slug}-${attempt + 1}`);
        const res = await fetch('/api/dashboards', { method: 'POST', body: data });
        body = await res.json();
        if (body && body.status === 'ok') break;
        const msg = (body && body.error && body.error.message) || '';
        if (!/exist|overwrite|already/i.test(msg)) break;
        status.textContent = `Slug "${data.get('slug')}" is taken, trying a new one…`;
      }
      if (body && body.status === 'ok' && body.data && body.data.slug) {
        status.innerHTML = `Published: <a href="/d/${esc(body.data.slug)}">/d/${esc(body.data.slug)}</a> — it is added to the list above, nothing was overwritten.`;
        form.reset();
        slugEl.placeholder = 'auto: sales-overview-2026';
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

  /* ---------- Mobile nav, FAQ, header state, anchors ----------
     These run with or without the GSAP CDN: a failed script must not
     kill navigation or leave the hero faded out. */
  const navEl = $('#nav'), menuBtn = $('#menuBtn');
  if (menuBtn && navEl) {
    const setMenu = (open) => {
      navEl.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    menuBtn.addEventListener('click', () => setMenu(!navEl.classList.contains('open')));
    $$('#mobileNav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });
    document.addEventListener('click', (e) => {
      if (navEl.classList.contains('open') && !navEl.contains(e.target)) setMenu(false);
    });
  }
  $$('.qa button').forEach((b) => b.addEventListener('click', () => {
    const qa = b.parentElement, open = !qa.classList.contains('open');
    $$('.qa').forEach((q) => { q.classList.remove('open'); $('button', q).setAttribute('aria-expanded', 'false'); });
    if (open) { qa.classList.add('open'); b.setAttribute('aria-expanded', 'true'); }
    if (hasScrollTrigger) setTimeout(() => ScrollTrigger.refresh(), 600);
  }));
  if (navEl) {
    let lastY0 = 0;
    addEventListener('scroll', () => {
      const y = scrollY;
      navEl.classList.toggle('scrolled', y > 40);
      navEl.classList.toggle('hide', y > 600 && y > lastY0 + 4 && !navEl.classList.contains('open'));
      if (y < lastY0 - 4) navEl.classList.remove('hide');
      lastY0 = y;
    }, { passive: true });
  }
  if (!hasGsap) {
    $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (id.length < 2) return;
      const el = $(id); if (!el) return;
      e.preventDefault();
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      history.replaceState(null, '', id);
    }));
    return;
  }


  /* ---------- Smooth scroll ---------- */
  let lenis = null;
  if (!reduce && hasScrollTrigger && typeof Lenis !== 'undefined') {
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
    lenis ? lenis.scrollTo(el, { offset: id === '#top' ? 0 : -96, duration: 1.6 }) : el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }));

  /* ---------- WebGL visibility governor ---------- */
  const glSections = new Set();
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => en.isIntersecting ? glSections.add(en.target) : glSections.delete(en.target));
    window.LUMEN && window.LUMEN.setActive(glSections.size > 0);
  }, { rootMargin: '10% 0px' });
  $$('[data-gl]').forEach((s) => io.observe(s));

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
  const stages = $$('.stage'), huds = $$('.hud .tag'), railNum = $('#railNum'), railBar = $('#railBar');
  let curStage = -1;
  const showStage = (i) => {
    if (i === curStage) return;
    const prev = curStage; curStage = i;
    railNum.textContent = String(i + 1).padStart(2, '0');
    stages.forEach((s, k) => {
      if (k === i) {
        s.classList.add('on');
        if (!reduce) gsap.fromTo(s.children, { y: 34, opacity: 0, filter: 'blur(8px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.8, ease: 'expo.out', stagger: 0.06, overwrite: true });
      } else if (k === prev && !reduce) {
        gsap.to(s.children, { y: -24, opacity: 0, filter: 'blur(6px)', duration: 0.35, ease: 'power2.in', stagger: 0.02, overwrite: true, onComplete: () => s.classList.remove('on') });
      } else s.classList.remove('on');
    });
    huds.forEach((h) => {
      const on = +h.dataset.hud === i;
      gsap.to(h, { opacity: on ? 1 : 0, y: on ? 0 : 10, scale: on ? 1 : 0.96, duration: on ? 0.7 : 0.3, delay: on ? 0.35 + Math.random() * 0.3 : 0, ease: 'power3.out', overwrite: true });
    });
  };

  const init = () => {
    if (reduce) {
      $$('[data-hero-fade]').forEach((e) => e.style.opacity = 1);
      showStage(0);
      return;
    }
    document.documentElement.classList.add('gsap-ready');
    const h1 = $('.hero h1');
    if (hasSplitText) SplitText.create(h1, {
      type: 'words,lines', mask: 'lines', autoSplit: true,
      onSplit(self) {
        return gsap.from(self.words, { yPercent: 115, rotate: 4, opacity: 0, duration: 1.25, ease: 'expo.out', stagger: 0.075, delay: 0.25 });
      },
    });
    gsap.fromTo('[data-hero-fade]', { y: 26, opacity: 0, filter: 'blur(6px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.1, ease: 'power3.out', stagger: 0.09, delay: 0.55, clearProps: 'filter' });
    gsap.from('.nav', { y: -30, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.2 });
    const startIntro = () => window.LUMEN && window.LUMEN.intro && window.LUMEN.intro();
    window.LUMEN ? startIntro() : addEventListener('lumen:ready', startIntro, { once: true });

    if (!hasScrollTrigger) return; /* stages stay stacked via .no-gsap CSS */
    gsap.to('.hero-copy', { yPercent: -18, opacity: 0.0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 15%', scrub: true } });
    gsap.to('.telemetry', { y: -40, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: '55% top', end: 'bottom top', scrub: true } });

    ScrollTrigger.create({ trigger: '.hero', start: 'top top', endTrigger: '.statement', end: 'bottom 70%', scrub: true, onUpdate: (s) => setS('hero', s.progress) });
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

    if (hasSplitText) SplitText.create('.fill-text', {
      type: 'lines', linesClass: 'line', autoSplit: true,
      onSplit(self) {
        return self.lines.map((l) => gsap.to(l, { backgroundPosition: '0% 0', ease: 'none',
          scrollTrigger: { trigger: l, start: 'top 82%', end: 'bottom 42%', scrub: true } }));
      },
    });

    if (hasSplitText) $$('[data-split]').forEach((el) => SplitText.create(el, {
      type: 'lines', mask: 'lines', autoSplit: true,
      onSplit(self) {
        return gsap.from(self.lines, { yPercent: 105, duration: 1.15, ease: 'expo.out', stagger: 0.1, scrollTrigger: { trigger: el, start: 'top 86%' } });
      },
    }));
    $$('[data-reveal-one]').forEach((el) => gsap.from(el, { y: 24, opacity: 0, duration: 1, ease: 'power3.out', delay: 0.15, scrollTrigger: { trigger: el, start: 'top 88%' } }));
    $$('[data-reveal]').forEach((g) => gsap.fromTo(g.children, { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: 'power3.out', stagger: 0.08, clearProps: 'transform,opacity', scrollTrigger: { trigger: g, start: 'top 84%' } }));

    gsap.fromTo('.cta h2', { scale: 0.92 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.cta', start: 'top bottom', end: 'top 20%', scrub: true } });
    gsap.from('.wordmark', { yPercent: 40, opacity: 0, ease: 'none', scrollTrigger: { trigger: '.footer', start: 'top bottom', end: 'bottom bottom', scrub: true } });

    addEventListener('load', () => ScrollTrigger.refresh());
  };

  let inited = false;
  const initOnce = () => { if (!inited) { inited = true; init(); } };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(initOnce);
  setTimeout(initOnce, 1200);
})();
