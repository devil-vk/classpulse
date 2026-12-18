# ClassPulse — Performed Tasks

A log of the significant tasks completed on the ClassPulse professor portal, each with a short
explanation of **what** was done, **how** it was done (including the specific tools, APIs and
code-level techniques), and **why**.

> ClassPulse is a web portal that helps a professor run in-class viva (oral) assessment fairly:
> it keeps every student's marks in one sheet and, each lecture, picks 10% of the class to
> question — half the weakest performers, half by rotation — then records whether each answered
> correctly and feeds that result back into the student's score. The product, data model and
> algorithm were designed by the student; Claude (via Claude Code) was used as an implementation
> assistant under the student's direction, with the guide's approval.

_Last updated: 2026-12-18_

---

## 1. Full-stack architecture and tech-stack choice
- **What:** A single React single-page app talking to an Express REST API, with a SQLite database on disk — the whole app runs from one `npm` command, no external services.
- **How:** **Backend** is Express 5 on Node.js (ES modules, `"type": "module"` in `package.json`), with the database driven by Node's **built-in `node:sqlite`** (`DatabaseSync`) — no native add-ons to compile. **Frontend** is React 19 + `react-router` built by **Vite**. In dev, `vite.config.js` sets `server.proxy` so `/api` calls go to Express on `:4000`; in production one Express process serves the built client via `express.static('client/dist')` with an SPA catch-all (`app.get('/{*path}', (req,res) => res.sendFile(index.html))`). `concurrently` runs the API and Vite together under `npm run dev`.
- **Why:** A capstone must be easy to clone, run and review on any machine; avoiding native drivers and cloud services keeps it reproducible.

