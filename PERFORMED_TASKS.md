# ClassPulse — Performed Tasks

A log of the significant tasks completed on the ClassPulse professor portal, each with a short
explanation of **what** was done, **how** it was done, and **why**.

> ClassPulse is a web portal that helps a professor run in-class viva (oral) assessment fairly:
> it keeps every student's marks in one sheet and, each lecture, picks 10% of the class to
> question — half the weakest performers, half by rotation — then records whether each answered
> correctly and feeds that result back into the student's score. The product, data model and
> algorithm were designed by the student; Claude (via Claude Code) was used as an implementation
> assistant under the student's direction, with the guide's approval.

_Last updated: 2026-11-08_

---

## 1. Full-stack architecture and tech-stack choice
- **What:** A single React single-page app talking to an Express REST API, with a SQLite database on disk — the whole app runs from one `npm` command, no external services.
- **How:** Chose Node's built-in `node:sqlite` driver (no native modules to compile). Vite serves the client in dev and proxies `/api` to Express; in production one Express process serves both the API and the built client.
- **Why:** A capstone must be easy to clone, run and review on any machine; avoiding native drivers and cloud services keeps it reproducible.

## 2. Authentication and security
- **What:** Professor registration and login with hashed passwords, token sessions, and strict per-owner data access.
- **How:** Passwords hashed with scrypt + a per-user salt, compared in constant time; a signed JWT (7-day expiry) sent as a Bearer token; a `requireAuth` middleware on every course route; all queries filtered by `professor_id`.
- **Why:** Student marks are sensitive, so the app needs real authentication and must isolate each professor's data on the server, not just in the UI.

## 3. Course management with a two-step delete
- **What:** Professors list, add and delete courses; deleting needs two separate confirmations.
- **How:** Normal create/list, plus a delete flow that first asks "Do you really want to delete?" and then requires typing the exact course code; foreign keys cascade-delete the course's students, marks and sessions in one transaction.
- **Why:** A course holds a whole semester of data, so an accidental click must never wipe it.

## 4. Excel-like student marks sheet
- **What:** A spreadsheet of students × assignments that is read-only until a global Edit is clicked, after which names, roll numbers and marks are all editable.
- **How:** View mode has sorting, search, computed columns and CSV export; Edit mode is a draft where you can add/remove students and columns and paste a block from Excel/Sheets; validation runs on every keystroke, and the whole sheet saves with one `PUT` in a single transaction.
- **Why:** Professors already work in spreadsheets, so matching that interaction makes the tool effortless to adopt.

## 5. Viva selection algorithm (the core of the project)
- **What:** Each class session picks 10% of the class — about 5% the weakest performers, about 5% by round robin.
- **How:** A pure function computes each student's overall score (weighted blend of marks % and viva accuracy), takes the lowest scorers for the "attention" half, then walks the roster in roll order from a saved cursor for the "rotation" half, skipping those already picked and wrapping around; the cursor is a roll number (not an index) so roster changes don't break it.
- **Why:** It guarantees the weakest are reviewed while everyone is eventually asked — fairer than random picking.

## 6. Live viva card and the feedback loop into scores
- **What:** During the live class the professor taps a picked student and marks ✓ or ✗; the answer updates that student's score.
- **How:** A card shows name, roll and current figures with large ✓/✗ buttons; the response is saved immediately and only allowed for students picked in that session; viva accuracy then feeds back into the overall score that decides future "attention" picks.
- **Why:** It closes the loop — the viva becomes graded data that influences who needs help next time.

## 7. Dashboard analytics
- **What:** A per-course dashboard with headline stats, score distribution, per-assessment averages and the current viva picks.
- **How:** One API endpoint aggregates students, assessments, class average, viva accuracy and the count below 40%, plus the active session's picks; a banner warns when picks are from an earlier day and offers a fresh session.
- **Why:** It gives the professor an at-a-glance read on class health and the viva list for the lecture in one place.

## 8. Viva history
- **What:** A record of every past session: who was picked, their ✓/✗, and each student's running viva tally.
- **How:** Lists sessions with chips (a dot marks "attention" picks), a per-student viva table, and the ability to delete a session.
- **Why:** Accountability and review — participation can be seen over the whole term, not just the latest class.

