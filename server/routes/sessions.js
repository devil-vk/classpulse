import { Router } from 'express';
import { db } from '../db.js';
import { HttpError, badRequest } from '../http.js';
import { computePerformance, createSession, sessionPicks } from '../selection.js';

const router = Router();

/** Viva history: every class session with its picks, plus a per-student summary. */
router.get('/', (req, res) => {
  const sessions = db
    .prepare('SELECT id, created_at FROM class_sessions WHERE course_id = ? ORDER BY id DESC')
    .all(req.course.id)
    .map((s) => ({ ...s, picks: sessionPicks(s.id) }));

  const students = computePerformance(req.course).map((p) => ({
    id: p.id,
    roll_no: p.roll_no,
    name: p.name,
    vivaAsked: p.vivaAsked,
    vivaCorrect: p.vivaCorrect,
    vivaPct: p.vivaPct,
    lastAsked: p.lastAsked,
    score: p.score,
  }));

  res.json({ sessions, students });
});

/** Start a new class session: picks the next 10% of the class. */
router.post('/', (req, res) => {
  res.status(201).json({ id: createSession(req.course) });
});

function findSession(req) {
  const session = db
    .prepare('SELECT id FROM class_sessions WHERE id = ? AND course_id = ?')
    .get(Number(req.params.sessionId), req.course.id);
  if (!session) throw new HttpError(404, 'Class session not found');
  return session;
}

function findPick(req, session) {
  const studentId = Number(req.params.studentId);
  const pick = db.prepare('SELECT 1 FROM session_picks WHERE session_id = ? AND student_id = ?').get(session.id, studentId);
  if (!pick) throw new HttpError(404, 'That student was not picked in this session');
  return studentId;
}

router.delete('/:sessionId', (req, res) => {
  db.prepare('DELETE FROM class_sessions WHERE id = ?').run(findSession(req).id);
  res.status(204).end();
});

/** Record the professor's ✓ / ✗ for a picked student. Body: { correct: boolean } */
router.put('/:sessionId/responses/:studentId', (req, res) => {
  const session = findSession(req);
  const studentId = findPick(req, session);
  if (typeof req.body?.correct !== 'boolean') throw badRequest('"correct" must be true or false');
  db.prepare(`
    INSERT INTO viva_responses (session_id, student_id, correct) VALUES (?, ?, ?)
    ON CONFLICT (session_id, student_id)
    DO UPDATE SET correct = excluded.correct, created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  `).run(session.id, studentId, req.body.correct ? 1 : 0);
  res.status(204).end();
});

router.delete('/:sessionId/responses/:studentId', (req, res) => {
  const session = findSession(req);
  const studentId = findPick(req, session);
  db.prepare('DELETE FROM viva_responses WHERE session_id = ? AND student_id = ?').run(session.id, studentId);
  res.status(204).end();
});

export default router;