## 2. Authentication and security
- **What:** Professor registration and login with hashed passwords, token sessions, and strict per-owner data access.
- **How:** Passwords are hashed with **`crypto.scryptSync(password, salt, 64)`** (Node's `node:crypto`) using a per-user 16-byte random salt, stored as `salt:hash` hex and compared with **`crypto.timingSafeEqual`** (constant-time, resists timing attacks). Sessions use the **`jsonwebtoken`** library — `jwt.sign({ sub: id }, SECRET, { expiresIn: '7d' })` and `jwt.verify`. A `requireAuth` Express middleware guards every course route, and **every SQL query is parameterised** (`?` placeholders) and scoped with `WHERE professor_id = ?` so data is isolated on the server, not just hidden in the UI.
- **Why:** Student marks are sensitive, so the app needs real authentication and must isolate each professor's data on the server, not just in the UI.

## 3. Course management with a two-step delete
- **What:** Professors list, add and delete courses; deleting needs two separate confirmations.
- **How:** A React `ConfirmDialog` first asks "Do you really want to delete?" then requires the user to **type the exact course code** (string compared before the request fires). On the server `DELETE FROM courses WHERE id = ?` runs with **`PRAGMA foreign_keys = ON`**, so `ON DELETE CASCADE` on the child tables removes the course's students, assessments, marks and sessions — all inside the `tx()` helper (`BEGIN`/`COMMIT`/`ROLLBACK`).
- **Why:** A course holds a whole semester of data, so an accidental click must never wipe it.

## 4. Excel-like student marks sheet
- **What:** A spreadsheet of students × assignments that is read-only until a global Edit is clicked, after which names, roll numbers and marks are all editable.
- **How:** The sheet is a controlled React draft in component state. View mode offers column sorting (via **`Intl.Collator({ numeric: true })`** so `2` sorts before `10`), a text search filter, computed averages, and **CSV export** (built as a string → `Blob` → `URL.createObjectURL` download). Edit mode lets you add/remove rows and columns and **paste a block from Excel/Sheets** (the paste handler splits the clipboard TSV on `\t` and `\n` into cells); validation runs on every keystroke, and the whole sheet is saved with a single `PUT /api/courses/:id/sheet` committed in **one SQLite transaction**.
- **Why:** Professors already work in spreadsheets, so matching that interaction makes the tool effortless to adopt.

## 5. Viva selection algorithm (the core of the project)
- **What:** Each class session picks 10% of the class — about 5% the weakest performers, about 5% by round robin.
- **How:** A **pure function** `selectStudents(perf, rrCursor)` (no DB access, so it is unit-testable) computes each student's overall score, then uses `Array.prototype.sort` with explicit tie-breakers (score → fewer viva questions → roll order) for the "attention" half, and a modular-arithmetic walk `perf[(start + i) % n]` for the "rotation" half, tracking already-picked students in a `Set`. The round-robin cursor is stored as a **roll number** (not an array index), located with `Intl.Collator` comparison, so adding/removing students doesn't reset the rotation. Pick count is `Math.max(1, Math.round(classSize * 0.10))`.
- **Why:** It guarantees the weakest are reviewed while everyone is eventually asked — fairer than random picking.

## 6. Live viva card and the feedback loop into scores
- **What:** During the live class the professor taps a picked student and marks ✓ or ✗; the answer updates that student's score.
- **How:** Tapping a picked student sends `PUT /api/courses/:id/sessions/:sessionId/responses/:studentId` with `{ correct: boolean }`. The server writes it with a SQLite **UPSERT** (`INSERT ... ON CONFLICT(session_id, student_id) DO UPDATE SET correct = excluded.correct`), converting the JS boolean to `1`/`0` because `node:sqlite` rejects raw booleans. A guard ensures the student was actually picked in that session, and the React card updates immediately; viva accuracy then re-enters `computePerformance` for future "attention" picks.
- **Why:** It closes the loop — the viva becomes graded data that influences who needs help next time.

## 7. Dashboard analytics
- **What:** A per-course dashboard with headline stats, score distribution, per-assessment averages and the current viva picks.
- **How:** One `GET /api/courses/:id/dashboard` endpoint does the aggregation in SQL (`AVG(m.score)`, `COUNT()`, `GROUP BY` over a `LEFT JOIN` of assessments and marks) plus `computePerformance` for the weighted scores; the score distribution is computed by `filter`-ing students into fixed bands. The client fetches it in a `useEffect` on mount, and a banner compares the latest session's `created_at` date to today to warn when picks are stale and offer a fresh session.
- **Why:** It gives the professor an at-a-glance read on class health and the viva list for the lecture in one place.

## 8. Viva history
- **What:** A record of every past session: who was picked, their ✓/✗, and each student's running viva tally.
- **How:** `GET /api/courses/:id/sessions` returns every `class_session` with its picks, built by `sessionPicks()` which **`LEFT JOIN`s `viva_responses`** so un-answered picks come back as `null`. React renders the list with chips (a dot marks "attention" picks) and a per-student viva table; a session is removed with `DELETE /sessions/:sessionId` (cascading to its picks and responses).
- **Why:** Accountability and review — participation can be seen over the whole term, not just the latest class.

## 9. Settings and a configurable viva weight
- **What:** Edit course details and set how much the viva counts toward the overall score, via a slider.
- **How:** An `<input type="range">` (0–100, default 30) with a live preview bar drives `PATCH /api/courses/:id`, where the server validates the value is a whole number in range (`Number.isInteger` + bounds) and the column itself has a `CHECK (viva_weight BETWEEN 0 AND 100)` constraint. The scoring formula `overall = (100−w)% × marks% + w% × viva%` reads this weight; the danger zone reuses the two-step delete.
- **Why:** Different professors value oral participation differently, so an adjustable weight keeps scoring honest to each course.

## 10. Profile with a locked sign-in email
- **What:** A profile page/menu where the professor can change their display name but never their sign-in email.
- **How:** The email `<input>` is `disabled` with a lock icon in the UI, and — the real guard — `PATCH /api/auth/me` **rejects any email change on the server** by comparing the submitted email (lower-cased) to the stored one and throwing a 400. After a successful name change the header updates instantly through the React **auth context** (`useAuth`) rather than a page reload.
- **Why:** The email is the account's identity and sign-in key, so letting it change would break account integrity — it's locked on both client and server.

## 11. Branding: the IIT Hyderabad logo system
- **What:** The IIT Hyderabad emblem is the app logo, with the original ClassPulse mark kept in code but commented out.
- **How:** The emblem is a hand-authored, scalable inline **`<svg>`** (six mirrored `<polygon>` panels) in a `Logo.jsx` component; it recolours with the theme via `fill` tied to a CSS variable and turns white on the dark login panel. The favicon is the same art embedded as a `data:image/svg+xml` URI in `index.html`; the alternative ClassPulse mark and favicon are kept commented alongside, ready to switch.
- **Why:** The capstone is presented at IIT Hyderabad, so the institute emblem is the right brand, and keeping both options makes the demo flexible.

## 12. Scaling the database to 5000+ users
- **What:** Grew the database from a tiny demo (1 professor, 70 students) to 5000 professor accounts with courses, students, marks and viva sessions.
- **How:** `server/seed-scale.js` (`npm run seed:scale`) inserts in **batched `tx()` transactions** with reused prepared statements — 5000 professors, each with 1–3 courses and 20–45 students, marks on most and viva sessions on some (~327k students, ~784k marks) in ~3 seconds. It is idempotent via a dedicated `@scale.classpulse.edu` domain and leaves the demo account untouched. Because `scrypt` is deliberately slow, one shared password hash is reused instead of hashing 5000 separately; queries still run under a millisecond on the 66 MB database.
- **Why:** To prove the design holds up well beyond a classroom demo and to have realistic data for performance testing.

## 13. Dark and light mode toggle on every page
- **What:** A sun/moon slider, on every page, that switches the whole app between light and dark and remembers the choice.
- **How:** Theme is driven by an **`<html data-theme>`** attribute (`document.documentElement.dataset.theme`) set from a small React context and persisted in **`localStorage`**; all colours are **CSS custom properties** redefined per theme. An external, render-blocking `client/public/theme-init.js` applies the saved theme **before first paint** (no flash) — kept external so the CSP needs no inline-script exception. First-time visitors fall back to `prefers-color-scheme`.
- **Why:** Users wanted to switch themes on demand rather than being locked to their OS setting, reachable from anywhere.

## 14. Documentation and reproducibility
- **What:** A README and a project-context document that let anyone (or a fresh AI session) run and continue the project.
- **How:** `README.md` (Markdown) covers features, the algorithm, the stack, run/test/backup/Docker commands, configuration and project structure; `PROJECT_CONTEXT.md` records the decisions; this `PERFORMED_TASKS.md` logs each task's what/how/why. All three are kept in sync as features land (a standing rule updates README + this file together on any code change).
- **Why:** A capstone is graded partly on being reproducible and clearly explained, and good docs made it easy to resume work across sessions.

## 15. Security headers (helmet + Content-Security-Policy)
- **What:** Every response now carries hardened HTTP security headers, including a Content-Security-Policy.
- **How:** The **`helmet`** middleware (`server/security.js`) sets a tuned `contentSecurityPolicy.directives` allowing only the app's own assets, Google Fonts (`fonts.gstatic.com`) and Google Identity Services (`accounts.google.com`/`gsi`); `crossOriginEmbedderPolicy` is disabled and `crossOriginOpenerPolicy` is set to `same-origin-allow-popups` (needed for the Google popup). Moving the theme script to an external file meant **no `'unsafe-inline'` script exception** was required.
- **Why:** Headers like CSP, `X-Frame-Options` and `X-Content-Type-Options` are the first line of defence against cross-site scripting and clickjacking on a portal holding student marks.

## 16. Login rate limiting and a captcha after 3 wrong passwords
- **What:** The sign-in endpoint is rate-limited, and after 3 failed passwords the user must solve a captcha.
- **How:** **`express-rate-limit`** caps attempts per IP (`loginLimiter`/`authLimiter`, `windowMs` + `max`). Failed passwords are counted per IP+email in an in-process `Map`; once the count hits 3, the server issues a **stateless HMAC-signed math captcha** — `crypto.createHmac('sha256', SECRET)` signs the answer + expiry into a token, and `verifyCaptcha` recomputes the HMAC to validate it (no third-party service, no server-side session store). A solved login clears the counter.
- **Why:** Rate limiting stops volumetric brute force; the captcha specifically slows targeted guessing of a known account — without depending on a third-party captcha service.

## 17. CSV formula-injection-safe export
- **What:** The "Export CSV" of the marks sheet no longer lets a crafted name become a spreadsheet formula.
- **How:** The export's `esc()` helper tests each text cell against `/^[=+\-@\t\r]/` and **prefixes a single quote (`'`)** to any that could be read as a formula, then quotes/escapes the field; genuine numbers are left untouched so the sheet still computes.
- **Why:** Without this, a student name like `=cmd|...` could execute as a formula when a professor opens the CSV in Excel — a classic CSV/formula-injection attack.

## 18. Registration restricted to the institute domain
- **What:** Only `@iith.ac.in` email addresses can register (configurable, defaults to that domain).
- **How:** `server/routes/auth.js` reads `ALLOWED_EMAIL_DOMAINS` from the environment, splits it into a list, and checks `email.endsWith('@' + domain)` (after an `EMAIL_RE` format regex) before creating an account — rejecting anything else with a clear 400. The login form hints the required domain in its placeholder.
- **Why:** The portal is for one institute's professors, so sign-up should be limited to institute accounts rather than open to the whole internet.

## 19. Sessions moved from localStorage to an httpOnly cookie with CSRF protection
- **What:** The login token is no longer stored in `localStorage`; it lives in a signed, httpOnly cookie, and state-changing requests are CSRF-protected.
- **How:** On login the server sets the JWT with **`res.cookie(TOKEN_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure })`** (unreadable by JavaScript) plus a readable CSRF cookie (`crypto.randomBytes(24).toString('hex')`). The client (`api.js`) sends `credentials: 'same-origin'`, reads the CSRF value from `document.cookie`, and echoes it in an **`X-CSRF-Token`** header on every POST/PUT/PATCH/DELETE; `requireCsrf` middleware rejects any mismatch (the **double-submit-cookie** pattern). `requireAuth` reads the cookie, with a `Bearer` fallback for API tooling. `cookie-parser` parses incoming cookies.
- **Why:** A token in `localStorage` is exposed to any XSS; an httpOnly cookie is not. The double-submit CSRF token prevents other sites from abusing the now-automatic cookie.

## 20. HTTPS-ready deployment
- **What:** The server can be served securely over HTTPS for any real deployment.
- **How:** When `SSL_KEY_PATH`/`SSL_CERT_PATH` are set, `index.js` reads them with `fs.readFileSync` and starts **`https.createServer({ key, cert }, app)`**; an optional `HTTP_REDIRECT_PORT` starts a plain `http` server that 301-redirects to HTTPS. `app.set('trust proxy', 1)` lets it also sit behind a TLS-terminating reverse proxy (so `req.ip`, `Secure` cookies and rate limiting still work), and `COOKIE_SECURE` (default on when `NODE_ENV=production`) marks cookies `Secure`.
- **Why:** Marks and credentials must never travel over plain HTTP in production; this makes the secure path a configuration choice, not a code change.

## 21. Roster import from Excel (injection-safe)
- **What:** In the marks sheet's edit mode, professors can import a roster from an `.xlsx` / `.xls` / `.csv` file.
- **How:** The file is parsed **in the browser** with **SheetJS (`xlsx`)**, loaded lazily via dynamic `import('xlsx')` (its own Vite chunk): `XLSX.read(arrayBuffer)` → `XLSX.utils.sheet_to_json`. The importer auto-detects the "Roll No" and "Name" columns (and any columns matching existing assignments), merges rows by roll number into the draft, and saves through the existing **fully parameterised** `PUT` endpoint — so the import adds **no SQL-injection surface**. The dependency is pinned to a patched SheetJS build.
- **Why:** Professors already keep rosters in Excel; importing beats typing dozens of names, and routing it through the validated save path keeps it safe.

## 22. Change-password feature
- **What:** A "Change password" form on the profile page.
- **How:** `POST /api/auth/change-password` (behind `requireAuth` + `requireCsrf`) verifies the current password with `verifyPassword` (constant-time), enforces a minimum length and that the new one differs, writes a fresh `scrypt` hash, and calls `setAuthCookies` again to **re-issue the session cookie** so the user stays signed in.
- **Why:** Users need to rotate a password they think is compromised without contacting an admin or being logged out.

## 23. Sign in with Google (institute domain only)
- **What:** An optional "Sign in with Google" button restricted to `@iith.ac.in` Google accounts.
- **How:** The client loads **Google Identity Services** (`accounts.google.com/gsi/client`) and calls `google.accounts.id.initialize(...)` + `renderButton(...)`, passing the ID token to `POST /api/auth/google`. The server verifies it with **`google-auth-library`** — `new OAuth2Client(CLIENT_ID).verifyIdToken({ idToken, audience })` — then checks `email_verified` and that the email (or the `hd` hosted-domain claim) is in the allowed domain, creating the account on first sign-in (with a random `scrypt` hash as the password). The whole feature is gated on `GOOGLE_CLIENT_ID` being set.
- **Why:** Single sign-on is faster and safer than passwords for institute users, and the domain check keeps it limited to the right people.
- **Status:** Configured and live — a Google Cloud project (`ClassPulse`, org `iith.ac.in`, **Internal** audience) with a Web OAuth client ID was wired into `.env` / `client/.env`; the server auto-loads `.env` via `server/load-env.js`. A real sign-in succeeded. One fix was needed: Helmet's default `Cross-Origin-Opener-Policy: same-origin` broke the popup (it couldn't post the token back), so it's set to `same-origin-allow-popups`.

## 24. Database cleanup and account migration
- **What:** Removed all demo/generated data and consolidated the owner's real account.
- **How:** `server/clean-db.js` (`npm run db:clean`) backs up the file, runs `DELETE` on the demo and 5000 `@scale` accounts (foreign keys cascade-clean their children) and **`VACUUM`s** the file back down (66 MB → ~150 KB). A one-time migration then re-pointed the old `vamsidayyala@gmail.com` account's course to `cs25mtech11027@iith.ac.in` (`UPDATE ... SET professor_id = ?`), removed the old account, and set the working password — leaving a single clean institute account (3 courses, 237 students).
- **Why:** The database was full of load-test data and a duplicate account; a clean single account makes the submission tidy and gives a real account to demo and test with.

## 25. Environment configuration and dev-server stability
- **What:** Server settings (Google client ID, allowed domains, etc.) are read from a `.env` file automatically, and a developer-mode restart loop was fixed.
- **How:** `server/load-env.js` **parses `.env` in code** (`fs.readFileSync` → split lines → skip blanks/`#` comments → `KEY=VALUE`, stripping quotes; real `process.env` values win) and is imported first so later modules see the values. This replaced Node's `--env-file` flag, which together with `node --watch` caused an infinite "API listening…" restart loop. `npm run dev` runs API + client via **`concurrently`** with `node --watch-path=server` for hot reload; `npm run build && npm start` serves the built app on one port.
- **Why:** Configuration should be picked up with no manual flags, and the restart loop made the dev server unusable; loading env in code keeps hot reload stable.

