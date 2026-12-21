(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { tracks: [], genres: [], coverUrl: '', busy: false };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const api = async (url, options = {}) => {
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers: { ...(options.body instanceof FormData ? {} : {'Content-Type':'application/json'}), ...(options.headers || {}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || `İstek başarısız (${response.status})`);
    return data.data || {};
  };
  function toast(message) { const el = $('toast'); el.textContent = message; el.classList.add('show'); window.setTimeout(() => el.classList.remove('show'), 2600); }
  function setCover(url) {
    state.coverUrl = String(url || '').trim();
    $('coverUrl').value = state.coverUrl;
    $('coverPreview').innerHTML = state.coverUrl ? `<img src="${esc(state.coverUrl)}" alt="Albüm kapağı" onerror="this.remove();this.parentElement.textContent='♫'">` : '<span>♫</span>';
  }
  function render() {
    const q = $('searchInput').value.trim().toLocaleLowerCase('tr');
    const list = state.tracks.filter(t => `${t.title} ${t.artist}`.toLocaleLowerCase('tr').includes(q));
    $('totalCount').textContent = state.tracks.length;
    $('activeCount').textContent = state.tracks.filter(t => t.is_active).length;
    $('trackList').innerHTML = list.length ? list.map(t => `
      <article class="track-item">
        <img class="track-cover" src="${esc(t.cover_url || '')}" alt="" onerror="this.style.display='none'">
        <div class="track-meta"><b>${esc(t.title)}</b><small>${esc(t.artist)}</small><div class="track-details">${t.spotify_url ? 'SPOTIFY' : 'NO SPOTIFY'} · ${t.youtube_url ? 'YOUTUBE' : 'NO YOUTUBE'} · Intro ${Number(t.start_seconds)||0}s · Chorus ${Number(t.chorus_seconds)||0}s</div><div class="track-genre-tags">${(t.genres||[]).map(slug=>`<span>${esc(state.genres.find(g=>g.slug===slug)?.name||slug)}</span>`).join('')}</div><span class="track-status ${t.is_active?'':'off'}"><i></i>${t.is_active?'OYUNDA AKTİF':'PASİF'}</span></div>
        <div class="item-actions"><button class="edit-btn" type="button" data-edit="${t.id}">Düzenle</button><button class="disable-btn" type="button" data-disable="${t.id}">${t.is_active?'Pasife al':'Aktifleştir'}</button></div>
      </article>`).join('') : '<div class="empty">Henüz şarkı yok. İlk parçanı ekleyerek kataloğu oluşturmaya başla. ♫</div>';
  }
  async function loadGenres() {
    try { const data = await api('/api/admin/music/tracks/genres'); state.genres = data.genres || []; $('adminGenreGrid').innerHTML = state.genres.map(g => `<label class=\"genre-admin-option\"><input type=\"checkbox\" name=\"trackGenre\" value=\"${esc(g.slug)}\"><span>${esc(g.name)}</span></label>`).join(''); }
    catch (error) { $('adminGenreGrid').innerHTML = `<span class=\"empty\">${esc(error.message)}</span>`; }
  }
  async function loadTracks() {
    $('trackList').innerHTML = '<div class="loading">Katalog yükleniyor…</div>';
    try { const data = await api('/api/admin/music/tracks'); state.tracks = data.tracks || []; render(); }
    catch (error) { $('trackList').innerHTML = `<div class="empty">${esc(error.message)}</div>`; }
  }
  function openEditor(track = null) {
    $('trackForm').reset(); $('trackId').value = track?.id || '';
    $('editorEyebrow').textContent = track ? 'EDIT TRACK' : 'NEW TRACK';
    $('editorTitle').textContent = track ? 'Şarkıyı düzenle' : 'Yeni şarkı';
    $('title').value = track?.title || ''; $('artist').value = track?.artist || '';
    $('youtubeUrl').value = track?.youtube_url || ''; $('spotifyUrl').value = track?.spotify_url || '';
    $('lyrics').value = track?.lyrics || ''; $('startSeconds').value = track?.start_seconds ?? 0;
    $('chorusSeconds').value = track?.chorus_seconds ?? 0; $('isActive').checked = track?.is_active ?? true; document.querySelectorAll('[name=trackGenre]').forEach(input => { input.checked = (track?.genres || []).includes(input.value); });
    $('formError').hidden = true; setCover(track?.cover_url || '');
    $('editorPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('title').focus({ preventScroll: true });
  }
  function closeEditor() { $('trackForm').reset(); $('trackId').value = ''; setCover(''); $('formError').hidden = true; }
  async function uploadCover(file) {
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('JPG, PNG veya WEBP dosyası seç.');
    if (file.size > 4 * 1024 * 1024) throw new Error('Kapak görseli en fazla 4 MB olabilir.');
    const dataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Dosya okunamadı.')); reader.readAsDataURL(file); });
    const data = await api('/api/admin/music/tracks/cover', { method: 'POST', body: JSON.stringify({ data_url: dataUrl }) });
    setCover(data.cover_url);
  }
  async function save(event) {
    event.preventDefault(); if (state.busy) return;
    $('formError').hidden = true;
    const body = {
      title: $('title').value.trim(), artist: $('artist').value.trim(), cover_url: $('coverUrl').value.trim(),
      youtube_url: $('youtubeUrl').value.trim(), spotify_url: $('spotifyUrl').value.trim(), lyrics: $('lyrics').value,
      start_seconds: Number($('startSeconds').value || 0), chorus_seconds: Number($('chorusSeconds').value || 0), is_active: $('isActive').checked, genres: [...document.querySelectorAll('[name=trackGenre]:checked')].map(input => input.value)
    };
    state.busy = true; $('saveTrack').disabled = true; $('saveTrack').textContent = 'Kaydediliyor…';
    try {
      const id = $('trackId').value;
      await api(id ? `/api/admin/music/tracks/${encodeURIComponent(id)}` : '/api/admin/music/tracks', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      await loadTracks(); closeEditor(); toast(id ? 'Şarkı güncellendi.' : 'Şarkı kataloğa eklendi.');
    } catch (error) { $('formError').textContent = error.message; $('formError').hidden = false; }
    finally { state.busy = false; $('saveTrack').disabled = false; $('saveTrack').innerHTML = 'Şarkıyı kaydet <span>↗</span>'; }
  }
  async function toggleActive(id) {
    const track = state.tracks.find(t => String(t.id) === String(id)); if (!track) return;
    try {
      await api(`/api/admin/music/tracks/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ ...track, is_active: !track.is_active }) });
      await loadTracks(); toast(track.is_active ? 'Şarkı pasife alındı.' : 'Şarkı tekrar aktifleştirildi.');
    } catch (error) { toast(error.message); }
  }
  function bind() {
    $('newTrackBtn').addEventListener('click', () => openEditor());
    $('closeEditor').addEventListener('click', closeEditor); $('cancelEdit').addEventListener('click', closeEditor);
    $('trackForm').addEventListener('submit', save); $('searchInput').addEventListener('input', render);
    $('coverFile').addEventListener('change', async e => { try { await uploadCover(e.target.files?.[0]); } catch (error) { $('formError').textContent = error.message; $('formError').hidden = false; } e.target.value = ''; });
    $('coverUrl').addEventListener('input', e => { state.coverUrl = e.target.value; $('coverPreview').innerHTML = state.coverUrl ? `<img src="${esc(state.coverUrl)}" alt="Albüm kapağı">` : '<span>♫</span>'; });
    $('trackList').addEventListener('click', e => {
      const edit = e.target.closest('[data-edit]'); if (edit) { const track = state.tracks.find(t => String(t.id) === edit.dataset.edit); if (track) openEditor(track); return; }
      const toggle = e.target.closest('[data-disable]'); if (toggle) toggleActive(toggle.dataset.disable);
    });
    loadGenres().then(loadTracks);
  }
  document.addEventListener('DOMContentLoaded', bind);
})();
