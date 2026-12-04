import { renderAvatar } from './avatarRenderer.js';
const $ = (s) => document.querySelector(s);
const state = { page: 1, limit: 20, totalPages: 1, q: '', role: '', users: [] };
const serviceState = { services: [], search: '', status: '', loaded: false };
let searchTimer;

function esc(v = '') {
  return String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function shortDate(v) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, {year:'numeric',month:'short',day:'numeric'});
}
function dateTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(undefined, {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
}
function avatarMarkup(u, size = 38) {
  const name = u.real_name || u.user_name || '?';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase();
  const rawSrc = String(u.profile_pic_path || u.avatar_url || '').trim();
  const src = /^(javascript|vbscript):/i.test(rawSrc) ? '' :
    (/^(https?:|data:image\/|\/\/)/i.test(rawSrc) || !rawSrc ? rawSrc : `/${rawSrc.replace(/^\.\//, '')}`);
  return `<span class="avatar avatar-user" style="--avatar-size:${size}px">
    <span class="avatar-fallback">${esc(initials || '?')}</span>
    ${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
  </span>`;
}
function notice(message, type = '') {
  const el = $('#notice');
  if (!el) return;
  el.textContent = message;
  el.className = `notice ${type}`;
  el.hidden = false;
  clearTimeout(notice.timer);
  notice.timer = setTimeout(() => { el.hidden = true; }, 4500);
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  let body = {};
  try { body = await response.json(); } catch {}
  if (response.status === 401) {
    location.href = '/login';
    throw new Error('Oturum sona ermiş. Tekrar giriş yap.');
  }
  if (!response.ok || body.status === 'error') throw new Error(body.message || `İstek başarısız: ${response.status}`);
  return body.data || body;
}
function rolePill(role) {
  const r = ['user','moderator','admin'].includes(role) ? role : 'user';
  return `<span class="pill role-${r}">${r[0].toUpperCase()+r.slice(1)}</span>`;
}
function userCell(u) {
  const n = u.real_name || u.user_name || '?';
  return `<div class="user-cell"><span class="avatar-render-slot" data-render-avatar="${esc(u.id)}"></span><div class="user-meta"><strong>${esc(u.user_name || 'Unknown')}</strong><small>${esc(n)}</small></div></div>`;
}
function timeAgo(value) {
  if (!value) return 'Kayıt yok';
  const d = new Date(value); if (Number.isNaN(d.getTime())) return 'Bilinmiyor';
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return 'Az önce'; if (sec < 3600) return `${Math.floor(sec/60)} dk önce`;
  if (sec < 86400) return `${Math.floor(sec/3600)} saat önce`; if (sec < 2592000) return `${Math.floor(sec/86400)} gün önce`;
  return d.toLocaleString('tr-TR', {dateStyle:'medium',timeStyle:'short'});
}
function detailDate(value) {
  if (!value) return '—'; const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('tr-TR',{dateStyle:'medium',timeStyle:'short'});
}
function safeExternalUrl(value) {
  const raw = String(value || '').trim();
  return /^https?:\/\//i.test(raw) ? raw : '';
}
async function openUserDetails(id) {
  const dialog = $('#userDetailModal'), content = $('#userDetailContent');
  dialog.showModal(); content.innerHTML = '<div class="detail-loading">Kullanıcı bilgileri yükleniyor…</div>';
  try {
    const data = await api(`/api/admin/presence/users/${encodeURIComponent(id)}`);
    const u=data.user, shares=data.shares||[], logins=data.logins||[], comments=data.comments||[];
    content.innerHTML = `
      <section class="detail-hero"><div id="detailAvatar" class="detail-avatar"></div>
        <div class="detail-identity"><div class="detail-name-row"><h3>${esc(u.real_name||u.user_name)}</h3>${rolePill(u.role)}</div>
          <div class="detail-username">@${esc(u.user_name)} · ${u.is_online?'<span class="detail-online">Şu anda online</span>':'<span class="detail-offline">Offline</span>'}</div>
          <div class="detail-meta">${esc(u.email||'E-posta yok')} · Üyelik: ${esc(shortDate(u.join_date))}</div></div>
        <button type="button" class="secondary detail-edit" data-detail-edit="${esc(u.id)}">Profili düzenle</button>
      </section>
      <section class="detail-stats">
        <div><small>Son online</small><strong>${esc(u.is_online ? 'Şu anda online' : timeAgo(u.last_online))}</strong><span>${esc(detailDate(u.last_online))}</span></div>
        <div><small>SongShare paylaşımları</small><strong>${shares.length}</strong><span>Son 50 kayıt</span></div>
        <div><small>Yaptığı yorumlar</small><strong>${comments.length}</strong><span>Son 30 kayıt</span></div>
        <div><small>Giriş kayıtları</small><strong>${logins.length}</strong><span>Son 20 kayıt</span></div>
      </section>
      <section class="detail-grid"><div class="detail-section"><div class="detail-section-head"><h3>SongShare paylaşımları</h3><span>${shares.length} kayıt</span></div>
        ${shares.length?`<div class="share-list">${shares.map(x=>`<article class="share-item">${safeExternalUrl(x.song_cover_url)?`<img src="${esc(safeExternalUrl(x.song_cover_url))}" alt="" loading="lazy">`:'<div class="share-cover-placeholder">♪</div>'}
          <div class="share-info"><strong>${esc(x.song_name||'İsimsiz şarkı')}</strong><span>${esc(x.song_artist||'Bilinmeyen sanatçı')}</span><small>${esc(detailDate(x.date_added))} · ${esc(x.visibility||'public')} · ${Number(x.comment_count||0)} yorum · ${Number(x.community_rating_count||0)} puan</small>${x.comment_by_user?`<p>${esc(x.comment_by_user)}</p>`:''}</div>
          ${safeExternalUrl(x.song_url)?`<a href="${esc(safeExternalUrl(x.song_url))}" target="_blank" rel="noopener noreferrer" class="share-open">Aç ↗</a>`:''}</article>`).join('')}</div>`:'<div class="detail-empty">Bu kullanıcının henüz SongShare paylaşımı yok.</div>'}
      </div><div class="detail-section"><div class="detail-section-head"><h3>Hesap geçmişi</h3><span>Son girişler</span></div>
        ${logins.length?`<div class="login-list">${logins.map(x=>`<div class="login-item"><span class="login-mark"></span><div><strong>Giriş yaptı</strong><small>${esc(detailDate(x.logged_in_at))}</small></div><em>${esc(timeAgo(x.logged_in_at))}</em></div>`).join('')}</div>`:'<div class="detail-empty">Giriş geçmişi bulunamadı.</div>'}
      </div></section><section class="detail-section detail-comments"><div class="detail-section-head"><h3>Yaptığı yorumlar</h3><span>${comments.length} kayıt</span></div>
        ${comments.length?`<div class="comment-list">${comments.map(x=>`<article><p>${esc(x.comment)}</p><small>${esc(x.song_name||'Şarkı')} — ${esc(x.song_artist||'')} · ${esc(detailDate(x.created_at))}</small></article>`).join('')}</div>`:'<div class="detail-empty">Henüz yorum yapmamış.</div>'}
      </section>`;
    renderAvatar($('#detailAvatar'), u, {size:104});
    content.querySelector('[data-detail-edit]')?.addEventListener('click',()=>{dialog.close();openEdit(u.id);});
  } catch(error) { content.innerHTML=`<div class="detail-error">${esc(error.message||'Kullanıcı bilgileri yüklenemedi.')}</div>`; }
}
$('#closeUserDetail')?.addEventListener('click',()=>$('#userDetailModal').close());

async function loadUsers() {
  const params = new URLSearchParams({page:state.page,limit:state.limit});
  if (state.q) params.set('q',state.q);
  if (state.role) params.set('role',state.role);
  const data = await api(`/api/admin/users?${params}`);
  state.users = data.users || [];
  state.totalPages = data.pagination?.totalPages || 1;
  $('#totalCount').textContent = (data.pagination?.total || 0).toLocaleString();
  $('#adminCount').textContent = state.users.filter(u=>u.role==='admin').length;
  $('#verifiedCount').textContent = state.users.filter(u=>u.email_verified).length;
  $('#pageInfo').textContent = `${(data.pagination?.total || 0).toLocaleString()} users · Page ${state.page} of ${state.totalPages}`;
  $('#prev').disabled = state.page <= 1;
  $('#next').disabled = state.page >= state.totalPages;
  $('#userNavCount').textContent = String(data.pagination?.total || 0);
  $('#users').innerHTML = state.users.length ? state.users.map(u => {
    const isOnline = (window.adminPresenceUsers || []).some(p =>
      (p.id || p.userId || p.user_id) != null
        ? String(p.id || p.userId || p.user_id) === String(u.id)
        : String(p.user_name || p.username || '').toLowerCase() === String(u.user_name || '').toLowerCase()
    );
    return `
    <tr>
      <td data-label="User">${userCell(u)}</td>
      <td data-label="Email">${esc(u.email || '—')}</td>
      <td data-label="Role">${rolePill(u.role)}</td>
      <td data-label="Status"><span class="pill ${isOnline ? 'verified' : 'unverified'}">${isOnline ? 'Online' : 'Offline'}</span></td>
      <td data-label="Verified"><span class="pill ${u.email_verified?'verified':'unverified'}">${u.email_verified?'Verified':'Unverified'}</span></td>
      <td data-label="Joined">${esc(shortDate(u.join_date))}</td>
      <td data-label="Last online" title="${esc(dateTime(u.last_online))}">${esc(dateTime(u.last_online))}</td>
      <td data-label="Actions" class="user-actions"><button class="profile-btn" data-profile="${esc(u.id)}" type="button">Profili aç</button><button class="edit-btn" data-edit="${esc(u.id)}" type="button">Düzenle</button></td>
    </tr>`;
  }).join('') : '<tr><td colspan="8" class="empty">No users found.</td></tr>';
  state.users.forEach(user => {
    document.querySelectorAll(`[data-render-avatar="${CSS.escape(String(user.id))}"]`).forEach(el => {
      renderAvatar(el, user, { size: 38 });
    });
  });
}
function openCreate() {
  $('#userForm').reset();
  $('#userId').value = '';
  $('#modalEyebrow').textContent = 'NEW ACCOUNT';
  $('#modalTitle').textContent = 'Create user';
  $('#saveBtn').textContent = 'Create user';
  $('#password').required = true;
  $('#passwordHint').textContent = 'Required. At least 8 characters.';
  $('#userModal').showModal();
}
function openEdit(id) {
  const u = state.users.find(x=>String(x.id)===String(id));
  if (!u) return;
  $('#userForm').reset();
  $('#userId').value = u.id;
  $('#user_name').value = u.user_name || '';
  $('#email').value = u.email || '';
  $('#real_name').value = u.real_name || '';
  $('#tel_nr').value = u.tel_nr || '';
  $('#role').value = u.role || 'user';
  $('#relation').value = u.relation || 'normal';
  $('#email_verified').checked = Boolean(u.email_verified);
  $('#password').value = '';
  $('#password').required = false;
  $('#passwordHint').textContent = 'Leave blank to keep the current password.';
  $('#modalEyebrow').textContent = 'EDIT ACCOUNT';
  $('#modalTitle').textContent = `Edit ${u.user_name}`;
  $('#saveBtn').textContent = 'Save changes';
  $('#userModal').showModal();
}
function formPayload() {
  const payload = {
    user_name: $('#user_name').value.trim(),
    email: $('#email').value.trim(),
    real_name: $('#real_name').value.trim(),
    tel_nr: $('#tel_nr').value.trim(),
    role: $('#role').value,
    relation: $('#relation').value,
    email_verified: $('#email_verified').checked
  };
  if ($('#password').value) payload.password = $('#password').value;
  return payload;
}

/* ---------------- User management ---------------- */
$('#createBtn').addEventListener('click', () => {
  if (currentView === 'services') openCreateService();
  else openCreate();
});
$('#closeModal').addEventListener('click', () => $('#userModal').close());
$('#cancelBtn').addEventListener('click', () => $('#userModal').close());
$('#userForm').addEventListener('submit', async event => {
  event.preventDefault();
  const id = $('#userId').value;
  const payload = formPayload();
  if (!id && !payload.password) { notice('Yeni kullanıcı için şifre zorunludur.', 'error'); return; }
  $('#saveBtn').disabled = true;
  $('#saveBtn').textContent = 'Saving…';
  try {
    if (id) {
      await api(`/api/admin/users/${encodeURIComponent(id)}`, {method:'PATCH',body:JSON.stringify(payload)});
      notice('User updated successfully.', 'success');
    } else {
      await api('/api/admin/users', {method:'POST',body:JSON.stringify(payload)});
      notice('User created successfully.', 'success');
    }
    $('#userModal').close();
    await loadUsers();
  } catch (error) {
    notice(error.message, 'error');
  } finally {
    $('#saveBtn').disabled = false;
    $('#saveBtn').textContent = $('#userId').value ? 'Save changes' : 'Create user';
  }
});
$('#users').addEventListener('click', event => {
  const profile = event.target.closest('[data-profile]');
  if (profile) { openUserDetails(profile.dataset.profile); return; }
  const btn = event.target.closest('[data-edit]');
  if (btn) openEdit(btn.dataset.edit);
});
$('#search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.q = $('#search').value.trim(); state.page = 1; loadUsers().catch(e=>notice(e.message,'error')); }, 250);
});
$('#roleFilter').addEventListener('change', () => {
  state.role = $('#roleFilter').value; state.page = 1;
  loadUsers().catch(e=>notice(e.message,'error'));
});
$('#prev').addEventListener('click', () => {
  if (state.page > 1) { state.page--; loadUsers().catch(e=>notice(e.message,'error')); }
});
$('#next').addEventListener('click', () => {
  if (state.page < state.totalPages) { state.page++; loadUsers().catch(e=>notice(e.message,'error')); }
});