## 26. Faster "Sign in with Google" button (no visible delay)
- **What:** The Google sign-in button now appears almost immediately instead of popping in a second or two after the rest of the login page.
- **How:** Three code changes — (1) the GSI `<script>` download is **kicked off at module-eval time** (a top-level `loadGsi()` call in `GoogleSignIn.jsx`) instead of inside the component's `useEffect`, so it overlaps React render; (2) `index.html` adds `<link rel="preconnect">` and `<link rel="dns-prefetch">` to `accounts.google.com` to warm the TLS connection; (3) a pill-shaped **CSS `@keyframes` shimmer skeleton** (`useState` `ready` flag) fills the button's slot until Google renders, so there's no empty gap or layout shift (and it honours `prefers-reduced-motion`).
- **Why:** The button is loaded from Google's server, so there's always some network latency; starting the fetch earlier and warming the connection cut the wait, and the skeleton makes the remaining moment feel intentional rather than like a missing button.

## 27. Automated test suite (unit + API integration)
- **What:** A runnable test suite (`npm test`) with 18 tests covering the viva-selection algorithm and the HTTP API.
- **How:** Uses Node's **built-in test runner** (`node --test`) with **`node:test`** + **`node:assert/strict`** (zero extra dependencies). `server/selection.test.js` unit-tests the pure `pickPlan` / `selectStudents` logic — it sets `process.env.DB_PATH` to a temp file and uses a **dynamic `await import()`** so importing the module opens a throwaway DB, not `data/classpulse.db`. `server/api.test.js` boots the real server with **`child_process.spawn`** (temp `DB_PATH`, test port), waits for the `listening` line on stdout, then drives it with the global **`fetch`** API and a tiny cookie jar built from `res.headers.getSetCookie()` — checking health, domain-restricted + duplicate registration, cookie auth, CSRF rejection, course creation and login.
- **Why:** The selection algorithm and the save path are the heart of the product; tests catch silent regressions and are the highest value-per-effort safety net. (Addresses future-work item 1.)

