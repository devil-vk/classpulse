# ClassPulse: Project Context (for starting a new chat)

> **How to use this file:** at the start of a new chat, paste this file in (or ask Claude to read
> `PROJECT_CONTEXT.md` and `README.md` in the project folder). It summarises everything built and decided
> in earlier chats, so the new chat can continue without re-explaining.
> Tip: in Claude Code, copying this file to `CLAUDE.md` in the project root makes it load automatically in every new session.

---

## 1. Who / what

- **Owner:** a student building a **capstone project** at **IIT Hyderabad**. The project will be shown to a professor.
- **Location:** `/Users/vamsi/Desktop/Capstone Project` (macOS). This is **not a git repository yet**.
- **App name:** ClassPulse, a professor portal.

### Original requirements (from the student)
1. A **web login page** for professors.
2. After login, show the **courses the professor teaches**. The professor can **add** a course and **delete** one with **double verification** ("Do you really want to delete this course?").
3. Inside a course, a **nav bar**:
   - **Dashboard** (1st): basic course info (number of students etc.) and, most importantly, **viva picks**.
   - **Student Data** (2nd): an **Excel-like sheet** with name, roll number, and one column per assignment.
     - **Add column** asks for the **assignment name** and **max score**.
     - It is a static, view-only sheet until the professor clicks a **global Edit**; then names, roll numbers and marks are all editable.
4. **Viva selection on the dashboard:** pick **10% of the class** each time.
   - **5%** are the **poorest performers**, based on the marks in the sheet.
   - **5%** are chosen by **round robin** from the remaining students.
   - **If no marks exist yet,** every pick is round robin.
5. During the live offline class, the professor clicks a picked student. A **card** shows the name and roll number with **✓ and ✗** buttons, depending on whether the student answered the viva question. These answers must **also be used to evaluate students**.

### Later additions
- A **detailed explanation** of the architecture and security was given in chat; it's summarised in sections 5 and 8 below.
- **Profile section:** clicking the professor's name (top-right) opens a menu with My profile, Edit profile and Sign out. **Edit profile can change only the name, never the sign-in email.**
- **Logo:** the student wanted the **IIT Hyderabad emblem** as the active logo, with the original **ClassPulse logo kept but commented out**, so both can be shown to the professor.

---

## 2. Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 19, React Router (`react-router` package, data router via `createBrowserRouter`), Vite, plain CSS (light and dark themes via `prefers-color-scheme`) |
| Backend | Node.js + Express 5 (ES modules) |
| Database | SQLite via Node's built-in **`node:sqlite`** (`DatabaseSync`), so there are no native modules. DB file: `data/classpulse.db` |
| Auth | scrypt password hashing (Node `crypto`) and JWTs (`jsonwebtoken`, 7-day expiry, sent as a `Bearer` header, token kept in `localStorage`) |
| Dev tooling | `concurrently` runs the API and Vite together |

- Requires **Node ≥ 22.13**. The machine has Node 26.3 and npm 11.
- Brand colour is indigo `#4f46e5`. The IITH logo navy is `#002295`.

## 3. Running it

```bash
npm install
npm run seed     # resets the demo account: demo@classpulse.edu / demo1234 (CS301: 40 students with marks; CS402: 30 students, no marks)
npm run dev      # API → http://localhost:4000 , web → http://localhost:5173 (Vite proxies /api to 4000)
npm run build && npm start   # production: one Express server on :4000 serves the API and client/dist
```
Optional environment variables: `PORT`, `DB_PATH`, `JWT_SECRET` (if unset, a random secret is generated into `data/.jwt-secret`).

**Environment quirk:** the Claude desktop app's preview launcher (`.claude/launch.json`) **cannot start servers in this folder**, because macOS privacy rules block it from the Desktop folder (`EPERM uv_cwd`). Instead, run `npm run dev` from a shell (or as a background Bash command), then open `http://localhost:5173` in the browser pane by URL.

---

## 4. File map

