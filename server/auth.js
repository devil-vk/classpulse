import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { db, DATA_DIR } from './db.js';
import { HttpError } from './http.js';

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[ClassPulse] JWT_SECRET is not set. Falling back to a generated secret in data/.jwt-secret. '
      + 'On a host without a persistent disk this is regenerated on every restart and will sign everyone '
      + 'out — set JWT_SECRET to a long random string in production.',
    );
  }
  const file = path.join(DATA_DIR, '.jwt-secret');
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

const SECRET = loadSecret();

// Keyed hash used for signing stateless tokens (e.g. the captcha challenge).
export function hmac(value) {
  return crypto.createHmac('sha256', SECRET).update(String(value)).digest('hex');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [saltHex, hashHex] = stored.split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

export function signToken(professor) {
  return jwt.sign({ sub: String(professor.id) }, SECRET, { expiresIn: '7d' });
}

export function publicProfessor(p) {
  return { id: p.id, name: p.name, email: p.email, created_at: p.created_at };
}

// ---- Auth cookies (httpOnly JWT + readable CSRF token) -------------------------------
export const TOKEN_COOKIE = 'classpulse_token';
export const CSRF_COOKIE = 'classpulse_csrf';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Secure cookies in production (over HTTPS); override with COOKIE_SECURE=1/0.
const secureCookies = process.env.COOKIE_SECURE != null
  ? process.env.COOKIE_SECURE === '1'
  : process.env.NODE_ENV === 'production';

function cookieBase() {
  return { sameSite: 'lax', secure: secureCookies, path: '/', maxAge: WEEK_MS };
}

/** Issue the auth session: an httpOnly JWT the browser can't read, plus a CSRF token it can. */
export function setAuthCookies(res, professor) {
  res.cookie(TOKEN_COOKIE, signToken(professor), { ...cookieBase(), httpOnly: true });
  res.cookie(CSRF_COOKIE, crypto.randomBytes(24).toString('hex'), { ...cookieBase(), httpOnly: false });
}

export function clearAuthCookies(res) {
  const opts = { sameSite: 'lax', secure: secureCookies, path: '/' };
  res.clearCookie(TOKEN_COOKIE, { ...opts, httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { ...opts, httpOnly: false });
}

/**
 * Double-submit CSRF check for state-changing requests: the CSRF cookie (set at login) must
 * match the X-CSRF-Token header the client echoes back. Safe methods are skipped.
 */
export function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get('x-csrf-token');
  if (!cookie || !header || cookie !== header) {
    return next(new HttpError(403, 'Invalid or missing CSRF token — please reload and try again'));
  }
  next();
}

export function requireAuth(req, res, next) {
  // Prefer the httpOnly cookie; fall back to a Bearer header (useful for API tests/tools).
  const header = req.get('authorization') ?? '';
  const token = req.cookies?.[TOKEN_COOKIE] ?? (header.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) return next(new HttpError(401, 'Please sign in'));
  try {
    const { sub } = jwt.verify(token, SECRET);
    const professor = db.prepare('SELECT id, name, email, created_at FROM professors WHERE id = ?').get(Number(sub));
    if (!professor) return next(new HttpError(401, 'Account no longer exists'));
    req.professor = professor;
    next();
  } catch {
    next(new HttpError(401, 'Session expired, please sign in again'));
  }
}