## 9. Settings and a configurable viva weight
- **What:** Edit course details and set how much the viva counts toward the overall score, via a slider.
- **How:** A viva-weight slider (0–100%, default 30) with a live preview bar stores the weight per course; the formula is `overall = (100−w)% × marks% + w% × viva%`; the danger zone reuses the two-step delete.
- **Why:** Different professors value oral participation differently, so an adjustable weight keeps scoring honest to each course.

## 10. Profile with a locked sign-in email
- **What:** A profile page/menu where the professor can change their display name but never their sign-in email.
- **How:** The name is editable; the email field is disabled with a lock icon, and the server rejects any email change; the header updates instantly via the auth context after saving.
- **Why:** The email is the account's identity and sign-in key, so letting it change would break account integrity — it's locked on both client and server.

## 11. Branding: the IIT Hyderabad logo system
- **What:** The IIT Hyderabad emblem is the app logo, with the original ClassPulse mark kept in code but commented out.
- **How:** Redrew the emblem as a scalable SVG (six mirrored panels) that recolours with the theme and turns white on the dark login panel; the alternative mark and favicon are kept, commented, ready to switch.
- **Why:** The capstone is presented at IIT Hyderabad, so the institute emblem is the right brand, and keeping both options makes the demo flexible.

## 12. Scaling the database to 5000+ users
- **What:** Grew the database from a tiny demo (1 professor, 70 students) to 5000 professor accounts with courses, students, marks and viva sessions.
- **How:** A generator script adds 5000 professors in batched transactions — each with 1–3 courses and 20–45 students, marks on most, viva sessions on some — about 327,000 students and 784,000 marks, created in ~3 seconds; it's idempotent (dedicated email domain) and leaves the demo account untouched.
- **Why:** To prove the design holds up well beyond a classroom demo and to have realistic data for performance testing. (scrypt is slow, so one shared password hash is reused instead of hashing 5000 separately; queries still run under a millisecond on the 66 MB database.)

## 13. Dark and light mode toggle on every page
- **What:** A sun/moon slider, on every page, that switches the whole app between light and dark and remembers the choice.
- **How:** Converted the theme from a fixed system-preference media query to an `html data-theme` attribute driven by a small React context; the choice is saved in `localStorage`; an inline script sets the theme before first paint (no flash); the toggle sits in the header and on the login page.
- **Why:** Users wanted to switch themes on demand rather than being locked to their OS setting, reachable from anywhere.

## 14. Documentation and reproducibility
- **What:** A README and a project-context document that let anyone (or a fresh AI session) run and continue the project.
- **How:** The README covers features, the algorithm, the stack, run commands and the scaling script; a context document summarises every decision; both are kept in sync as features land.
- **Why:** A capstone is graded partly on being reproducible and clearly explained, and good docs made it easy to resume work across sessions.

## 15. Security headers (helmet + Content-Security-Policy)
- **What:** Every response now carries hardened HTTP security headers, including a Content-Security-Policy.
- **How:** Added `helmet` with a tuned CSP that only allows the app's own assets, Google Fonts and Google Identity Services; the no-flash theme script was moved to an external file so the policy needs no inline-script exception.
- **Why:** Headers like CSP, `X-Frame-Options` and `X-Content-Type-Options` are the first line of defence against cross-site scripting and clickjacking on a portal holding student marks.

## 16. Login rate limiting and a captcha after 3 wrong passwords
- **What:** The sign-in endpoint is rate-limited, and after 3 failed passwords the user must solve a captcha.
- **How:** `express-rate-limit` caps attempts per IP; failed passwords are counted per IP+email, and once the count hits 3 the server requires a solved, HMAC-signed math captcha (stateless, no external service) before it will even check the password again. A solved login clears the counter.
- **Why:** Rate limiting stops volumetric brute force; the captcha specifically slows targeted guessing of a known account — without depending on a third-party captcha service.

