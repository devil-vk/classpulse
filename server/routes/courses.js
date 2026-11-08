import { Router } from 'express';
import { db } from '../db.js';
import { HttpError, badRequest, text } from '../http.js';
import { audit } from '../audit.js';
import dashboardRoutes from './dashboard.js';
import sheetRoutes from './sheet.js';
import sessionRoutes from './sessions.js';

const router = Router();

const SUMMARY_SQL = `
  SELECT c.id, c.code, c.name, c.section, c.semester, c.viva_weight, c.created_at,
    (SELECT COUNT(*) FROM students s WHERE s.course_id = c.id) AS student_count,
    (SELECT COUNT(*) FROM assessments a WHERE a.course_id = c.id) AS assessment_count
  FROM courses c`;

const courseSummary = (id) => db.prepare(`${SUMMARY_SQL} WHERE c.id = ?`).get(id);

function readCourseFields(body) {
  const fields = {
    code: text(body?.code),
    name: text(body?.name),
    section: text(body?.section),
    semester: text(body?.semester),
  };
  if (!fields.code) throw badRequest('Course code is required');
  if (fields.code.length > 20) throw badRequest('Course code must be 20 characters or fewer');
  if (!fields.name) throw badRequest('Course name is required');
  if (fields.name.length > 120) throw badRequest('Course name is too long');
  if (fields.section.length > 40 || fields.semester.length > 40) throw badRequest('Section/semester is too long');
  return fields;
}

function assertUniqueCode(professorId, { code, section }, exceptId = 0) {
  const clash = db
    .prepare('SELECT 1 FROM courses WHERE professor_id = ? AND code = ? AND section = ? AND id <> ?')
    .get(professorId, code, section, exceptId);
  if (clash) {
    throw new HttpError(409, `You already have ${code}${section ? ` (section ${section})` : ''}`);
  }
}

router.get('/', (req, res) => {
  res.json(db.prepare(`${SUMMARY_SQL} WHERE c.professor_id = ? ORDER BY c.created_at DESC, c.id DESC`).all(req.professor.id));
});

router.post('/', (req, res) => {
  const fields = readCourseFields(req.body);
  assertUniqueCode(req.professor.id, fields);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO courses (professor_id, code, name, section, semester) VALUES (?, ?, ?, ?, ?)')
    .run(req.professor.id, fields.code, fields.name, fields.section, fields.semester);
  audit(req, 'course_create', { professorId: req.professor.id, email: req.professor.email, detail: fields.code });
  res.status(201).json(courseSummary(Number(lastInsertRowid)));
});

// Everything below operates on one course the signed-in professor owns.
const course = Router();

router.use('/:courseId', (req, res, next) => {
  const row = db
    .prepare('SELECT * FROM courses WHERE id = ? AND professor_id = ?')
    .get(Number(req.params.courseId), req.professor.id);
  if (!row) return next(new HttpError(404, 'Course not found'));
  req.course = row;
  next();
}, course);

course.get('/', (req, res) => res.json(courseSummary(req.course.id)));

course.patch('/', (req, res) => {
  const fields = readCourseFields({ ...req.course, ...req.body });
  let vivaWeight = req.course.viva_weight;
  if (req.body?.viva_weight !== undefined) {
    vivaWeight = Number(req.body.viva_weight);
    if (!Number.isInteger(vivaWeight) || vivaWeight < 0 || vivaWeight > 100) {
      throw badRequest('Viva weight must be a whole number from 0 to 100');
    }
  }
  assertUniqueCode(req.professor.id, fields, req.course.id);
  db.prepare('UPDATE courses SET code = ?, name = ?, section = ?, semester = ?, viva_weight = ? WHERE id = ?')
    .run(fields.code, fields.name, fields.section, fields.semester, vivaWeight, req.course.id);
  res.json(courseSummary(req.course.id));
});

course.delete('/', (req, res) => {
  db.prepare('DELETE FROM courses WHERE id = ?').run(req.course.id);
  audit(req, 'course_delete', { professorId: req.professor.id, email: req.professor.email, detail: req.course.code });
  res.status(204).end();
});

course.use('/dashboard', dashboardRoutes);
course.use('/sheet', sheetRoutes);
course.use('/sessions', sessionRoutes);

export default router;
