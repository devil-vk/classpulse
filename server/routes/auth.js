import { Router } from 'express';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { db } from '../db.js';
import { HttpError, badRequest, text } from '../http.js';
import {
  hashPassword, verifyPassword, publicProfessor, requireAuth, requireCsrf,
  setAuthCookies, clearAuthCookies,
} from '../auth.js';
import {
  loginLimiter, authLimiter, captchaRequired, recordFailure, clearFailures,
  makeCaptcha, verifyCaptcha,
} from '../security.js';
import { audit } from '../audit.js';

const router = Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Registration / Google sign-in is restricted to these institute domains (comma-separated env).
const ALLOWED_DOMAINS = (process.env.ALLOWED_EMAIL_DOMAINS ?? 'iith.ac.in')
  .split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
const PRIMARY_DOMAIN = ALLOWED_DOMAINS[0];
const emailAllowed = (email) => ALLOWED_DOMAINS.some((d) => email.endsWith(`@${d}`));
const domainMessage = `Only ${ALLOWED_DOMAINS.map((d) => `@${d}`).join(' / ')} email addresses are allowed`;

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

function readName(body) {
  const name = text(body?.name);
  if (!name) throw badRequest('Please enter your name');
  if (name.length > 100) throw badRequest('Name is too long');
  return name;
}

router.post('/register', authLimiter, (req, res) => {
  const name = readName(req.body);
  const email = text(req.body?.email).toLowerCase();
  const password = String(req.body?.password ?? '');

  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address');
  if (!emailAllowed(email)) throw badRequest(domainMessage);
  if (password.length < 6) throw badRequest('Password must be at least 6 characters');
  if (db.prepare('SELECT 1 FROM professors WHERE email = ?').get(email)) {
    throw new HttpError(409, 'An account with this email already exists');
  }

  const { lastInsertRowid } = db
    .prepare('INSERT INTO professors (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, hashPassword(password));
  const professor = db.prepare('SELECT * FROM professors WHERE id = ?').get(Number(lastInsertRowid));
  setAuthCookies(res, professor);
  audit(req, 'register', { professorId: professor.id, email: professor.email });
  res.status(201).json({ professor: publicProfessor(professor) });
});

// A math captcha the client must solve once a sign-in has failed repeatedly.
router.get('/captcha', authLimiter, (req, res) => res.json(makeCaptcha()));

router.post('/login', loginLimiter, (req, res) => {
  const email = text(req.body?.email).toLowerCase();
  const password = String(req.body?.password ?? '');

  // After 3 failed passwords, require a solved captcha before even checking the password.
  if (captchaRequired(req, email)) {
    const c = req.body?.captcha ?? {};
    if (!verifyCaptcha(c.token, c.answer)) {
      return res.status(400).json({ error: 'Please solve the captcha to continue', captchaRequired: true });
    }
  }

  const professor = db.prepare('SELECT * FROM professors WHERE email = ?').get(email);
  if (!professor || !verifyPassword(password, professor.password_hash)) {
    recordFailure(req, email);
    audit(req, 'login_failed', { email, detail: 'bad credentials' });
    return res.status(401).json({ error: 'Incorrect email or password', captchaRequired: captchaRequired(req, email) });
  }

  clearFailures(req, email);
  setAuthCookies(res, professor);
  audit(req, 'login', { professorId: professor.id, email: professor.email });
  res.json({ professor: publicProfessor(professor) });
});

// Sign in with Google, limited to the institute domain. Requires GOOGLE_CLIENT_ID to be configured.
router.post('/google', authLimiter, async (req, res) => {
  // Respond directly (not via thrown HttpError) so the config message reaches the client
  // instead of being masked as a generic 5xx error.
  if (!googleClient) return res.status(503).json({ error: 'Google sign-in is not configured on this server' });
  const credential = String(req.body?.credential ?? '');
  if (!credential) throw badRequest('Missing Google credential');

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'Could not verify your Google sign-in');
  }

  const email = String(payload?.email ?? '').toLowerCase();
  if (!email || !payload.email_verified) throw badRequest('Your Google email is not verified');
  if (!emailAllowed(email) && payload.hd !== PRIMARY_DOMAIN) throw new HttpError(403, domainMessage);

  let professor = db.prepare('SELECT * FROM professors WHERE email = ?').get(email);
  if (!professor) {
    const name = text(payload.name) || email.split('@')[0];
    const randomHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const id = Number(
      db.prepare('INSERT INTO professors (name, email, password_hash) VALUES (?, ?, ?)')
        .run(name, email, randomHash).lastInsertRowid,
    );
    professor = db.prepare('SELECT * FROM professors WHERE id = ?').get(id);
  }
  setAuthCookies(res, professor);
  audit(req, 'login_google', { professorId: professor.id, email: professor.email });
  res.json({ professor: publicProfessor(professor) });
});

router.post('/logout', (req, res) => {
  clearAuthCookies(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json(req.professor));

/**
 * Edit profile. Only the display name can change; the email is the sign-in identity and is
 * locked server-side (the disabled field in the UI is just a hint, this is the real check).
 */
router.patch('/me', requireAuth, requireCsrf, (req, res) => {
  if (req.body?.email !== undefined && text(req.body.email).toLowerCase() !== req.professor.email.toLowerCase()) {
    throw badRequest('Your sign-in email cannot be changed');
  }
  const name = readName(req.body);
  db.prepare('UPDATE professors SET name = ? WHERE id = ?').run(name, req.professor.id);
  res.json({ ...req.professor, name });
});

router.post('/change-password', requireAuth, requireCsrf, (req, res) => {
  const current = String(req.body?.currentPassword ?? '');
  const next = String(req.body?.newPassword ?? '');
  const prof = db.prepare('SELECT * FROM professors WHERE id = ?').get(req.professor.id);
  if (!verifyPassword(current, prof.password_hash)) throw badRequest('Your current password is incorrect');
  if (next.length < 6) throw badRequest('New password must be at least 6 characters');
  if (next === current) throw badRequest('New password must be different from the current one');
  db.prepare('UPDATE professors SET password_hash = ? WHERE id = ?').run(hashPassword(next), prof.id);
  setAuthCookies(res, prof); // refresh the session so the user stays signed in
  audit(req, 'change_password', { professorId: prof.id, email: prof.email });
  res.json({ ok: true });
});

export default router;