## 28. Linting (ESLint)
- **What:** `npm run lint` checks the whole codebase; it reports 0 errors.
- **How:** **ESLint 9 flat config** (`eslint.config.js`) composed from `@eslint/js` recommended, the `globals` package, and **`eslint-plugin-react-hooks`**, with separate file-glob sections for Node (server) and browser/React (client). Unused-vars are `warn` so the build never fails on cosmetics, while real errors (undefined vars, bad hook deps) stay `error`. Added only as dev dependencies — nothing in the runtime changed.
- **Why:** Catches dead code and common mistakes consistently. (Item 4.)

## 29. Version control (git)
- **What:** The project is now a git repository with an initial commit on `main`.
- **How:** `git init`, then a hardened `.gitignore` that excludes **secrets** (`.env`, `client/.env`) with an `!.env.example` negation to keep the templates tracked, plus `node_modules`, `client/dist`, `data/` and logs. Verified with `git check-ignore` / `git diff --cached` that no secret or database file was staged before committing.
- **Why:** History, rollback and review are prerequisites for everything in section A. (Item 3; also keeps secrets out of version control, part of item 18.)

## 30. CI pipeline + dependency scanning
- **What:** A GitHub Actions workflow and Dependabot config.
- **How:** `.github/workflows/ci.yml` uses `actions/checkout@v4` and `actions/setup-node@v4` (Node 22, npm cache) and runs `npm ci` → `npm run lint` → `npm test` → `npm run build`, then a non-blocking `npm audit --omit=dev --audit-level=high` (`continue-on-error`). `.github/dependabot.yml` (schema v2) opens weekly PRs for the `npm` and `github-actions` ecosystems, grouping dev dependencies. These files are inert until the repo is pushed to GitHub, so they add nothing to the running app.
- **Why:** Automated build/test on every change and automated patching of vulnerable dependencies. (Items 2 and 17.)

