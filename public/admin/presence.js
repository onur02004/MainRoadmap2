(() => {
  const $ = (selector) => document.querySelector(selector);
  const state = { online: null, logins: null, totalUsers: null, loading: false, lastUpdated: null, errors: {} };
  const REFRESH_MS = 7000;
  let refreshTimer = null;

  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function dateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '—'
      : date.toLocaleString(undefined, {
          year: 'numeric', month: 'short', day: 'numeric',
          hour: '2-digit', minute: '2-digit', second: '2-digit'
        });
  }

  function timeAgo(value) {
    if (!value) return 'Never recorded';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return date.toLocaleDateString();
  }

  function avatar(user, size = 38) {
    const name = user.real_name || user.user_name || user.username || '?';
    const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase();
    const rawSrc = String(user.profile_pic_path || user.avatar_url || '').trim();
    const src = /^(javascript|vbscript):/i.test(rawSrc) ? '' :
      (/^(https?:|data:image\/|\/\/)/i.test(rawSrc) || !rawSrc ? rawSrc : `/${rawSrc.replace(/^\.\//, '')}`);
    return `<span class="avatar avatar-user" style="--avatar-size:${size}px">
      <span class="avatar-fallback">${esc(initials || '?')}</span>
      ${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    </span>`;
  }

  function userCell(user) {
    const username = user.user_name || user.username || 'Unknown user';
    const realName = user.real_name || username;
    return `<div class="user-cell">${avatar(user)}<div class="user-meta">
      <strong>${esc(username)}</strong><small>${esc(realName)}</small>
    </div></div>`;
  }

  function activityText(user) {
    const activity = user.activity;
    if (activity && typeof activity === 'object') {
      const main = activity.title || activity.activity || activity.type || activity.name || 'Browsing';
      return activity.artist ? `${main} — ${activity.artist}` : main;
    }
    return activity || user.currentActivity || user.current_activity || 'Browsing';
  }

  function socketInfo(user) {
    const socketId = user.socketId || user.socket_id || user.id_socket || '';
    const rawCount = user.socketCount ?? user.socket_count ?? (Array.isArray(user.sockets) ? user.sockets.length : null);
    const count = rawCount == null ? NaN : Number(rawCount);
    if (socketId) return `<span class="socket-id" title="${esc(socketId)}">${esc(socketId)}</span>`;
    if (Number.isFinite(count)) return `${count} connection${count === 1 ? '' : 's'}`;
    return '<span class="muted">Socket connected</span>';
  }

  function homeOnlineRow(user) {
    const connectedAt = user.connectedAt || user.connected_at || user.connected_at_time;
    return `<tr>
      <td data-label="User">${userCell(user)}</td>
      <td data-label="Role">${esc(user.role || 'user')}</td>
      <td data-label="Activity">${esc(activityText(user))}</td>
      <td data-label="Connected">${esc(timeAgo(connectedAt))}<span class="cell-sub">${esc(dateTime(connectedAt))}</span></td>
      <td data-label="Socket">${socketInfo(user)}</td>
    </tr>`;
  }

  function loginRow(user) {
    return `<tr>
      <td data-label="User">${userCell(user)}</td>
      <td data-label="Role">${esc(user.role || 'user')}</td>
      <td data-label="Login time">${esc(timeAgo(user.logged_in_at))}<span class="cell-sub">${esc(dateTime(user.logged_in_at))}</span></td>
    </tr>`;
  }

  function presenceRow(user) {
    const connectedAt = user.connectedAt || user.connected_at || user.connected_at_time;
    const lastOnline = user.last_online || user.lastOnline || null;
    return `<tr>
      <td data-label="User">${userCell(user)}</td>
      <td data-label="Role">${esc(user.role || 'user')}</td>
      <td data-label="Activity">${esc(activityText(user))}</td>
      <td data-label="Connected since" title="${esc(dateTime(connectedAt))}">${esc(timeAgo(connectedAt))}<span class="cell-sub">${esc(dateTime(connectedAt))}</span></td>
      <td data-label="Socket">${socketInfo(user)}</td>
      <td data-label="Last online">${lastOnline ? esc(timeAgo(lastOnline)) : '<span class="muted">Currently online</span>'}</td>
    </tr>`;
  }

  async function getJson(url) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    let body = {};
    try { body = await response.json(); } catch {}
    if (response.status === 401) {
      window.location.href = '/login';
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!response.ok || body.status === 'error') throw new Error(body.message || `Request failed (${response.status})`);
    return body.data || body;
  }

  function setError(target, columns, message) {
    const element = $(target);
    if (element) element.innerHTML = `<tr><td colspan="${columns}" class="empty">${esc(message)}</td></tr>`;
  }

  function renderHome() {
    $('#homeOnlineCount').textContent = state.online === null ? '—' : String(state.online.length);
    $('#homeLoginCount').textContent = state.logins === null ? '—' : String(state.logins.length);
    $('#homeTotalUsers').textContent = state.totalUsers == null ? '—' : Number(state.totalUsers).toLocaleString();
    $('#homeActivityStatus').textContent = state.online !== null ? 'Connected' : 'Unavailable';
    $('#homeRefreshLabel').textContent = state.lastUpdated
      ? `Updated ${state.lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Waiting for refresh';

    const onlineRows = $('#homeActivityRows');
    if (onlineRows) {
      onlineRows.innerHTML = state.online === null
        ? `<tr><td colspan="5" class="empty">${esc(state.errors.online || 'Presence data unavailable.')}</td></tr>`
        : state.online.length
          ? state.online.map(homeOnlineRow).join('')
          : '<tr><td colspan="5" class="empty">No users are currently connected.</td></tr>';
    }

    const loginRows = $('#homeLoginRows');
    if (loginRows) {
      loginRows.innerHTML = state.logins === null
        ? `<tr><td colspan="3" class="empty">${esc(state.errors.logins || 'Login history unavailable.')}</td></tr>`
        : state.logins.length
          ? state.logins.map(loginRow).join('')
          : '<tr><td colspan="3" class="empty">No login records found.</td></tr>';
    }
    const updated = $('#homeLoginUpdated');
    if (updated) updated.textContent = state.lastUpdated ? `Updated ${dateTime(state.lastUpdated)}` : '—';
  }

  function renderPresence() {
    const query = ($('#presenceSearch')?.value || '').trim().toLowerCase();
    const filtered = (state.online || []).filter(user => {
      const haystack = [user.user_name, user.username, user.real_name, user.role, activityText(user)]
        .join(' ').toLowerCase();
      return haystack.includes(query);
    });

    $('#presenceOnlineCount').textContent = state.online === null ? '—' : String(state.online.length);
    $('#presenceNavCount').textContent = state.online === null ? '—' : String(state.online.length);

    const knownSocketCounts = (state.online || [])
      .map(user => user.socketCount ?? user.socket_count ?? (Array.isArray(user.sockets) ? user.sockets.length : null))
      .filter(value => value !== null && value !== undefined && Number.isFinite(Number(value)))
      .map(Number);

    $('#presenceSocketCount').textContent = knownSocketCounts.length
      ? String(knownSocketCounts.reduce((sum, count) => sum + count, 0))
      : '—';
    $('#presenceSocketNote').textContent = knownSocketCounts.length
      ? 'Connection count exposed by presence data'
      : 'Raw socket count is not exposed by the current presence manager';
    $('#presenceUpdatedAt').textContent = state.lastUpdated
      ? state.lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '—';
    $('#presenceConnectionStatus').textContent = state.lastUpdated ? `Refreshes every ${REFRESH_MS / 1000}s` : 'Waiting for server';

    const rows = $('#presenceRows');
    if (rows) {
      rows.innerHTML = state.online === null
        ? `<tr><td colspan="6" class="empty">${esc(state.errors.online || 'Presence data unavailable.')}</td></tr>`
        : filtered.length
          ? filtered.map(presenceRow).join('')
          : `<tr><td colspan="6" class="empty">${state.online.length ? 'No matching users.' : 'No users are currently connected.'}</td></tr>`;
    }
  }

  async function refreshPresence() {
    if (state.loading) return;
    state.loading = true;

    const results = await Promise.allSettled([
      getJson('/api/admin/presence/online'),
      getJson('/api/admin/presence/logins?limit=15'),
      getJson('/api/admin/users?limit=1&page=1')
    ]);

    const [onlineResult, loginResult, usersResult] = results;
    state.errors = {};

    if (onlineResult.status === 'fulfilled') {
      state.online = Array.isArray(onlineResult.value.online) ? onlineResult.value.online : [];
      window.adminPresenceUsers = state.online;
      document.dispatchEvent(new CustomEvent('admin:presence-updated'));
    } else {
      state.online = null;
      state.errors.online = onlineResult.reason?.message || 'Presence request failed.';
    }

    if (loginResult.status === 'fulfilled') {
      state.logins = Array.isArray(loginResult.value.logins) ? loginResult.value.logins : [];
    } else {
      state.logins = null;
      state.errors.logins = loginResult.reason?.message || 'Login history request failed.';
    }

    if (usersResult.status === 'fulfilled') {
      state.totalUsers = usersResult.value.pagination?.total ?? null;
    } else {
      state.totalUsers = null;
      state.errors.users = usersResult.reason?.message || 'User count request failed.';
    }

    state.lastUpdated = results.some(result => result.status === 'fulfilled') ? new Date() : null;
    renderHome();
    renderPresence();

    const status = $('#presenceConnectionStatus');
    if (status) {
      status.textContent = state.online !== null
        ? `Refreshes every ${REFRESH_MS / 1000}s`
        : 'Presence API unavailable';
    }
    $('#homeRefreshLabel').textContent = state.lastUpdated
      ? `Updated ${state.lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Refresh failed';

    state.loading = false;
  }

  window.loadAdminHome = refreshPresence;
  window.loadAdminPresence = refreshPresence;
  window.adminPresenceUsers = state.online;

  $('#refreshHomeBtn')?.addEventListener('click', refreshPresence);
  $('#refreshPresenceBtn')?.addEventListener('click', refreshPresence);
  $('#presenceSearch')?.addEventListener('input', renderPresence);

  document.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement && event.target.closest('.avatar-user')) {
      event.target.hidden = true;
    }
  }, true);

  function startPolling() {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      if (!document.hidden) refreshPresence();
    }, REFRESH_MS);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshPresence();
  });

  refreshPresence();
  startPolling();
})();
