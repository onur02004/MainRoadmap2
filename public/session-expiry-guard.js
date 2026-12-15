/* Central JWT expiry monitor.
 * Only the dedicated profile endpoint is used to validate the session.
 * A 401 from an admin/game endpoint is NOT treated as logout because it may
 * represent a permission-specific response. Network errors are ignored.
 */
(() => {
  if (window.__mainRoadmapSessionGuardInstalled) return;
  window.__mainRoadmapSessionGuardInstalled = true;

  const LOGIN_PATH = '/login';
  const PROFILE_URL = '/api/users/profile';
  const CHECK_INTERVAL = 45_000;
  let checking = false;
  let redirected = false;

  async function checkSession() {
    if (checking || redirected) return;
    if (window.location.pathname === LOGIN_PATH || window.location.pathname.endsWith('/login.html')) return;

    const token = localStorage.getItem('token');
    if (!token) return;

    checking = true;
    try {
      const response = await fetch(PROFILE_URL, {
        method: 'GET',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store'
      });

      // The profile endpoint is the canonical authentication check.
      // Do not react to 401s from unrelated endpoints (e.g. admin permissions).
      if (response.status === 401) {
        redirected = true;
        localStorage.removeItem('token');
        const next = encodeURIComponent(
          window.location.pathname + window.location.search + window.location.hash
        );
        window.location.replace(`${LOGIN_PATH}?reason=session-expired&next=${next}`);
      }
    } catch {
      // Offline/server errors are not proof that the JWT expired.
    } finally {
      checking = false;
    }
  }

  window.addEventListener('load', () => {
    checkSession();
    window.setInterval(checkSession, CHECK_INTERVAL);
  }, { once: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSession();
  });
})();