## 31. Health-check endpoint
- **What:** `GET /api/health` returns service status, a database ping, uptime and a timestamp (200 when healthy, 503 if the DB is unreachable). No auth required.
- **How:** A small handler mounted **ahead of the authenticated routes** runs `db.prepare('SELECT 1').get()` inside a `try/catch` to confirm the database is reachable, and returns `process.uptime()` and `new Date().toISOString()` as JSON with the matching status code. Purely additive — existing routes are untouched.
- **Why:** Load balancers, container orchestrators and uptime monitors need a cheap liveness/readiness probe. (Item 23.)

## 32. Audit log (non-blocking)
- **What:** An append-only `audit_log` table records sensitive actions — logins (success + failure), Google sign-in, registration, password changes, course create/delete and sheet (mark) saves — with the professor, email, action, a short detail and client IP.
- **How:** A new table added to the schema with **`CREATE TABLE IF NOT EXISTS`** (so existing databases gain it automatically) plus a tiny `server/audit.js` helper holding one prepared `INSERT`. Every `audit()` call is wrapped in `try/catch`, runs **after** the operation succeeds, and coerces values to `null`/`Number`/`String` (because `node:sqlite` rejects `undefined`/booleans) — so auditing can never slow down or break the action it records. The client IP comes from `req.ip`. Verified the table is created in the live DB and a real registration is logged.
- **Why:** Accountability and incident investigation for a system holding student grades. (Item 20.)

## 33. Automated database backups
- **What:** `npm run db:backup` writes a consistent, timestamped snapshot to `data/backups/` and keeps the most recent 10 (configurable via `BACKUP_KEEP`).
- **How:** `server/backup-db.js` opens the DB read-only with `node:sqlite` and runs SQLite's **`VACUUM INTO '<dest>'`**, which produces a clean, fully-checkpointed copy even while the app runs in WAL mode (safer than a plain file copy). The filename is an ISO timestamp (`toISOString().replace(/[:.]/g,'-')`), and retention is enforced with `fs.readdirSync` → sort → `slice` → `rm`. Ready to run from cron / Task Scheduler.
- **Why:** Losing a term's grades would be catastrophic; a one-command, scriptable backup is the baseline. (Item 24.)