## 17. CSV formula-injection-safe export
- **What:** The "Export CSV" of the marks sheet no longer lets a crafted name become a spreadsheet formula.
- **How:** Any exported text cell starting with `=`, `+`, `-`, `@` (or a tab/CR) is prefixed with a single quote; genuine numbers are left untouched so the sheet still computes.
- **Why:** Without this, a student name like `=cmd|...` could execute as a formula when a professor opens the CSV in Excel — a classic CSV/formula-injection attack.

## 18. Registration restricted to the institute domain
- **What:** Only `@iith.ac.in` email addresses can register (configurable, defaults to that domain).
- **How:** The register route validates the email's domain against `ALLOWED_EMAIL_DOMAINS` and rejects anything else with a clear message; the login form hints the required domain.
- **Why:** The portal is for one institute's professors, so sign-up should be limited to institute accounts rather than open to the whole internet.

## 19. Sessions moved from localStorage to an httpOnly cookie with CSRF protection
- **What:** The login token is no longer stored in `localStorage`; it lives in a signed, httpOnly cookie, and state-changing requests are CSRF-protected.
- **How:** On login the server sets an httpOnly JWT cookie (unreadable by JavaScript) plus a readable CSRF cookie; the client echoes the CSRF token in an `X-CSRF-Token` header on every POST/PUT/PATCH/DELETE, and the server rejects mismatches. `requireAuth` reads the cookie (with a Bearer fallback for API tooling).
- **Why:** A token in `localStorage` is exposed to any XSS; an httpOnly cookie is not. The double-submit CSRF token prevents other sites from abusing the now-automatic cookie.

## 20. HTTPS-ready deployment
- **What:** The server can be served securely over HTTPS for any real deployment.
- **How:** It serves TLS directly when `SSL_KEY_PATH`/`SSL_CERT_PATH` are provided (with an optional HTTP→HTTPS redirect), or sits behind a TLS-terminating reverse proxy — it trusts the first proxy so `Secure` cookies and rate limiting still work. Cookies are marked `Secure` in production.
- **Why:** Marks and credentials must never travel over plain HTTP in production; this makes the secure path a configuration choice, not a code change.

## 21. Roster import from Excel (injection-safe)
- **What:** In the marks sheet's edit mode, professors can import a roster from an `.xlsx` / `.xls` / `.csv` file.
- **How:** The file is parsed in the browser with SheetJS; the importer auto-detects the "Roll No" and "Name" columns (and any columns matching existing assignments), merges rows by roll number, and saves through the existing, fully parameterised PUT endpoint — so the import adds no SQL-injection surface. SheetJS is loaded as a lazy chunk and pinned to a patched version.
- **Why:** Professors already keep rosters in Excel; importing beats typing dozens of names, and routing it through the validated save path keeps it safe.

## 22. Change-password feature
- **What:** A "Change password" form on the profile page.
- **How:** A new authenticated, CSRF-protected endpoint verifies the current password, enforces a minimum length and that the new one differs, updates the scrypt hash, and re-issues the session cookie so the user stays signed in.
- **Why:** Users need to rotate a password they think is compromised without contacting an admin or being logged out.

## 23. Sign in with Google (institute domain only)
- **What:** An optional "Sign in with Google" button restricted to `@iith.ac.in` Google accounts.
- **How:** The client renders the Google Identity Services button when a client ID is configured; the server verifies the returned ID token with `google-auth-library`, checks the email is verified and in the allowed domain, then signs the professor in (creating the account on first sign-in). It's cleanly disabled when no client ID is set.
- **Why:** Single sign-on is faster and safer than passwords for institute users, and the domain check keeps it limited to the right people.
- **Status:** Configured and live — a Google Cloud project (`ClassPulse`, org `iith.ac.in`, **Internal** audience so only institute accounts can sign in) with a Web OAuth client ID was created and wired into `.env` / `client/.env`; the server auto-loads `.env` via `server/load-env.js`. A real sign-in with the institute account succeeded. One fix was needed: Helmet's default `Cross-Origin-Opener-Policy: same-origin` was breaking the sign-in popup (it couldn't post the token back to the app window), so it's set to `same-origin-allow-popups`.