/* ---------------- Service management ---------------- */
let currentView = 'users';


function setView(view) {
  currentView = ['home', 'presence', 'services'].includes(view) ? view : 'users';

  const showHome = currentView === 'home';
  const showPresence = currentView === 'presence';
  const showServices = currentView === 'services';

  $('#homeView').hidden = !showHome;
  $('#presenceView').hidden = !showPresence;
  $('#userView').hidden = showHome || showPresence || showServices;
  $('#serviceView').hidden = !showServices;

  document.querySelectorAll('[data-view]').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.view === currentView
    );
  });

  const pageTitle = $('#pageTitle');
  const pageDescription = $('#pageDescription');

  if (pageTitle) {
    pageTitle.textContent = showHome
      ? 'Overview'
      : showPresence
        ? 'Live presence'
        : showServices
          ? 'Service management'
          : 'User management';
  }

  if (pageDescription) {
    pageDescription.textContent = showHome
      ? 'Live platform presence and recent sign-ins.'
      : showPresence
        ? 'Inspect users currently connected through Socket.IO.'
        : showServices
          ? 'Enable, disable, create and edit services.'
          : 'Search accounts, review activity and update permissions.';
  }

  $('#createBtn').hidden = showHome || showPresence;
  $('#createBtn').textContent = showServices
    ? '＋ Create service'
    : '＋ Create user';

  if (showServices && !serviceState.loaded) {
    loadAdminServices().catch(error => notice(error.message, 'error'));
  }

  if (currentView === 'users') {
    loadUsers().catch(error => notice(error.message, 'error'));
  }

  if (showHome && typeof window.loadAdminHome === 'function') {
    window.loadAdminHome();
  }
  if (showPresence && typeof window.loadAdminPresence === 'function') {
    window.loadAdminPresence();
  }
}

