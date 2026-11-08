// Security middleware: HTTP headers (helmet/CSP), login rate limiting, a lightweight
// math captcha after repeated failures, and a double-submit CSRF guard.
import crypto from 'node:crypto';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { hmac } from './auth.js';

// ---- Security headers (helmet + Content-Security-Policy) -----------------------------
// The CSP allows the app's own assets, Google Fonts, and Google Identity Services (GSI)
// for "Sign in with Google". The no-flash theme script lives in /theme-init.js (an external
// file served from 'self') so we don't need 'unsafe-inline' for scripts.
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'", 'https://accounts.google.com/gsi/client'],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com/gsi/style'],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:'],
      'connect-src': ["'self'", 'https://accounts.google.com'],
      'frame-src': ["'self'", 'https://accounts.google.com'],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      // Don't force http→https on localhost during development.
      'upgrade-insecure-requests': null,
    },
  },
  // GSI renders in a cross-origin iframe; COEP would block it.
  crossOriginEmbedderPolicy: false,
  // "Sign in with Google" uses a popup that posts the credential back to this window.
  // Helmet's default COOP (same-origin) severs that opener link and the popup hangs blank,
  // so allow popups to keep their opener while keeping the rest of the isolation.
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
});

// ---- Rate limiting -------------------------------------------------------------------
const limiterOptions = {
  windowMs: 15 * 60 * 1000,
  standardHeaders: true,
  legacyHeaders: false,
};

// Volumetric brute-force guard on the login endpoint (per IP).
export const loginLimiter = rateLimit({
  ...limiterOptions,
  limit: 30,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
});

// A looser limit for the other unauthenticated auth endpoints.
export const authLimiter = rateLimit({
  ...limiterOptions,
  limit: 60,
  message: { error: 'Too many requests. Please wait a few minutes and try again.' },
});

// ---- Failed-attempt tracking (drives the captcha) ------------------------------------
// After 3 failed passwords for an IP+email pair, the next sign-in must also solve a captcha.
const FAIL_WINDOW = 15 * 60 * 1000;
const CAPTCHA_AFTER = 3;
const attempts = new Map(); // key -> { count, at }

export function attemptKey(req, email) {
  return `${req.ip}|${String(email || '').toLowerCase()}`;
}

function liveEntry(key) {
  const e = attempts.get(key);
  if (!e) return null;
  if (Date.now() - e.at > FAIL_WINDOW) { attempts.delete(key); return null; }
  return e;
}

export function captchaRequired(req, email) {
  const e = liveEntry(attemptKey(req, email));
  return !!e && e.count >= CAPTCHA_AFTER;
}

export function recordFailure(req, email) {
  // Opportunistic cleanup so the map can't grow without bound.
  if (attempts.size > 5000) {
    for (const [k] of attempts) if (!liveEntry(k)) attempts.delete(k);
  }
  const key = attemptKey(req, email);
  const e = liveEntry(key);
  if (e) { e.count += 1; e.at = Date.now(); } else attempts.set(key, { count: 1, at: Date.now() });
}

export function clearFailures(req, email) {
  attempts.delete(attemptKey(req, email));
}

// ---- Captcha (stateless, HMAC-signed math challenge) ---------------------------------
export function makeCaptcha() {
  const a = 1 + Math.floor(Math.random() * 9);
  const b = 1 + Math.floor(Math.random() * 9);
  const exp = Date.now() + 5 * 60 * 1000;
  const payload = `${a + b}.${exp}.${crypto.randomBytes(6).toString('hex')}`;
  return { question: `What is ${a} + ${b}?`, token: `${payload}.${hmac(payload)}` };
}

export function verifyCaptcha(token, answer) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 4) return false;
  const [ans, exp, nonce, sig] = parts;
  const expected = hmac(`${ans}.${exp}.${nonce}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false; // tampered
  if (Date.now() > Number(exp)) return false; // expired
  return String(answer ?? '').trim() === ans;
}
