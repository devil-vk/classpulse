import { Router } from 'express';
import { db } from '../db.js';
import { computePerformance, pickPlan, sessionPicks } from '../selection.js';

const router = Router();

const BANDS = [
  { label: 'Below 40%', min: 0, max: 40, tone: 'danger' },
  { label: '40 – 60%', min: 40, max: 60, tone: 'warning' },
  { label: '60 – 75%', min: 60, max: 75, tone: 'neutral' },
  { label: '75 – 90%', min: 75, max: 90, tone: 'good' },
  { label: '90 – 100%', min: 90, max: Infinity, tone: 'great' },
];

const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

router.get('/', (req, res) => {
  const course = req.course;
  const perf = computePerformance(course);
  const perfById = new Map(perf.map((p) => [p.id, p]));
  const scored = perf.filter((p) => p.score != null);

  const assessments = db.prepare(`
    SELECT a.id, a.name, a.max_score, AVG(m.score) AS avg_score, COUNT(m.score) AS graded
    FROM assessments a LEFT JOIN marks m ON m.assessment_id = a.id
    WHERE a.course_id = ?
    GROUP BY a.id
    ORDER BY a.position, a.id
  `).all(course.id);

  const vivaAsked = perf.reduce((n, p) => n + p.vivaAsked, 0);
  const vivaCorrect = perf.reduce((n, p) => n + p.vivaCorrect, 0);

  const session = db
    .prepare('SELECT id, created_at FROM class_sessions WHERE course_id = ? ORDER BY id DESC LIMIT 1')
    .get(course.id);

  res.json({
    stats: {
      students: perf.length,
      assessments: assessments.length,
      classAverage: average(perf.filter((p) => p.marksPct != null).map((p) => p.marksPct)),
      overallAverage: average(scored.map((p) => p.score)),
      belowForty: scored.filter((p) => p.score < 40).length,
      scoredStudents: scored.length,
      vivaAsked,
      vivaCorrect,
      vivaWeight: course.viva_weight,
    },
    distribution: BANDS.map(({ label, min, max, tone }) => ({
      label,
      tone,
      count: scored.filter((p) => p.score >= min && p.score < max).length,
    })),
    assessments,
    plan: pickPlan(perf.length, scored.length),
    session: session ? { ...session, picks: sessionPicks(session.id, perfById) } : null,
  });
});

export default router;