```
package.json, vite.config.js (root: 'client', proxy /api → :4000), README.md, PROJECT_CONTEXT.md, .gitignore (node_modules, client/dist, data)
server/
  index.js        Express app; mounts /api/auth and /api/courses (requireAuth); central error handler; serves client/dist in prod
  db.js           schema (CREATE TABLE IF NOT EXISTS), PRAGMA foreign_keys/WAL, tx() transaction helper
  http.js         HttpError, badRequest(), text() (trimmed-string helper)
  auth.js         hashPassword/verifyPassword (scrypt + salt, timingSafeEqual), signToken, publicProfessor, requireAuth
  selection.js    computePerformance, pickPlan, selectStudents (pure function), createSession, sessionPicks
  seed.js         demo data (deterministic pseudo-random marks)
  routes/
    auth.js       POST /register, POST /login, GET /me, PATCH /me (name only; rejects email change)
    courses.js    GET/POST /courses; per-course router at /courses/:courseId (ownership check) → GET/PATCH/DELETE, mounts below
    dashboard.js  GET /courses/:id/dashboard
    sheet.js      GET/PUT /courses/:id/sheet (whole sheet saved in one transaction)
    sessions.js   GET/POST /courses/:id/sessions, DELETE /sessions/:sid, PUT/DELETE /sessions/:sid/responses/:studentId
client/
  index.html      favicon: IITH (active) + ClassPulse (commented out)
  src/
    main.jsx      routes: /login, /courses, /profile, /courses/:id/{dashboard,students,viva,settings}
    api.js        fetch wrapper (adds Bearer token; on 401 clears token and fires 'auth:logout')
    auth.jsx      AuthProvider (login, register, updateProfile, logout) + RequireAuth guard
    format.js     fmtPct, fmtDate, scoreTone, isToday, initials (skips Dr./Prof. etc.)
    sheet.js      sheetToDraft, validateDraft, isBlankRow, draftToPayload, compareRoll
    styles.css    design tokens (--brand, --logo-color, …), all component styles, responsive rules
    components/
      AppHeader.jsx     logo + UserMenu dropdown (My profile / Edit profile / Sign out)
      Logo.jsx          IITHMark (active) and ClassPulseMark (commented out); <Logo size onDark>
      icons.jsx         inline SVG icon set
      ui.jsx            Button, Modal, ConfirmDialog, Field, EmptyState, Spinner, ToastProvider/useToast
      CourseDialogs.jsx CourseFormModal, DeleteCourseDialog (two-step: confirm → type course code)
    pages/
      LoginPage.jsx, CoursesPage.jsx, ProfilePage.jsx, CourseLayout.jsx (course header + nav tabs),
      DashboardPage.jsx, SheetPage.jsx, VivaHistoryPage.jsx, SettingsPage.jsx
```

---

## 5. Data model (SQLite)

- `professors(id, name, email UNIQUE NOCASE, password_hash "salt:hash", created_at)`
- `courses(id, professor_id, code, name, section, semester, viva_weight 0–100 default 30, rr_cursor TEXT, created_at)`, with `UNIQUE(professor_id, code, section)`
- `students(id, course_id, roll_no NOCASE, name)`, with `UNIQUE(course_id, roll_no)`
- `assessments(id, course_id, name, max_score > 0, position)`: one row per sheet column
- `marks(student_id, assessment_id, score)`, primary key on both columns
- `class_sessions(id, course_id, created_at)`: one set of viva picks per lecture
- `session_picks(session_id, student_id, category 'attention'|'rotation', position)`
- `viva_responses(session_id, student_id, correct 0|1, created_at)`, primary key on both columns
- All foreign keys use `ON DELETE CASCADE`. Timestamps are ISO UTC strings.

## 6. Core algorithm (`server/selection.js`)

- **marks%** = obtained ÷ max, counting only assessments that **have a mark**. A blank means "not graded yet"; 0 is a real zero.
- **viva%** = correct ÷ asked, across all sessions.
- **overall** = `(100−w)% × marks% + w% × viva%`, where `w = course.viva_weight` (default 30, editable in Settings). If only one of the two exists, it is used on its own. If neither exists, the score is `null`.
- **pickPlan(n, scored):**
  - `total = max(1, round(0.10·n))`
  - `attention = min(ceil(total/2), scored)`, or 0 when nobody has a score
  - `rotation = total − attention`
- **Attention picks:** lowest overall score first. Ties go to whoever was asked fewer vivas, then to roll order.
- **Rotation picks:**
  - Walk the class in natural roll-number order, starting after `rr_cursor` (the roll number of the last rotation pick). The cursor is a roll number, not an index, so adding or removing students doesn't break it.
  - Skip the attention picks, wrap around at the end, then save the new cursor.
- **Saving:** `createSession` stores the session, its picks and the new cursor in one transaction.
- **Dashboard behaviour:**
  - The first visit with a roster auto-creates a session.
  - The **"New class session"** button picks a fresh set.
  - A banner appears if the current picks are from an earlier day.
- **Verified:** 30 students with no marks gave picks 001–003, 004–006 … 028–030, then wrapped to 001. With marks, the two weakest students were always picked, and round robin skipped them.

## 7. Feature details worth remembering

