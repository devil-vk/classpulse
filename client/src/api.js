// The session now lives in an httpOnly cookie the browser sends automatically, so there is no
// token for JavaScript to read or store. State-changing requests carry a CSRF token that the
// server set as a readable cookie at login (double-submit cookie pattern).
const CSRF_COOKIE = 'classpulse_csrf';

const readCookie = (name) =>
  document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1] ?? '';

/** Fetch wrapper for the JSON API. Throws Error(message) on non-2xx (with err.data for extra fields). */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (!['GET', 'HEAD'].includes(method)) {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers['x-csrf-token'] = csrf;
  }

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    credentials: 'same-origin', // send/receive the auth cookie
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  // A 401 on anything other than the initial session probe means the session ended.
  if (res.status === 401 && path !== '/auth/me' && path !== '/auth/login') {
    window.dispatchEvent(new Event('auth:logout'));
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `Request failed (${res.status})`);
    err.data = data; // e.g. { captchaRequired: true }
    throw err;
  }
  return data;
}