## 34. Containerization (Docker)
- **What:** A `Dockerfile`, `.dockerignore` and `docker-compose.yml` to build and run the whole app in one container (`docker compose up --build` → http://localhost:4000).
- **How:** A **multi-stage `Dockerfile`** on `node:22-alpine`: the build stage runs `npm ci` + `npm run build` (taking `VITE_GOOGLE_CLIENT_ID` / `VITE_GOOGLE_HD` as build `ARG`s baked into the client bundle), and the run stage installs `npm ci --omit=dev` and `COPY --from=build` the `client/dist`. The SQLite file lives on a named **`VOLUME`** so it survives restarts, and a container **`HEALTHCHECK`** calls `node -e "fetch('/api/health')"`. `docker-compose.yml` wires the named volume, port and `env_file`. (Build files only — they don't affect `npm run dev`/`npm start`.)
- **Why:** Reproducible deployment instead of "runs on my machine". (Item 25.)

## 35. OpenAPI specification
- **What:** `docs/openapi.yaml` documents every endpoint (auth, courses, sheet, sessions, dashboard, health), the cookie-auth + CSRF scheme, request/response shapes and status codes.
- **How:** A hand-written **OpenAPI 3.0** YAML spec kept in step with the actual routes, using `components.schemas` + `$ref` for reuse and `securitySchemes` describing the `apiKey`-in-cookie session plus the `X-CSRF-Token` header. It renders in any Swagger/Redoc viewer.
- **Why:** A clear API contract for clients and reviewers. (Item 26.)

## 36. Production deployment setup (free hosting with persistent SQLite)
- **What:** Everything needed to take ClassPulse live for free on Render while keeping the SQLite data safe across restarts — with **no changes to the application code**.
- **How:** A production readiness audit first confirmed the single-process build runs correctly (`NODE_ENV=production npm start` serves the API, the built client, the SPA fallback and static assets; binds to the host-injected `PORT`; the client uses a relative `/api` base so there's no CORS). Two small hardening tweaks were added: an `.nvmrc` pinning **Node 24** (so `node:sqlite` is available without a flag) and a production warning if `JWT_SECRET` is unset. Persistence is handled by **Litestream** (`litestream.yml` + `docker-entrypoint.sh`), which continuously replicates `data/classpulse.db` to S3-compatible object storage (Backblaze B2, free tier) and restores it on boot. The multi-stage `Dockerfile` now bundles the Litestream static binary; the entrypoint activates replication **only when `LITESTREAM_*` env vars are present**, so local dev and `docker compose` are untouched. A `render.yaml` Blueprint (free Docker web service, `/api/health` health check, auto-generated `JWT_SECRET`, prompts for the B2 credentials) plus a `DEPLOY.md` walkthrough make the deploy close to one-click. Vercel/Netlify were explicitly ruled out (serverless, no persistent disk for SQLite).
- **Why:** The professor approved the project and wants to use it as a product, so it needs a real, shareable URL — and student marks must survive restarts, which an ordinary free serverless host cannot guarantee for a SQLite file.
- **Update (2026-12-19) — went live + Google sign-in fix:** The Blueprint was deployed to Render and verified live at `https://classpulse-fbdf.onrender.com` (build OK, `/api/health` → `db:true`, Litestream snapshot + WAL replicating to Backblaze B2 on boot). The first deploy was missing the **Google sign-in** button because `VITE_GOOGLE_CLIENT_ID` is baked into the client at build time and `render.yaml` never passed it, so the button hid itself (`GoogleSignIn.jsx` returns `null` with no client ID). Fixed by adding `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_HD` and `GOOGLE_CLIENT_ID` to `render.yaml` (the OAuth client ID is public, so committing it is fine; Render passes the `VITE_*` vars into the Docker build as build args for the matching `ARG`). The deploying host's URL must also be added to the OAuth client's *Authorized JavaScript origins* in Google Cloud Console. No application code changed.
- **Update (2026-12-19) — static asset caching:** A live-site audit found the Express static server (`server/index.js`) served the Vite build with `Cache-Control: public, max-age=0`, so browsers re-validated the content-hashed JS/CSS on every visit. Fixed: fingerprinted files under `/assets` now get `public, max-age=31536000, immutable` (safe — the hash changes when content does), while `index.html` and SPA routes get `no-cache` so new deploys load immediately. Faster repeat visits; no behaviour change. (Other audit results were good: HTTP/2, Brotli, HSTS, strong helmet CSP/headers, xlsx lazy-loaded, no secrets in the now-public repo.)
- **Update (2026-12-19) — graceful cold-start handling:** Registration showed `Request failed (502)` on the live site. Diagnosis (server logs + direct endpoint tests): **no code bug** — the register handler returns clean 400/409s when the instance is up. The 502s came from Render's **free-tier spin-down** (instance sleeps after ~15 min idle; waking takes ~50s and the proxy returns 502/503/504 meanwhile). A plain restart/idle-wake was slow/unreliable; a full redeploy recovers it. Fix (client only, no server/behaviour change): `client/src/api.js` now treats 502/503/504 and network failures as transient "server waking" signals and retries for ~90s instead of surfacing an error; a new `ColdStartBanner` shows *"Waking up the server…"* during the wait. Real app responses (2xx, and 4xx/500 the app returns, e.g. duplicate-email 409, domain 400) are handled immediately and unchanged. A GitHub Actions keep-warm was considered but is not sustainable on a **private** repo (2000 free Action-minutes/month can't cover a <15-min ping cadence and would starve CI); the in-app handling makes cold starts non-fatal regardless. For zero cold starts, make the repo public (unlimited Actions → add a ping workflow), add a free external uptime monitor, or upgrade to a paid always-on instance.

---

## Future work — gap analysis against an industry-grade web app

> **Update (2026-11-08):** several items below are now **done** — see tasks 27–35 above. Completed:
> **1** (tests), **2** (CI), **3** (git), **4** (lint), **17** (dependency scanning), **20** (audit log),
> **23** (health check), **24** (backups), **25** (Docker), **26** (OpenAPI). The remaining items need
> external services (Postgres/Redis/email/Sentry), infrastructure, or larger changes best done
> deliberately so as not to disturb the working app.

ClassPulse covers its product scope end to end and is hardened against the common web risks, but a
production SaaS built by an engineering team would carry a number of things this capstone does not yet
have. The list below is an honest comparison: for each area it names **what's missing**, **what an
industry app does**, and **why it matters**. Items are roughly ordered by how much they'd matter for a
real deployment.

### A. Engineering quality (the biggest gaps)
1. **Automated tests.** *Missing:* there is no test suite at all (no unit, integration, or end-to-end
   tests; no `test` script). *Industry:* unit tests for the scoring/selection logic, API integration
   tests, and browser E2E tests (Playwright/Cypress), typically with a coverage gate. *Why:* the viva
   selection algorithm and the sheet-save transaction are the heart of the product — regressions there
   are silent and costly; tests are also usually required to merge code.
2. **CI/CD pipeline.** *Missing:* no `.github/` workflows, no automated build/test/deploy. *Industry:*
   every push runs lint + tests + build, and merges deploy automatically to staging/production.
   *Why:* manual builds and deploys don't scale and are error-prone.
3. **Version control & code review.** *Missing:* the project folder is **not a git repository**, so
   there's no history, branching, or pull-request review. *Industry:* git with PR review and protected
   branches is table stakes. *Why:* no history means no rollback, blame, or collaboration.
4. **Linting & formatting.** *Missing:* no ESLint, Prettier, or editorconfig / `lint` script.
   *Industry:* enforced linting + auto-formatting in CI and pre-commit hooks. *Why:* consistency and
   catching bugs (unused vars, bad hooks deps) before review.
5. **Type safety.** *Missing:* plain JavaScript throughout. *Industry:* TypeScript (or JSDoc types)
   for compile-time safety on API shapes and component props. *Why:* most data/shape bugs are caught
   at build time rather than in production.
6. **Input validation schema.** *Missing:* validation is hand-rolled and partly client-side.
   *Industry:* a shared schema layer (Zod/Joi/valibot) validates every request body on the server and
   derives client types. *Why:* one source of truth for what a valid payload is.

### B. Scalability & data layer
7. **Production-grade database.** *Missing:* a single-file SQLite DB. *Industry:* PostgreSQL/MySQL with
   a connection pool for concurrent writers and real backups/replication. *Why:* SQLite serializes
   writers and lives on one disk — fine for a demo, a bottleneck for many simultaneous professors.
8. **Schema migrations.** *Missing:* the schema is created in code with no migration tool. *Industry:*
   versioned migrations (Prisma/Knex/Drizzle/Flyway) with up/down and a migration history table.
   *Why:* you can't safely evolve a live schema without them.
9. **Caching / performance layer.** *Missing:* none. *Industry:* Redis (or similar) for sessions,
   rate-limit counters, and hot dashboard queries; CDN for static assets. *Why:* reduces DB load and
   latency at scale; the current rate-limit + captcha state is in-process and won't survive multiple
   server instances.
10. **Horizontal scalability.** *Missing:* in-memory state (rate-limit/captcha-fail counters) ties the
    app to one process. *Industry:* stateless app servers behind a load balancer with shared state in
    Redis. *Why:* needed to run more than one instance for availability.
11. **UI performance for large data.** *Missing:* the marks sheet renders all rows; large rosters
    (hundreds of students) can lag. *Industry:* virtualized tables and server-side pagination/search.
    *Why:* keeps the sheet responsive regardless of class size.

### C. Authentication & account management
12. **Forgot-password / password reset.** *Missing:* users can only change a password while logged in;
    a locked-out user has no self-service recovery. *Industry:* email-based reset with a signed,
    expiring token. *Why:* without it, a forgotten password needs admin intervention.
13. **Email verification & transactional email.** *Missing:* no email sending at all. *Industry:* a
    mail provider (SES/SendGrid/Postmark) for verification, resets, and notifications. *Why:*
    confirms ownership and enables the flows above.
14. **Multi-factor authentication (MFA/2FA).** *Missing:* none. *Industry:* TOTP/WebAuthn as an option
    (often required for staff). *Why:* a second factor strongly protects accounts holding student marks.
15. **Session management & revocation.** *Missing:* a JWT is valid until it expires; there's no "sign
    out everywhere" or active-session list, and tokens can't be revoked. *Industry:* server-side
    session store or a token denylist with device/session listing. *Why:* lets users and admins kill a
    compromised session immediately.
16. **Role-based access control (RBAC).** *Missing:* every user is a professor; there's no admin, TA,
    or read-only role, and no student-facing view. *Industry:* roles/permissions with an admin console.
    *Why:* real institutes need TAs, department admins, and (optionally) students to see their own
    results.

### D. Security hardening (beyond what's done)
17. **Dependency & vulnerability scanning.** *Missing:* no automated `npm audit`/Dependabot/Snyk in CI.
    *Industry:* automated dependency updates and scanning on every build. *Why:* known-CVE dependencies
    are a top breach vector.
18. **Secrets management.** *Missing:* secrets live in a plaintext `.env`. *Industry:* a secrets manager
    (Vault, AWS/GCP Secrets Manager) with rotation, never in files on disk. *Why:* plaintext secrets
    leak easily and can't be rotated centrally.
19. **Account lockout policy & anomaly alerts.** *Missing:* the captcha slows guessing but there's no
    temporary lockout or alert on suspicious activity. *Industry:* progressive lockout + alerting.
    *Why:* defense-in-depth for targeted attacks.
20. **Security logging / audit trail.** *Missing:* no record of who changed which mark or logged in
    when. *Industry:* an immutable audit log of sensitive actions. *Why:* accountability and incident
    investigation for a system holding grades.

### E. Observability & operations
21. **Structured logging.** *Missing:* ad-hoc `console` output only. *Industry:* a structured logger
    (pino/winston) with levels and request IDs, shipped to a log store. *Why:* you can't debug
    production from `console.log`.
22. **Error monitoring.** *Missing:* none. *Industry:* Sentry (or similar) capturing client and server
    exceptions with stack traces and alerts. *Why:* you find out about errors from the tool, not from
    users.
23. **Health checks & metrics.** *Missing:* no `/health` endpoint, no metrics. *Industry:* liveness/
    readiness probes and Prometheus/OpenTelemetry metrics + dashboards. *Why:* required for load
    balancers, autoscaling, and SLOs.
24. **Automated backups & disaster recovery.** *Missing:* backups are manual (`cp`, `db:clean` backup).
    *Industry:* scheduled, tested, off-site backups with a documented restore (RPO/RTO). *Why:* data
    loss of a term's grades would be catastrophic.
25. **Containerization & IaC.** *Missing:* no Dockerfile or infrastructure-as-code. *Industry:* a
    container image + Compose/Kubernetes/Terraform so environments are reproducible. *Why:* "runs on my
    machine" is not a deployment strategy.

### F. API, docs & DX
26. **API documentation.** *Missing:* no OpenAPI/Swagger spec. *Industry:* a generated, versioned API
    spec and docs. *Why:* contracts for clients and easier onboarding.
27. **API versioning & consistent errors.** *Missing:* unversioned routes, ad-hoc error shapes.
    *Industry:* `/v1` prefixes and a uniform error envelope (code/message/details). *Why:* lets the API
    evolve without breaking clients.

### G. Accessibility, i18n & UX polish
28. **Accessibility (a11y) audit.** *Missing:* no formal WCAG audit (keyboard traps, ARIA, contrast in
    both themes, screen-reader labels). *Industry:* automated (axe) + manual a11y testing to WCAG 2.1 AA.
    *Why:* legal and ethical baseline for an institutional tool.
29. **Internationalization (i18n).** *Missing:* strings are hard-coded in English. *Industry:* an i18n
    framework with externalized strings. *Why:* enables other languages/locales.
30. **Progressive Web App / offline.** *Missing:* no service worker or offline support. *Industry:*
    PWA install + graceful offline for flaky lecture-hall Wi-Fi. *Why:* the live viva happens in rooms
    with unreliable networks.
31. **Real-time multi-device sync.** *Missing:* the live viva is single-client; a second device won't
    see updates live. *Industry:* WebSockets/SSE so a TA's tablet and the projector stay in sync.
    *Why:* classrooms often use more than one screen.

### H. Product features & reporting
32. **Reporting & export.** *Missing:* only CSV export. *Industry:* PDF grade reports, per-student
    summaries, and scheduled/emailed reports. *Why:* professors need shareable, printable records.
33. **Notifications.** *Missing:* none. *Industry:* in-app/email notifications (e.g., "viva recorded",
    end-of-term summaries). *Why:* keeps users informed without them polling the app.
34. **Bulk operations & undo.** *Missing:* no bulk mark entry across courses or undo of a save.
    *Industry:* bulk edit, import/export round-trips, and undo/version history on the sheet. *Why:*
    speeds routine work and recovers from mistakes.
35. **Data governance / retention.** *Missing:* hard deletes, no retention or export-my-data policy.
    *Industry:* soft-delete + retention windows and data-subject export/delete (FERPA/GDPR-style).
    *Why:* student records carry legal handling requirements.

### Immediate, lower-effort next steps (carried over)
- **Deploy behind HTTPS** (reverse proxy or direct TLS) with `NODE_ENV=production`, and add the
  production origin to the Google client's *Authorized JavaScript origins*.
- **Provision a production database** — simplest path is SQLite on a persistent disk (keeps the
  current code) with scheduled `db:backup`; the "proper" path is managed PostgreSQL (item 7), which
  needs swapping `node:sqlite` for `pg` and adding migrations.
- **Add a minimal E2E test** (Playwright) on top of the existing unit + API tests, and
  server-side Excel parsing as a fallback if very large roster files are expected.