document.addEventListener('admin:presence-updated', () => {
  if (currentView === 'users') loadUsers().catch(error => console.error('[Admin users]', error));
});

document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', () => setView(button.dataset.view));
});

async function loadAdminServices() {
  $('#services').innerHTML = '<tr><td colspan="6" class="empty">Loading services…</td></tr>';
  const data = await api('/api/admin/services');
  serviceState.services = Array.isArray(data.services) ? data.services : [];
  serviceState.loaded = true;
  renderAdminServices();
}

function renderAdminServices() {
  const services = serviceState.services;
  const filtered = services.filter(service => {
    const q = serviceState.search.toLowerCase();
    const haystack = [service.title, service.service_key, service.tag, service.route, service.description]
      .some(value => String(value || '').toLowerCase().includes(q));
    const statusMatch = !serviceState.status ||
      (serviceState.status === 'active' ? Boolean(service.is_active) : !service.is_active);
    return haystack && statusMatch;
  });

  $('#serviceNavCount').textContent = String(services.length);
  $('#serviceTotal').textContent = String(services.length);
  $('#serviceActive').textContent = String(services.filter(s => s.is_active).length);
  $('#serviceInactive').textContent = String(services.filter(s => !s.is_active).length);

  $('#services').innerHTML = filtered.length ? filtered.map(service => {
    const active = Boolean(service.is_active);
    const roles = Array.isArray(service.allowed_roles) ? service.allowed_roles.join(', ') : '';
    const users = Array.isArray(service.allowed_user_ids) ? service.allowed_user_ids.join(', ') : '';
    return `
      <tr>
        <td><div class="user-cell"><span class="avatar">${esc(service.icon || '▦')}</span><div><strong>${esc(service.title)}</strong><small>${esc(service.tag || '')}</small></div></div></td>
        <td><strong>${esc(service.service_key)}</strong><small class="route-cell">${esc(service.route || '')}</small></td>
        <td><span class="pill ${service.category === 'privileged' ? 'role-moderator' : 'role-user'}">${esc(service.category || 'core')}</span></td>
        <td><small>Login: ${service.requires_auth ? 'Yes' : 'No'}<br>Roles: ${esc(roles || 'None')}<br>Users: ${esc(users || 'None')}</small></td>
        <td><span class="pill ${active ? 'verified' : 'unverified'}">${active ? 'Active' : 'Maintenance'}</span></td>
        <td><div class="service-actions">
          <button class="edit-btn" type="button" data-toggle-service="${esc(service.id)}" data-active="${active ? 'true' : 'false'}">${active ? 'Turn off' : 'Activate'}</button>
          <button class="edit-btn" type="button" data-edit-service="${esc(service.id)}">Edit ↗</button>
        </div></td>
      </tr>`;
  }).join('') : '<tr><td colspan="6" class="empty">No services found.</td></tr>';
}

