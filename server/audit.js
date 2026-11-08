import { db } from './db.js';

// Best-effort audit logging of sensitive actions. The golden rule here is that auditing must
// NEVER break (or even slow down the failure of) the operation it records: every write is
// wrapped in try/catch and silently gives up on error. The table itself is created in db.js.

let insert = null;
try {
  insert = db.prepare(
    'INSERT INTO audit_log (professor_id, email, action, detail, ip) VALUES (?, ?, ?, ?, ?)',
  );
} catch (err) {
  // If the table isn't there for some reason, disable auditing rather than crash the app.
  console.error('audit_log unavailable, auditing disabled:', err?.message);
}

/**
 * Record one audited action. Call it AFTER the operation has succeeded.
 * @param {object} req                Express request (used only for the client IP).
 * @param {string} action            Short action code, e.g. 'login', 'course_delete'.
 * @param {object} [meta]
 * @param {number|null} [meta.professorId]
 * @param {string|null} [meta.email]
 * @param {string|null} [meta.detail]
 */
export function audit(req, action, { professorId = null, email = null, detail = null } = {}) {
  if (!insert) return;
  try {
    insert.run(
      professorId == null ? null : Number(professorId),
      email == null ? null : String(email),
      String(action),
      detail == null ? null : String(detail),
      req?.ip == null ? null : String(req.ip),
    );
  } catch {
    /* auditing must never break a request */
  }
}
