import { Router } from 'express';
import { db, tx } from '../db.js';
import { badRequest, text } from '../http.js';
import { computePerformance } from '../selection.js';
import { audit } from '../audit.js';

const router = Router();

export function loadSheet(course) {
  const assessments = db
    .prepare('SELECT id, name, max_score, position FROM assessments WHERE course_id = ? ORDER BY position, id')
    .all(course.id);

  const marksByStudent = new Map();
  for (const m of db.prepare(`
    SELECT m.student_id, m.assessment_id, m.score
    FROM marks m JOIN students s ON s.id = m.student_id
    WHERE s.course_id = ?
  `).all(course.id)) {
    if (!marksByStudent.has(m.student_id)) marksByStudent.set(m.student_id, {});
    marksByStudent.get(m.student_id)[m.assessment_id] = m.score;
  }

  const students = computePerformance(course).map((p) => ({
    id: p.id,
    roll_no: p.roll_no,
    name: p.name,
    marks: marksByStudent.get(p.id) ?? {},
    marksObtained: p.marksObtained,
    marksPct: p.marksPct,
    vivaAsked: p.vivaAsked,
    vivaCorrect: p.vivaCorrect,
    score: p.score,
  }));

  return { assessments, students, vivaWeight: course.viva_weight };
}

router.get('/', (req, res) => res.json(loadSheet(req.course)));

/**
 * Save the whole sheet in one go (the client edits a draft and submits it).
 * Body: {
 *   assessments: [{ key, id?, name, max_score }]            – full ordered column list
 *   students:    [{ id?, roll_no, name, marks: { [key]: number|null } }]  – full row list
 * }
 * Existing columns/rows missing from the payload are deleted.
 */
router.put('/', (req, res) => {
  const course = req.course;
  const body = req.body ?? {};
  if (!Array.isArray(body.assessments) || !Array.isArray(body.students)) throw badRequest('Invalid sheet data');

  const existingA = new Set(db.prepare('SELECT id FROM assessments WHERE course_id = ?').all(course.id).map((r) => r.id));
  const existingS = new Set(db.prepare('SELECT id FROM students WHERE course_id = ?').all(course.id).map((r) => r.id));

  const keys = new Set();
  const seenA = new Set();
  const assessments = body.assessments.map((a, i) => {
    const key = text(a?.key);
    const name = text(a?.name);
    const max = Number(a?.max_score);
    const id = a?.id == null ? null : Number(a.id);
    if (!key || keys.has(key)) throw badRequest(`Column ${i + 1} has an invalid key`);
    if (!name) throw badRequest(`Column ${i + 1} needs an assignment name`);
    if (name.length > 60) throw badRequest(`Column name "${name}" is too long`);
    if (!Number.isFinite(max) || max <= 0 || max > 100000) throw badRequest(`"${name}" needs a max score greater than 0`);
    if (id != null && (!existingA.has(id) || seenA.has(id))) throw badRequest(`Column "${name}" is out of date — reload the page`);
    keys.add(key);
    if (id != null) seenA.add(id);
    return { key, id, name, max };
  });
  const columnByKey = new Map(assessments.map((a) => [a.key, a]));

  const rolls = new Set();
  const seenS = new Set();
  const students = body.students.map((s, i) => {
    const roll = text(s?.roll_no);
    const name = text(s?.name);
    const id = s?.id == null ? null : Number(s.id);
    const where = `Row ${i + 1}${roll ? ` (${roll})` : ''}`;
    if (!roll) throw badRequest(`${where}: roll number is required`);
    if (!name) throw badRequest(`${where}: student name is required`);
    if (roll.length > 40 || name.length > 120) throw badRequest(`${where}: value is too long`);
    if (rolls.has(roll.toLowerCase())) throw badRequest(`Roll number "${roll}" appears more than once`);
    if (id != null && (!existingS.has(id) || seenS.has(id))) throw badRequest(`${where} is out of date — reload the page`);
    rolls.add(roll.toLowerCase());
    if (id != null) seenS.add(id);

    const marks = [];
    for (const [key, value] of Object.entries(s?.marks ?? {})) {
      const column = columnByKey.get(key);
      if (!column || value === null || value === '') continue;
      const score = Number(value);
      if (!Number.isFinite(score) || score < 0 || score > column.max) {
        throw badRequest(`${where}: "${column.name}" must be between 0 and ${column.max}`);
      }
      marks.push([key, score]);
    }
    return { id, roll, name, marks };
  });

  tx(() => {
    const deleteA = db.prepare('DELETE FROM assessments WHERE id = ?');
    for (const id of existingA) if (!seenA.has(id)) deleteA.run(id);

    const updateA = db.prepare('UPDATE assessments SET name = ?, max_score = ?, position = ? WHERE id = ?');
    const insertA = db.prepare('INSERT INTO assessments (course_id, name, max_score, position) VALUES (?, ?, ?, ?)');
    const idByKey = new Map();
    assessments.forEach((a, position) => {
      if (a.id != null) {
        updateA.run(a.name, a.max, position, a.id);
        idByKey.set(a.key, a.id);
      } else {
        idByKey.set(a.key, Number(insertA.run(course.id, a.name, a.max, position).lastInsertRowid));
      }
    });

    const deleteS = db.prepare('DELETE FROM students WHERE id = ?');
    for (const id of existingS) if (!seenS.has(id)) deleteS.run(id);

    // Park roll numbers on unique placeholders first so swaps (A↔B) don't trip the UNIQUE constraint.
    db.prepare(`UPDATE students SET roll_no = '~tmp~' || id WHERE course_id = ?`).run(course.id);
    const updateS = db.prepare('UPDATE students SET roll_no = ?, name = ? WHERE id = ?');
    const insertS = db.prepare('INSERT INTO students (course_id, roll_no, name) VALUES (?, ?, ?)');

    db.prepare('DELETE FROM marks WHERE student_id IN (SELECT id FROM students WHERE course_id = ?)').run(course.id);
    const insertMark = db.prepare('INSERT INTO marks (student_id, assessment_id, score) VALUES (?, ?, ?)');

    for (const s of students) {
      let id = s.id;
      if (id != null) updateS.run(s.roll, s.name, id);
      else id = Number(insertS.run(course.id, s.roll, s.name).lastInsertRowid);
      for (const [key, score] of s.marks) insertMark.run(id, idByKey.get(key), score);
    }
  });

  audit(req, 'sheet_save', {
    professorId: req.professor.id,
    email: req.professor.email,
    detail: `${course.code}: ${students.length} students, ${assessments.length} columns`,
  });
  res.json(loadSheet(course));
});

export default router;