function splitList(value) {
  return value.split(/[,\n]/).map(item => item.trim()).filter(Boolean);
}
function openCreateService() {
  $('#serviceForm').reset();
  $('#serviceId').value = '';
  $('#service_active').checked = true;
  $('#service_auth').checked = false;
  $('#service_order').value = String(serviceState.services.length * 10);
  $('#serviceModalEyebrow').textContent = 'NEW SERVICE';
  $('#serviceModalTitle').textContent = 'Create service';
  $('#saveServiceBtn').textContent = 'Create service';
  $('#serviceModal').showModal();
}
function openEditService(id) {
  const service = serviceState.services.find(item => String(item.id) === String(id));
  if (!service) return;
  $('#serviceForm').reset();
  $('#serviceId').value = service.id;
  $('#service_key').value = service.service_key || '';
  $('#service_tag').value = service.tag || '';
  $('#service_title').value = service.title || '';
  $('#service_icon').value = service.icon || '';
  $('#service_description').value = service.description || '';
  $('#service_route').value = service.route || '';
  $('#service_category').value = service.category || 'core';
  $('#service_order').value = service.display_order ?? 0;
  $('#service_active').checked = Boolean(service.is_active);
  $('#service_auth').checked = Boolean(service.requires_auth);
  $('#service_roles').value = Array.isArray(service.allowed_roles) ? service.allowed_roles.join(', ') : '';
  $('#service_users').value = Array.isArray(service.allowed_user_ids) ? service.allowed_user_ids.join(', ') : '';
  $('#serviceModalEyebrow').textContent = 'EDIT SERVICE';
  $('#serviceModalTitle').textContent = `Edit ${service.title || service.service_key}`;
  $('#saveServiceBtn').textContent = 'Save changes';
  $('#serviceModal').showModal();
}
function servicePayload() {
  return {
    service_key: $('#service_key').value.trim(),
    tag: $('#service_tag').value.trim(),
    title: $('#service_title').value.trim(),
    description: $('#service_description').value.trim(),
    icon: $('#service_icon').value.trim(),
    route: $('#service_route').value.trim(),
    category: $('#service_category').value,
    is_active: $('#service_active').checked,
    requires_auth: $('#service_auth').checked,
    allowed_roles: splitList($('#service_roles').value),
    allowed_user_ids: splitList($('#service_users').value),
    display_order: Number($('#service_order').value)
  };
}

