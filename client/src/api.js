// The session now lives in an httpOnly cookie the browser sends automatically, so there is no
// token for JavaScript to read or store. State-changing requests carry a CSRF token that the
// server set as a readable cookie at login (double-submit cookie pattern).
const CSRF_COOKIE = 'classpulse_csrf';

const readCookie = (name) =>
  document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1] ?? '';

// Free hosting (e.g. Render's free tier) spins the server down after idle; the next request wakes
// it, which takes ~50s and meanwhile the platform's proxy answers 502/503/504 (or the connection
// fails outright). Those are transient "server is waking up" signals, not real errors — so we retry
// them for a short while instead of surfacing a scary "Request failed (502)". Any real response
// (2xx, or a 4xx/500 the app itself returns) is handled immediately and unchanged.
const WAKEUP_STATUSES = new Set([502, 503, 504]);
// Delays between retries (ms) — grows then holds at 10s; totals ~90s, enough to cover a cold start.
const WAKEUP_RETRY_DELAYS = [2000, 3000, 5000, 8000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Let the UI show/hide a "waking up the server" banner (see ColdStartBanner). Purely cosmetic.
function announceWakeup(active) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('api:waking', { detail: { active } }));
  }
}

/** Fetch wrapper for the JSON API. Throws Error(message) on non-2xx (with err.data for extra fields). */
export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (!['GET', 'HEAD'].includes(method)) {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers['x-csrf-token'] = csrf;
  }

  const options = {
    method,
    headers,
    credentials: 'same-origin', // send/receive the auth cookie
    body: body === undefined ? undefined : JSON.stringify(body),
  };

  let announcedWakeup = false;
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(`/api${path}`, options);
    } catch (networkError) {
      // Connection failed (server unreachable while waking). Retry, then give up.
      if (attempt < WAKEUP_RETRY_DELAYS.length) {
        if (!announcedWakeup) { announcedWakeup = true; announceWakeup(true); }
        await sleep(WAKEUP_RETRY_DELAYS[attempt]);
        continue;
      }
      if (announcedWakeup) announceWakeup(false);
      throw networkError;
    }

    // Platform proxy says the instance is still waking — wait and try again.
    if (WAKEUP_STATUSES.has(res.status) && attempt < WAKEUP_RETRY_DELAYS.length) {
      if (!announcedWakeup) { announcedWakeup = true; announceWakeup(true); }
      await sleep(WAKEUP_RETRY_DELAYS[attempt]);
      continue;
    }
    if (announcedWakeup) announceWakeup(false);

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
}
