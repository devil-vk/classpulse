import { db, tx } from './db.js';
import { HttpError } from './http.js';

/** The share of the class picked each session, and how much of that goes to low performers. */
export const PICK_SHARE = 0.10;

export const compareRoll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

export function listStudents(courseId) {
  return db
    .prepare('SELECT id, roll_no, name FROM students WHERE course_id = ?')
    .all(courseId)
    .sort((a, b) => compareRoll(a.roll_no, b.roll_no));
}

/**
 * Per-student performance, ordered by roll number.
 *   marksPct  – marks obtained / max of the assessments that have a mark entered (blank = not graded yet)
 *   vivaPct   – correct / asked across all class sessions
 *   score     – weighted blend of the two using course.viva_weight; whichever exists if only one does
 */
export function computePerformance(course) {
  const students = listStudents(course.id);

  const marks = new Map(
    db.prepare(`
      SELECT m.student_id, SUM(m.score) AS got, SUM(a.max_score) AS max, COUNT(*) AS graded
      FROM marks m JOIN assessments a ON a.id = m.assessment_id
      WHERE a.course_id = ?
      GROUP BY m.student_id
    `).all(course.id).map((r) => [r.student_id, r]),
  );

  const viva = new Map(
    db.prepare(`
      SELECT v.student_id, COUNT(*) AS asked, SUM(v.correct) AS correct, MAX(v.created_at) AS last_asked
      FROM viva_responses v JOIN class_sessions s ON s.id = v.session_id
      WHERE s.course_id = ?
      GROUP BY v.student_id
    `).all(course.id).map((r) => [r.student_id, r]),
  );

  const w = course.viva_weight / 100;

  return students.map((s) => {
    const m = marks.get(s.id);
    const v = viva.get(s.id);
    const marksPct = m && m.max > 0 ? (m.got / m.max) * 100 : null;
    const vivaPct = v ? (v.correct / v.asked) * 100 : null;
    let score = null;
    if (marksPct != null && vivaPct != null) score = marksPct * (1 - w) + vivaPct * w;
    else score = marksPct ?? vivaPct;
    return {
      ...s,
      marksObtained: m?.got ?? null,
      marksMax: m?.max ?? null,
      graded: m?.graded ?? 0,
      marksPct,
      vivaAsked: v?.asked ?? 0,
      vivaCorrect: v?.correct ?? 0,
      vivaPct,
      lastAsked: v?.last_asked ?? null,
      score,
    };
  });
}

/**
 * How many students to pick: 10% of the class (at least 1). Half of that (rounded up)
 * goes to the lowest performers, the rest to round robin. With no performance data yet,
 * every pick is round robin.
 */
export function pickPlan(classSize, scoredCount) {
  if (classSize === 0) return { total: 0, attention: 0, rotation: 0 };
  const total = Math.max(1, Math.round(classSize * PICK_SHARE));
  const attention = Math.min(scoredCount > 0 ? Math.ceil(total / 2) : 0, scoredCount);
  return { total, attention, rotation: total - attention };
}

/**
 * Pure selection step (no DB access) so it can be reasoned about and tested in isolation.
 * @param perf     students ordered by roll number, each with a `score` (or null)
 * @param rrCursor roll number of the last round-robin pick ('' to start from the top)
 */
export function selectStudents(perf, rrCursor) {
  const n = perf.length;
  const scored = perf.filter((p) => p.score != null);
  const plan = pickPlan(n, scored.length);

  // 1. Lowest performers. Ties: fewer viva questions asked first, then roll order.
  const attention = [...scored]
    .sort((a, b) => a.score - b.score || a.vivaAsked - b.vivaAsked || compareRoll(a.roll_no, b.roll_no))
    .slice(0, plan.attention);
  const taken = new Set(attention.map((p) => p.id));

  // 2. Round robin over everyone else, resuming after the last student picked.
  //    Keyed by roll number (not index) so adding/removing students doesn't reset the rotation.
  let start = rrCursor ? perf.findIndex((p) => compareRoll(p.roll_no, rrCursor) > 0) : 0;
  if (start < 0) start = 0;
  const rotation = [];
  for (let i = 0; i < n && rotation.length < plan.rotation; i++) {
    const p = perf[(start + i) % n];
    if (!taken.has(p.id)) rotation.push(p);
  }
  const nextCursor = rotation.length ? rotation.at(-1).roll_no : rrCursor;

  return { plan, attention, rotation, nextCursor };
}

export function createSession(course) {
  const perf = computePerformance(course);
  if (perf.length === 0) throw new HttpError(400, 'Add students to the Student Data sheet first');

  const { attention, rotation, nextCursor } = selectStudents(perf, course.rr_cursor);

  return tx(() => {
    const sessionId = Number(
      db.prepare('INSERT INTO class_sessions (course_id) VALUES (?)').run(course.id).lastInsertRowid,
    );
    const insertPick = db.prepare(
      'INSERT INTO session_picks (session_id, student_id, category, position) VALUES (?, ?, ?, ?)',
    );
    attention.forEach((p, i) => insertPick.run(sessionId, p.id, 'attention', i));
    rotation.forEach((p, i) => insertPick.run(sessionId, p.id, 'rotation', attention.length + i));
    db.prepare('UPDATE courses SET rr_cursor = ? WHERE id = ?').run(nextCursor, course.id);
    return sessionId;
  });
}

/** Picks of one session, joined with each student's current performance and answer. */
export function sessionPicks(sessionId, perfById) {
  return db.prepare(`
    SELECT p.student_id, p.category, s.roll_no, s.name, v.correct
    FROM session_picks p
    JOIN students s ON s.id = p.student_id
    LEFT JOIN viva_responses v ON v.session_id = p.session_id AND v.student_id = p.student_id
    WHERE p.session_id = ?
    ORDER BY p.position
  `).all(sessionId).map((r) => {
    const perf = perfById?.get(r.student_id);
    return {
      student_id: r.student_id,
      roll_no: r.roll_no,
      name: r.name,
      category: r.category,
      response: r.correct == null ? null : r.correct === 1,
      score: perf?.score ?? null,
      marksPct: perf?.marksPct ?? null,
      vivaAsked: perf?.vivaAsked ?? 0,
      vivaCorrect: perf?.vivaCorrect ?? 0,
    };
  });
}