$('#serviceSearch').addEventListener('input', () => {
  serviceState.search = $('#serviceSearch').value.trim();
  renderAdminServices();
});
$('#serviceStatusFilter').addEventListener('change', () => {
  serviceState.status = $('#serviceStatusFilter').value;
  renderAdminServices();
});
$('#closeServiceModal').addEventListener('click', () => $('#serviceModal').close());
$('#cancelServiceBtn').addEventListener('click', () => $('#serviceModal').close());

$('#serviceForm').addEventListener('submit', async event => {
  event.preventDefault();
  const id = $('#serviceId').value;
  const button = $('#saveServiceBtn');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const payload = servicePayload();
    if (id) {
      await api(`/api/admin/services/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
      notice('Service updated successfully.', 'success');
    } else {
      await api('/api/admin/services', { method: 'POST', body: JSON.stringify(payload) });
      notice('Service created successfully.', 'success');
    }
    $('#serviceModal').close();
    serviceState.loaded = false;
    await loadAdminServices();
  } catch (error) {
    notice(error.message, 'error');
  } finally {
    button.disabled = false;
    button.textContent = $('#serviceId').value ? 'Save changes' : 'Create service';
  }
});

$('#services').addEventListener('click', async event => {
  const editButton = event.target.closest('[data-edit-service]');
  const toggleButton = event.target.closest('[data-toggle-service]');
  if (editButton) {
    openEditService(editButton.dataset.editService);
    return;
  }
  if (!toggleButton) return;

  const id = toggleButton.dataset.toggleService;
  const wasActive = toggleButton.dataset.active === 'true';
  toggleButton.disabled = true;
  try {
    await api(`/api/admin/services/${encodeURIComponent(id)}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !wasActive })
    });
    notice(wasActive ? 'Service disabled.' : 'Service activated.', 'success');
    serviceState.loaded = false;
    await loadAdminServices();
  } catch (error) {
    notice(error.message, 'error');
    toggleButton.disabled = false;
  }
});

loadUsers().catch(e => notice(e.message, 'error'));
setView('home');