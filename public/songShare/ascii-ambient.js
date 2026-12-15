(() => {
  'use strict';
  const modal = document.getElementById('fullscreenPlayerModal');
  const stage = document.getElementById('fsAsciiStage');
  const grid = document.getElementById('fsSceneGrid');
  const library = document.getElementById('fsSceneLibrary');
  const backdrop = document.getElementById('fsSceneLibraryBackdrop');
  const toggle = document.getElementById('fsSceneLibraryToggle');
  const close = document.getElementById('fsSceneLibraryClose');
  const label = document.getElementById('fsCurrentSceneLabel');
  const glyph = document.getElementById('fsCurrentSceneGlyph');
  const count = document.getElementById('fsSceneLibraryCount');
  const search = document.getElementById('fsSceneSearch');
  const category = document.getElementById('fsSceneCategory');
  if (!modal || !stage || !grid) return;

  const STORE = 'songshare-ascii-piece-v3';
  const BASE = '/ascii-magic-art/pieces/';
  let entries = [], selected = null, activeArt = null, observer = null;
  let runtimeReady = null;
  const activeCards = new Map();
  const escapeHtml = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  function loadRuntime() {
    if (!runtimeReady) runtimeReady = import('/ascii-magic-art/runtime/ascii.js');
    return runtimeReady;
  }
  function fontSize(item, preview = false) {
    const w = preview ? 230 : Math.max(300, modal.clientWidth * .92);
    const h = preview ? 112 : Math.max(180, modal.clientHeight * .74);
    const cellW = .602, aspect = item.cell === 'square' ? 1 : 1 / cellW;
    return Math.max(preview ? 2.45 : 3, Math.min(preview ? 3.35 : 15, w / (item.cols * cellW), h / (item.rows * cellW * aspect)));
  }
  function configureArt(art, item, preview = false) {
    art.setAttribute('piece', item.piece);
    art.setAttribute('look', 'dots');
    art.setAttribute('size', String(fontSize(item, preview)));
    art.setAttribute('speed', preview ? '.48' : '.72');
    art.setAttribute('max-fps', preview ? '8' : '22');
    art.setAttribute('dot-size', preview ? '30' : '38');
    art.setAttribute('density', preview ? '72' : '82');
    art.setAttribute('contrast', '10');
    art.setAttribute('aria-label', item.name + ' animated ASCII art');
  }
  function setSelected(item) {
    selected = item;
    try { localStorage.setItem(STORE, item.piece); } catch (_) {}
    grid.querySelectorAll('.fs-scene-card').forEach(card => {
      const yes = card.dataset.piece === item.piece;
      card.classList.toggle('is-selected', yes);
      card.setAttribute('aria-pressed', String(yes));
    });
    if (label) label.textContent = item.name;
    if (glyph) glyph.textContent = '✳';
    stage.replaceChildren();
    const art = document.createElement('ascii-art');
    art.className = 'fs-selected-ascii';
    configureArt(art, item, false);
    stage.appendChild(art);
    activeArt = art;
    loadRuntime().catch(err => console.warn('[SongShare ASCII] Runtime load failed', err));
    closeLibrary();
  }
  function closeLibrary() {
    library.hidden = true; backdrop.hidden = true;
    toggle?.setAttribute('aria-expanded', 'false');
    toggle?.classList.remove('is-open');
    document.body.classList.remove('songshare-scene-library-open');
  }
  function openLibrary() {
    library.hidden = false; backdrop.hidden = false;
    toggle?.setAttribute('aria-expanded', 'true');
    toggle?.classList.add('is-open');
    document.body.classList.add('songshare-scene-library-open');
    loadRuntime().catch(err => console.warn('[SongShare ASCII] Runtime load failed', err));
  }
  function cardMarkup(item) {
    return `<button type="button" class="fs-scene-card" data-piece="${escapeHtml(item.piece)}" aria-pressed="false">
      <span class="fs-scene-card-preview"><span class="fs-scene-preview-mount" aria-hidden="true"></span><i>${escapeHtml(item.category).toUpperCase()}</i></span>
      <span class="fs-scene-card-info"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.note || item.category || 'Animated ASCII artwork')}</small></span>
    </button>`;
  }
  function mountPreview(card) {
    if (!card.isConnected || activeCards.has(card)) return;
    const item = entries.find(x => x.piece === card.dataset.piece);
    if (!item) return;
    const mount = card.querySelector('.fs-scene-preview-mount');
    if (!mount) return;
    const art = document.createElement('ascii-art');
    configureArt(art, item, true);
    mount.replaceChildren(art);
    activeCards.set(card, art);
  }
  function unmountPreview(card) {
    const art = activeCards.get(card);
    if (!art) return;
    art.remove(); activeCards.delete(card);
  }
  function setupObserver() {
    observer?.disconnect();
    activeCards.forEach((_, card) => unmountPreview(card));
    observer = new IntersectionObserver(records => {
      for (const record of records) {
        const card = record.target;
        if (record.isIntersecting) mountPreview(card);
        else unmountPreview(card);
      }
    }, { root: grid, rootMargin: '120px 0px', threshold: 0.01 });
    grid.querySelectorAll('.fs-scene-card').forEach(card => observer.observe(card));
  }
  function renderCatalog() {
    const q = (search?.value || '').trim().toLocaleLowerCase();
    const cat = category?.value || 'all';
    const filtered = entries.filter(item => (cat === 'all' || item.category === cat) && (!q || `${item.name} ${item.piece} ${item.note} ${item.category}`.toLocaleLowerCase().includes(q)));
    grid.innerHTML = filtered.map(cardMarkup).join('');
    count.textContent = `${filtered.length.toLocaleString('en-US')} WORLDS`;
    grid.querySelectorAll('.fs-scene-card').forEach(card => {
      const item = entries.find(x => x.piece === card.dataset.piece);
      card.classList.toggle('is-selected', item?.piece === selected?.piece);
      card.setAttribute('aria-pressed', String(item?.piece === selected?.piece));
      card.addEventListener('click', () => item && setSelected(item));
    });
    setupObserver();
  }
  toggle?.addEventListener('click', () => library.hidden ? openLibrary() : closeLibrary());
  close?.addEventListener('click', closeLibrary);
  backdrop?.addEventListener('click', closeLibrary);
  search?.addEventListener('input', renderCatalog);
  category?.addEventListener('change', renderCatalog);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !library.hidden) closeLibrary(); });
  window.addEventListener('resize', () => { if (selected && activeArt) configureArt(activeArt, selected, false); }, { passive: true });

  (async () => {
    try {
      const response = await fetch('/songShare/ascii-catalog.json?v=3', { cache: 'force-cache' });
      if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
      entries = await response.json();
      const categories = [...new Set(entries.map(x => x.category).filter(Boolean))].sort();
      if (category) category.innerHTML = '<option value="all">All collections</option>' + categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c.replace(/-/g,' ').replace(/\b\w/g,m=>m.toUpperCase()))}</option>`).join('');
      renderCatalog();
      let saved = null;
      try { saved = localStorage.getItem(STORE); } catch (_) {}
      const initial = entries.find(x => x.piece === saved) || entries.find(x => x.piece === 'campfire-under-stars') || entries[0];
      if (initial) setSelected(initial);
    } catch (error) {
      console.error('[SongShare ASCII] Could not load artwork catalog:', error);
      count.textContent = 'COLLECTION UNAVAILABLE';
    }
  })();
})();