## 24. Database cleanup and account migration
- **What:** Removed all demo/generated data and consolidated the owner's real account.
- **How:** A reusable `npm run db:clean` backs up the database, deletes the demo and 5000 `@scale` accounts and VACUUMs the file (66 MB → ~150 KB). A one-time migration then moved the old `vamsidayyala@gmail.com` account's course into `cs25mtech11027@iith.ac.in`, removed the old account, and set the working password — leaving a single clean institute account (3 courses, 237 students).
- **Why:** The database was full of load-test data and a duplicate account; a clean single account makes the submission tidy and gives a real account to demo and test with.

## 25. Environment configuration and dev-server stability
- **What:** Server settings (Google client ID, allowed domains, etc.) are read from a `.env` file automatically, and a developer-mode restart loop was fixed.
- **How:** The server loads `.env` from code (`server/load-env.js`, imported first so later modules see the values; real environment variables still win) instead of Node's `--env-file` flag — that flag together with `node --watch` caused an infinite "API listening…" restart loop in `npm run dev`. `npm run dev` runs the API and client together (hot reload); `npm run build && npm start` serves the built app on one port.
- **Why:** Configuration should be picked up with no manual flags, and the restart loop made the dev server unusable; loading env in code keeps hot reload stable.

---

## Current status and next steps
All twenty-five tasks above are built and working, and verified end to end. The security pass holds up:
helmet/CSP headers are present, cookie sessions + CSRF are enforced (a request without the CSRF header is
rejected), the captcha triggers after exactly 3 failed passwords and a solved captcha logs in, and
registration is domain-restricted. **Google sign-in is configured and live** (Google Cloud project
`ClassPulse`, Internal audience, Web client ID wired into `.env` / `client/.env`) and a real institute-account
sign-in was verified in the browser. `npm run dev` starts cleanly (no restart loop), the production build is
clean, and the live database holds a single real account (`cs25mtech11027@iith.ac.in`) with its courses and
students. Nothing is deployed to a public server yet.

## 26. Faster "Sign in with Google" button (no visible delay)
- **What:** The Google sign-in button now appears almost immediately instead of popping in a second or two after the rest of the login page.
- **How:** Three changes — (1) the Google Identity Services script now starts downloading as soon as the login code is parsed (at module load) rather than waiting for the component's effect to run; (2) `index.html` adds a `preconnect`/`dns-prefetch` to `accounts.google.com` so the TLS connection is warm before the script is requested; (3) a pill-shaped shimmer **skeleton** fills the button's slot until Google renders the real button, so there's never an empty gap or layout shift (it respects `prefers-reduced-motion`).
- **Why:** The button is loaded from Google's server, so there's always some network latency; starting the fetch earlier and warming the connection cut the wait, and the skeleton makes the remaining moment feel intentional rather than like a missing button.

## 27. Automated test suite (unit + API integration)
- **What:** A runnable test suite (`npm test`) with 18 tests covering the viva-selection algorithm and the HTTP API.
- **How:** Uses Node's built-in test runner (`node --test`, no extra dependencies). `server/selection.test.js` unit-tests the pure `pickPlan` / `selectStudents` logic (10%-share maths, weakest-first attention picks, round-robin resume + wrap-around, no attention/rotation overlap). `server/api.test.js` spins up the real Express server as a subprocess against a **throwaway temp database** and checks health, domain-restricted + duplicate registration, cookie auth, CSRF rejection, course creation and login — so tests never touch `data/classpulse.db`.
- **Why:** The selection algorithm and the save path are the heart of the product; tests catch silent regressions and are the highest value-per-effort safety net. (Addresses future-work item 1.)

## 28. Linting (ESLint)
- **What:** `npm run lint` checks the whole codebase; it reports 0 errors.
- **How:** ESLint 9 flat config (`eslint.config.js`) with separate Node (server) and browser/React (client) sections, the recommended ruleset plus `eslint-plugin-react-hooks`. Unused-vars are warnings so the build never fails on cosmetics, while real errors (undefined vars, bad hook deps) stay errors. Added only as dev dependencies — nothing in the runtime changed.
- **Why:** Catches dead code and common mistakes consistently. (Item 4.)

