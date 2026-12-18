# ClassPulse: Professor Portal

A web app where professors manage their courses, keep a spreadsheet of student marks, and run in-class
viva checks. Each session it picks 10% of the class: the weakest performers first, then the rest in
round-robin order.

See [`PERFORMED_TASKS.md`](PERFORMED_TASKS.md) for a task-by-task log of what was built (what / how / why).

## Features

| Area | What it does |
| --- | --- |
| **Login** | Professor sign-in and registration. Passwords are hashed with scrypt; the session is a **signed, httpOnly cookie** (not readable by JavaScript) with **CSRF protection**. Registration is **restricted to the institute `@iith.ac.in` domain**. |
| **Sign in with Google** | Optional "Sign in with Google" button, limited to `@iith.ac.in` Google accounts (enabled by configuring a Google client ID — see *Running it*). The Google script is fetched early and the connection is pre-warmed, with a skeleton placeholder, so the button renders promptly with no empty gap. |
| **Login protection** | The login endpoint is **rate-limited**, and after **3 wrong passwords** a **captcha** must be solved before trying again. |
| **Change password** | A **Change password** form on the profile page (verifies the current password; the user stays signed in afterwards). |
| **Dark / light mode** | A sun/moon slider in the header (and on the login page) switches the whole app between light and dark themes. The choice is remembered across visits; first-time visitors follow their system preference. |
| **Profile** | Click your name (top-right) for a menu with My profile, Edit profile and Sign out. The profile page shows your account details and teaching stats. You can change your **name**; your sign-in **email is locked**, and the server enforces this too. |
| **Courses** | Lists the courses the professor teaches. You can add a course or delete one. Deleting takes **two confirmations**: "Do you really want to delete?" and then typing the course code. |
| **Dashboard** (tab 1) | Shows stats (students, assessments, class average, viva accuracy, students below 40%), the score distribution, per-assessment averages, and the **viva picks** for the current class. |
| **Student Data** (tab 2) | A spreadsheet of roll no, name, and one column per assignment (each with a name and max score). It is **read-only until you click Edit**. Edit mode lets you change any cell, add/rename/delete columns and students, paste blocks straight from Excel or Google Sheets, and **import a roster from an Excel/CSV file**. Nothing is stored until you click **Save**. Includes sorting, search, a **formula-injection-safe CSV export** and class averages. |
| **Viva History** (tab 3) | Every class session with who was picked and their ✓ / ✗, plus each student's viva record. |
| **Settings** (tab 4) | Edit course details and the **viva weight** (how much ✓ / ✗ answers count in the overall score). |

## Security

The app is hardened against the common web risks for a portal that holds student marks:

- **HTTP security headers** via [`helmet`](https://helmetjs.github.io/), including a **Content-Security-Policy** that only allows the app's own assets, Google Fonts and Google Identity Services. (The Cross-Origin-Opener-Policy is set to `same-origin-allow-popups` so the Google sign-in popup can return its token.)
- **Sessions in an httpOnly cookie** instead of `localStorage`, so a cross-site script can't read the token. State-changing requests carry a **double-submit CSRF token** (`X-CSRF-Token` header must match the CSRF cookie).
- **Login rate limiting** + a **captcha after 3 failed passwords** (per IP + email) to slow brute-force attempts.
- **Domain-restricted registration / Google sign-in** (`@iith.ac.in`).
- **No SQL injection**: every query uses parameterised statements (`?` placeholders) — including the Excel roster import, which is parsed in the browser and saved through the same validated endpoint.
- **CSV formula-injection protection**: exported cells starting with `= + - @` (or a tab/CR) are escaped so they can't run as spreadsheet formulas.
- **Audit log**: sensitive actions (logins and failures, registration, Google sign-in, password changes, course create/delete, sheet saves) are recorded in an append-only `audit_log` table. Logging is best-effort and never blocks the action it records.
- **HTTPS-ready**: the server can serve TLS directly, or sit behind a TLS-terminating reverse proxy; cookies are marked `Secure` in production.

## How students are picked for viva

For a class of *n* students, each class session picks `max(1, round(10% × n))` students:

1. **Needs attention (≈5%)**: half the picks (rounded up) go to the students with the **lowest overall score**.
2. **Round robin (≈5%)**: the remaining picks go through the rest of the class in roll-number order. Each session
   carries on from where the last one stopped and skips anyone already picked in step 1, so over time every
   student gets asked.
3. **When no marks or viva results exist yet**, every pick is round robin.

**Overall score** = `(100 − w)% × marks% + w% × viva accuracy`, where `w` is the course's viva weight (default 30).
- marks% = marks obtained ÷ max score, counting only the assessments that have a mark entered (a blank cell means "not graded yet"; enter `0` for a missed submission).
- viva accuracy = ✓ answers ÷ questions asked, across all sessions.
- If a student has only marks or only viva results, that one is used on its own.

During the lecture the professor taps a picked student and a card appears with their name, roll number, and ✓ / ✗ buttons.
The answer is saved immediately and feeds into the overall score, which decides who counts as "needs attention" next time.
Click **New class session** at the start of each lecture to get a fresh set of picks. The algorithm is in [`server/selection.js`](server/selection.js).

## Tech stack

- **Frontend:** React 19, React Router 7, Vite. Plain CSS with light and dark themes, switchable with a header toggle (persisted in `localStorage`, driven by `<html data-theme>`). Excel/CSV parsing via [SheetJS (`xlsx`)](https://sheetjs.com/), loaded as a lazy chunk.
- **Backend:** Node.js + Express 5, with `helmet` (security headers/CSP), `express-rate-limit`, `cookie-parser` and `google-auth-library` (Google ID-token verification).
- **Auth:** scrypt password hashing + JWT carried in an httpOnly cookie, double-submit CSRF token.
- **Database:** SQLite through Node's built-in `node:sqlite` (no native modules to compile). The file is `data/classpulse.db`.

Requires **Node.js 22.13 or newer**.

## Running it

```bash
npm install
npm run dev        # ONE command: starts both the API (:4000) and the web app, with hot reload
```

Then open **http://localhost:5173** — the Vite dev server proxies `/api` to the backend on port 4000.

Sign up from the **Register** tab with an `@iith.ac.in` email, or sign in with an existing account.
(`npm run seed` can create a throwaway demo professor `demo@classpulse.edu` / `demo1234` with two sample
courses — handy for a quick look, though normal self-registration is restricted to `@iith.ac.in`.)

> **Port already in use?** If a previous server is still running, a start can fail or restart in a loop.
> Clear any stray server with `pkill -f "server/index.js"`, then start again.

### Testing, linting and CI

```bash
npm test           # run the test suite (Node's built-in test runner)
npm run lint       # ESLint over server + client
```

`npm test` runs 18 tests: unit tests for the viva-selection algorithm (`server/selection.test.js`)
and API integration tests that boot the server against a throwaway temp database
(`server/api.test.js`) — the real `data/classpulse.db` is never touched. A GitHub Actions workflow
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs lint → test → build (plus `npm audit`)
on every push/PR, and [Dependabot](.github/dependabot.yml) proposes weekly dependency updates.

A health endpoint is available for load balancers / uptime monitors:

```bash
curl http://localhost:4000/api/health
```

The full HTTP API is documented in [`docs/openapi.yaml`](docs/openapi.yaml) (OpenAPI 3.0 — open it in
any Swagger/Redoc viewer).

### Backups

```bash
npm run db:backup   # consistent, timestamped snapshot into data/backups/ (keeps the latest 10)
```

Uses SQLite's `VACUUM INTO`, so the snapshot is safe to take while the app is running. Schedule it
with cron / Task Scheduler for regular backups (set `BACKUP_KEEP` to change how many are kept).

### Running with Docker

```bash
docker compose up --build   # then open http://localhost:4000
```

A multi-stage [`Dockerfile`](Dockerfile) builds the client and runs the server with production
dependencies only; the SQLite database lives on a named volume so it survives restarts, and the
container reports health via `/api/health`. (Google sign-in client vars are build args — see the
Dockerfile.) This is entirely optional; `npm run dev` / `npm start` are unchanged.

### Deploying to production (free, with persistent data)

See **[`DEPLOY.md`](DEPLOY.md)** for a step-by-step guide to hosting ClassPulse for free on
**Render** with the SQLite database kept safe by **[Litestream](https://litestream.io/)** (continuous
replication to Backblaze B2 object storage, restored on restart). A [`render.yaml`](render.yaml)
Blueprint makes it close to one-click. Litestream only activates when its `LITESTREAM_*` env vars are
set, so local development and `docker compose` are completely unaffected. (Vercel/Netlify are **not**
suitable — they're serverless with no persistent disk for the SQLite file.)

### Configuration (environment variables)

All optional. Put them in a **`.env`** file at the project root (and **`client/.env`** for the `VITE_*`
client vars) — the server loads `.env` automatically at startup via [`server/load-env.js`](server/load-env.js),
and Vite loads `client/.env`. Real environment variables take precedence. See [`.env.example`](.env.example)
and [`client/.env.example`](client/.env.example) for templates.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | Server port. |
| `DB_PATH` | `data/classpulse.db` | SQLite file location. |
| `JWT_SECRET` | random, stored in `data/.jwt-secret` | Token signing secret. |
| `ALLOWED_EMAIL_DOMAINS` | `iith.ac.in` | Comma-separated domains allowed to register / Google-sign-in. |
| `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` | unset | Google OAuth Web client ID (server + client). When unset, the Google button is hidden. |
| `SSL_KEY_PATH` / `SSL_CERT_PATH` | unset | Serve over HTTPS directly (see below). |
| `HTTP_REDIRECT_PORT` | unset | If set with HTTPS, redirect plain HTTP on this port → HTTPS. |
| `COOKIE_SECURE` | on when `NODE_ENV=production` | Force cookies to HTTPS-only (`1`) or off (`0`). |

**Google Sign-In:** create an OAuth 2.0 **Web** client in the Google Cloud Console (APIs & Services → Credentials),
add your app's origin to *Authorized JavaScript origins*, then set `GOOGLE_CLIENT_ID` (server) and
`VITE_GOOGLE_CLIENT_ID` (`client/.env`) to that ID. The server also verifies the account's domain.

### HTTPS for deployment

For any real deployment the app must be served over HTTPS. Two options:

1. **Terminate TLS at a reverse proxy** (nginx, Caddy, a load balancer) and proxy to the Node server. The server
   already trusts the first proxy, so `Secure` cookies and rate limiting work correctly.
2. **Let Node serve TLS directly** — provide `SSL_KEY_PATH` and `SSL_CERT_PATH` (and optionally
   `HTTP_REDIRECT_PORT=80`). Run `NODE_ENV=production SSL_KEY_PATH=… SSL_CERT_PATH=… npm start`.

### Loading test data at scale

`npm run seed:scale` grows the existing `data/classpulse.db` **in place** — the app, schema and real accounts are
untouched — adding **5000 professor accounts** (each with 1–3 courses, 20–45 students, marks and some viva sessions;
≈330k students and ≈780k marks in total, generated in a few seconds).

- All generated professors share one password: e.g. `prof00001@scale.classpulse.edu` / `pulse1234`.
- Generated accounts use a dedicated `@scale.classpulse.edu` domain, so the script is **idempotent**.
- Change the size with `PROF_COUNT=8000 npm run seed:scale` (or the shared password with `SCALE_PASSWORD=...`).

### Removing demo / scale data (keep the DB clean)

```bash
npm run db:clean
```

Backs up the database, then removes the demo account (`demo@classpulse.edu`) and every bulk `@scale.classpulse.edu`
account (foreign keys cascade-clean their courses/students/marks/sessions), and **VACUUM**s the file back down.
Real accounts are left untouched. Idempotent.

Back up the database first if it holds data you care about: `cp data/classpulse.db data/classpulse.backup.db`.

### Production build

A single server on port 4000 serves both the API and the app:

```bash
npm run build
npm start
```

### Logo
The app currently shows the **IIT Hyderabad** emblem. The original **ClassPulse** mark is kept, commented out, in
[`client/src/components/Logo.jsx`](client/src/components/Logo.jsx). To switch, uncomment it and swap the `return` line in `<Logo>`,
then do the same for the favicon in [`client/index.html`](client/index.html).

## Project structure

```
server/
  index.js          Express app: helmet/CSP, cookies, CSRF wiring, /api/health, HTTP/HTTPS, serves client/dist in prod
  load-env.js       loads .env into process.env at startup (imported first)
  security.js       helmet/CSP config, login rate limiting, captcha, failed-attempt tracking
  db.js             SQLite schema (incl. audit_log) + transaction helper
  auth.js           password hashing, JWT, auth cookies, CSRF + requireAuth middleware
  audit.js          best-effort, non-blocking audit logging of sensitive actions
  selection.js      performance scoring + 10% viva selection (attention + round robin)
  selection.test.js unit tests for the selection algorithm (npm test)
  api.test.js       API integration tests against a throwaway DB (npm test)
  seed.js           demo data
  seed-scale.js     bulk test data (npm run seed:scale): 5000 professors + courses/students/marks/vivas
  clean-db.js       npm run db:clean: remove demo + scale data, back up and VACUUM
  backup-db.js      npm run db:backup: consistent timestamped snapshot into data/backups/
  routes/
    auth.js         register/login/logout/me, Google sign-in, captcha, change-password (domain-restricted)
    courses.js      course CRUD; mounts the per-course routes below
    dashboard.js    GET  /courses/:id/dashboard
    sheet.js        GET/PUT /courses/:id/sheet   (the whole sheet saves in one transaction)
    sessions.js     class sessions + ✓/✗ responses
client/
  public/theme-init.js   no-flash theme script (external, so the CSP needs no inline scripts)
  src/
    pages/          Login, Courses, Profile (+ change password), CourseLayout, Dashboard, Sheet (+ Excel import), VivaHistory, Settings
    components/     AppHeader (profile menu + theme toggle), ThemeToggle, GoogleSignIn, Logo, Modal, ConfirmDialog, toasts, course dialogs, icons
    theme.jsx       light/dark theme context (persists the choice, syncs <html data-theme>)
    api.js          fetch wrapper (cookie credentials + CSRF header)
    sheet.js        sheet draft/validation helpers
docs/
  openapi.yaml      OpenAPI 3.0 spec for the whole API
Dockerfile          multi-stage build + run image
docker-compose.yml  one-command containerised run
eslint.config.js    ESLint 9 flat config (server + client)
.github/
  workflows/ci.yml  CI: lint → test → build → audit
  dependabot.yml    weekly dependency update PRs
```

## Data model

`professors` → `courses` → `students`, `assessments` (sheet columns) → `marks`;
`class_sessions` → `session_picks` (who was picked, and why) + `viva_responses` (✓ / ✗).
Deleting a course cascades to all of its data.
