
/* Central session monitor.
 * The real JWT is stored in an HttpOnly cookie.
 * Never send the cookie-session compatibility marker as a Bearer token.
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

    if (
      window.location.pathname === LOGIN_PATH ||
      window.location.pathname.endsWith('/login.html')
    ) return;

    checking = true;

    try {
      const response = await fetch(PROFILE_URL, {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store'
      });

      if (response.status === 401) {
        redirected = true;
        localStorage.removeItem('token');

        const next = encodeURIComponent(
          window.location.pathname +
          window.location.search +
          window.location.hash
        );

        window.location.replace(
          `${LOGIN_PATH}?reason=session-expired&next=${next}`
        );
      }
    } catch (error) {
      console.warn('[SessionGuard] Session check failed:', error);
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
