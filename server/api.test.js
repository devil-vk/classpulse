// Integration tests for the HTTP API. Spins up the real Express server as a subprocess against
// a throwaway SQLite database (DB_PATH in a temp dir), so the live data/classpulse.db is never
// touched. Run with `npm test`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const PORT = 4788;
const BASE = `http://localhost:${PORT}`;
const dbPath = path.join(os.tmpdir(), `classpulse-api-${process.pid}-${Date.now()}.db`);
let srv;

before(async () => {
  srv = spawn('node', ['server/index.js'], {
    cwd: path.join(import.meta.dirname, '..'),
    env: {
      ...process.env,
      PORT: String(PORT),
      DB_PATH: dbPath,
      JWT_SECRET: 'test-secret',
      ALLOWED_EMAIL_DOMAINS: 'iith.ac.in',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start in time')), 10000);
    srv.stdout.on('data', (d) => { if (String(d).includes('listening')) { clearTimeout(timer); resolve(); } });
    srv.stderr.on('data', (d) => process.stderr.write(d));
    srv.on('exit', (code) => { clearTimeout(timer); reject(new Error(`server exited early (${code})`)); });
  });
});

after(() => {
  srv?.kill();
  for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) { try { fs.rmSync(f, { force: true }); } catch { /* ignore */ } }
});

// --- tiny cookie jar so we can carry the session + CSRF token between requests ---
function readCookies(res, jar = {}) {
  for (const c of res.headers.getSetCookie()) {
    const [kv] = c.split(';');
    const i = kv.indexOf('=');
    jar[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return jar;
}
const cookieHeader = (jar) => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');

test('GET /api/health reports ok', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.db, true);
});

test('register rejects a non-institute email', async () => {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'X', email: 'x@gmail.com', password: 'secret1' }),
  });
  assert.equal(res.status, 400);
});

const jar = {};

test('register with an institute email succeeds and sets session cookies', async () => {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Dr Test', email: 'prof@iith.ac.in', password: 'secret1' }),
  });
  assert.equal(res.status, 201);
  readCookies(res, jar);
  assert.ok(jar.classpulse_token, 'auth cookie set');
  assert.ok(jar.classpulse_csrf, 'csrf cookie set');
});

test('duplicate registration is rejected', async () => {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Dr Test', email: 'prof@iith.ac.in', password: 'secret1' }),
  });
  assert.equal(res.status, 409);
});

test('authenticated GET /api/courses returns an empty list for a new account', async () => {
  const res = await fetch(`${BASE}/api/courses`, { headers: { cookie: cookieHeader(jar) } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), []);
});

test('a state-changing request without the CSRF header is rejected', async () => {
  const res = await fetch(`${BASE}/api/courses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: cookieHeader(jar) },
    body: JSON.stringify({ code: 'CS101', name: 'Intro' }),
  });
  assert.equal(res.status, 403);
});

test('creating a course works with a valid CSRF token', async () => {
  const res = await fetch(`${BASE}/api/courses`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: cookieHeader(jar), 'x-csrf-token': jar.classpulse_csrf },
    body: JSON.stringify({ code: 'CS101', name: 'Intro to CS' }),
  });
  assert.equal(res.status, 201);
  const course = await res.json();
  assert.equal(course.code, 'CS101');
});

test('login with the wrong password is rejected', async () => {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'prof@iith.ac.in', password: 'wrongpass' }),
  });
  assert.equal(res.status, 401);
});

test('login with the correct password succeeds', async () => {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'prof@iith.ac.in', password: 'secret1' }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.professor.email, 'prof@iith.ac.in');
});
