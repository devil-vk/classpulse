import './load-env.js'; // must be first, so other modules see .env values
import express from 'express';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import { db } from './db.js';
import { requireAuth, requireCsrf } from './auth.js';
import { securityHeaders } from './security.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';

const app = express();
const PORT = Number(process.env.PORT ?? 4000);

// Trust the first proxy (so req.ip, Secure cookies and rate limiting work behind nginx/Caddy/a load balancer).
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));

// Liveness/readiness probe for load balancers and uptime monitors (no auth; also pings the DB).
app.get('/api/health', (req, res) => {
  let dbOk = false;
  try { db.prepare('SELECT 1').get(); dbOk = true; } catch { dbOk = false; }
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    db: dbOk,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
// Authenticated API: verify the session, then enforce CSRF on any state-changing request.
app.use('/api/courses', requireAuth, requireCsrf, courseRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// In production (`npm run build && npm start`) the API also serves the built frontend.
const dist = path.join(import.meta.dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  const assetsDir = path.join(dist, 'assets');
  app.use(express.static(dist, {
    setHeaders: (res, filePath) => {
      // Vite fingerprints everything under /assets with a content hash, so those files never
      // change under a given name — cache them for a year so repeat visits load instantly.
      // Everything else (notably index.html) must stay fresh so a new deploy is picked up.
      if (filePath.startsWith(assetsDir)) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
  // SPA fallback — always serve the latest index.html, never cache it.
  app.get('/{*path}', (req, res) =>
    res.sendFile(path.join(dist, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }));
}

app.use((err, req, res, next) => {
  const status = err.status ?? (err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : err.message });
});

// Serve over HTTPS when TLS certs are provided (recommended for any real deployment);
// otherwise plain HTTP (fine for local dev or when a reverse proxy terminates TLS).
const keyPath = process.env.SSL_KEY_PATH;
const certPath = process.env.SSL_CERT_PATH;
if (keyPath && certPath) {
  const creds = { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  https.createServer(creds, app).listen(PORT, () => console.log(`ClassPulse API (HTTPS) listening on https://localhost:${PORT}`));
  // Optionally redirect plain HTTP to HTTPS.
  const redirectPort = Number(process.env.HTTP_REDIRECT_PORT ?? 0);
  if (redirectPort) {
    http.createServer((req, res) => {
      res.writeHead(301, { Location: `https://${req.headers.host?.split(':')[0] ?? 'localhost'}:${PORT}${req.url}` });
      res.end();
    }).listen(redirectPort, () => console.log(`Redirecting HTTP :${redirectPort} → HTTPS :${PORT}`));
  }
} else {
  app.listen(PORT, () => console.log(`ClassPulse API listening on http://localhost:${PORT}`));
}