- **Student sheet:**
  - View mode is a static table with sorting, search, a class-average footer, computed columns (Total, Marks %, Viva, Overall) and CSV export.
  - **Edit** turns the whole sheet into a draft. You can add or remove students, and add, rename or delete columns (dialog asks for name + max score).
  - Excel-style editing: **paste a block** copied from Excel or Sheets (adds rows automatically), and Enter/↑/↓ move between rows.
  - Validation runs on every keystroke and bad cells are highlighted. Save is blocked until they're fixed. Cancel asks for confirmation.
  - Unsaved changes are protected by `useBlocker` (in-app navigation) and `beforeunload` (closing the tab).
  - Save sends the **full sheet** with `PUT`. The server validates everything, then diffs and writes in one transaction. Roll numbers are first parked as `~tmp~<id>` so swaps don't break the unique constraint.
- **Viva card (dashboard):**
  - Shows avatar, name, roll number, category badge, and Overall / Marks / Viva figures, plus large ✓ Correct / ✗ Incorrect buttons and "Clear this answer".
  - Responses are allowed only for students picked in that session.
- **Viva History:** a list of sessions with ✓/✗ chips (a dot marks attention picks), a per-student viva table, and session delete.
- **Settings:** edit course details, a viva-weight slider with a preview bar, and a danger zone (the same two-step delete).
- **Profile (`/profile`):**
  - Shows the details card (name, locked email tagged "Sign-in ID", member since) and teaching stats (courses, students, assessments) with a course list.
  - **Edit profile** changes the name only. The email input is disabled with a lock icon.
  - The server rejects email changes with "Your sign-in email cannot be changed".
  - After saving, the header updates instantly through the auth context.
- **Logo switching:**
  - The IITH emblem was redrawn as SVG from the student's PNG: six mirrored panels, viewBox `50 21 434 332`.
  - It is navy in light mode, light tint `#9fb0ff` in dark mode, and white on the dark login panel (`onDark`).
  - To switch to ClassPulse, uncomment `ClassPulseMark` in `Logo.jsx`, swap the `return` line in `<Logo>`, and swap the favicon in `client/index.html`. Both options were verified to build.

## 8. Security summary

**In place:**
- scrypt + per-user salt, compared with `timingSafeEqual`.
- JWTs signed with HS256 using a random 48-byte secret (file mode 600), 7-day expiry.
- `requireAuth` on all course routes.
- **Ownership checks:** queries use `WHERE id=? AND professor_id=?`, and other professors get a 404.
- Sessions are scoped to their course, and responses to the session's picks.
- Parameterised SQL everywhere (no SQL injection).
- React output escaping (no `dangerouslySetInnerHTML`).
- Full server-side validation.
- The same login error for a wrong email or a wrong password.
- A generic message for 500 errors.
- Transactions, foreign-key cascades and CHECK/UNIQUE constraints.
- 2 MB JSON body limit; `data/` is gitignored.
- Email locked server-side.

**Known gaps (useful as "future work" in the report; offered but NOT yet implemented):**
1. Token in `localStorage`; httpOnly cookie + CSRF protection would be better.
2. No login rate limiting (e.g. `express-rate-limit`).
3. Open registration; should restrict to the institution's email domain, admin approval or SSO.
4. Weak password policy (minimum 6 characters).
5. No HTTPS by itself; needs a TLS proxy in deployment.
6. No `helmet` / CSP headers.
7. No server-side token revocation.
8. **CSV formula injection** in export (cells starting with `= + - @`).
9. No audit log of mark changes.
10. Last write wins on concurrent edits.
11. Student data privacy (backups, encryption, retention).

## 9. Conventions used in the code

- ES modules everywhere. Server SQL uses `?` placeholders only (node:sqlite rejects booleans and `undefined`, so convert to 1/0 or null).
- Express 5: a sync `throw new HttpError(status, msg)` inside a route is caught by the central error handler.
- Client calls go through `api(path, { method, body })`. Toasts via `useToast()(message, 'success'|'info'|'error')`.
- Colours are CSS variables in `:root`, with a dark-mode override block. Score tones: `<40` danger, `<60` warning, `<75` neutral, otherwise good.
- Comments are sparse and explain *why*; code style matches the existing files.

## 10. Possible next steps (not started)

- Implement security fixes 2 (rate limit), 6 (helmet) and 8 (CSV injection). These were offered as quick wins.
- Turn the architecture and security explanation into a formatted report or document with diagrams for the capstone submission.
- `git init` and make a first commit.
- Ideas: CSV/Excel roster import button, the ability to ask an unpicked student, change-password on the profile page, a profile photo.