## 29. Version control (git)
- **What:** The project is now a git repository with an initial commit on `main`.
- **How:** `git init`, a hardened `.gitignore` that excludes **secrets** (`.env`, `client/.env`) while keeping the `.env.example` templates, plus `node_modules`, `client/dist`, `data/` and logs. Verified no secret or database file was staged before committing.
- **Why:** History, rollback and review are prerequisites for everything in section A. (Item 3; also keeps secrets out of version control, part of item 18.)

## 30. CI pipeline + dependency scanning
- **What:** A GitHub Actions workflow and Dependabot config.
- **How:** `.github/workflows/ci.yml` runs on every push/PR: `npm ci` → lint → test → build, then a non-blocking `npm audit`. `.github/dependabot.yml` opens weekly PRs for npm and GitHub-Actions updates (dev dependencies grouped). These files are inert until the repo is pushed to GitHub, so they add nothing to the running app.
- **Why:** Automated build/test on every change and automated patching of vulnerable dependencies. (Items 2 and 17.)

## 31. Health-check endpoint
- **What:** `GET /api/health` returns service status, a database ping, uptime and a timestamp (200 when healthy, 503 if the DB is unreachable). No auth required.
- **How:** A small handler added ahead of the authenticated routes; it runs `SELECT 1` to confirm the database is reachable. Purely additive — existing routes are untouched.
- **Why:** Load balancers, container orchestrators and uptime monitors need a cheap liveness/readiness probe. (Item 23.)

## 32. Audit log (non-blocking)
- **What:** An append-only `audit_log` table records sensitive actions — logins (success + failure), Google sign-in, registration, password changes, course create/delete and sheet (mark) saves — with the professor, email, action, a short detail and client IP.
- **How:** A new table in the schema (created with `CREATE TABLE IF NOT EXISTS`, so existing databases gain it automatically) and a tiny `server/audit.js` helper. Every audit write is wrapped in `try/catch` and called **after** the operation succeeds, so auditing can never slow down or break the action it records. Verified the table is created in the live database and that a real registration is logged.
- **Why:** Accountability and incident investigation for a system holding student grades. (Item 20.)

## 33. Automated database backups
- **What:** `npm run db:backup` writes a consistent, timestamped snapshot to `data/backups/` and keeps the most recent 10 (configurable via `BACKUP_KEEP`).
- **How:** `server/backup-db.js` uses SQLite's `VACUUM INTO` (opened read-only), which produces a clean, fully-checkpointed copy even while the app runs in WAL mode — safer than a plain file copy. Ready to run from cron/Task Scheduler.
- **Why:** Losing a term's grades would be catastrophic; a one-command, scriptable backup is the baseline. (Item 24.)

## 34. Containerization (Docker)
- **What:** A `Dockerfile`, `.dockerignore` and `docker-compose.yml` to build and run the whole app in one container (`docker compose up --build` → http://localhost:4000).
- **How:** A multi-stage image builds the Vite client, then runs the Express server with production dependencies only; the SQLite database lives on a named volume so it survives restarts, and a container `HEALTHCHECK` hits `/api/health`. Google client vars are passed as build args. (Build files only — they don't affect `npm run dev`/`npm start`.)
- **Why:** Reproducible deployment instead of "runs on my machine". (Item 25.)

## 35. OpenAPI specification
- **What:** `docs/openapi.yaml` documents every endpoint (auth, courses, sheet, sessions, dashboard, health), the cookie-auth + CSRF scheme, request/response shapes and status codes.
- **How:** A hand-written OpenAPI 3.0 spec kept in step with the actual routes; it can be viewed in any Swagger/Redoc viewer.
- **Why:** A clear API contract for clients and reviewers. (Item 26.)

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
- **Put the project under git** and push to a repo (prerequisite for most of section A).
- **Add an audit log** of mark changes (item 20) and, if very large roster files are expected,
  server-side Excel parsing as a fallback to the current client-side import.
- **Add a minimal test suite** for `server/selection.js` (pure, easy to test) and a couple of API
  integration tests (item 1) — the highest value-per-effort item on this list.
