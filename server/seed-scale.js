// Scales the existing database (data/classpulse.db) to a realistic load without
// touching the app, the schema, or the original demo account.
//
//   npm run seed:scale              → PROF_COUNT (default 5000) professor accounts
//   PROF_COUNT=8000 npm run seed:scale
//
// Each generated professor gets 1-3 courses, 20-45 students per course, marks on
// most courses, and viva sessions on some. That is a few hundred thousand students
// and ~1M marks in total — enough to show the portal holding up well beyond its
// original 1-professor / 70-student demo.
//
// Notes
//  - All generated professors share ONE password (scrypt is deliberately slow, so
//    5000 unique hashes would take minutes). Sign in with any generated email and
//    the shared password below.
//  - Generated accounts use a dedicated email domain so the script is idempotent:
//    re-running first removes the previous scale run (cascades clean up the rest)
//    and leaves demo@classpulse.edu and any real accounts alone.
import { db, tx } from './db.js';
import { hashPassword } from './auth.js';

const PROF_COUNT = Number(process.env.PROF_COUNT ?? 5000);
const PASSWORD = process.env.SCALE_PASSWORD ?? 'pulse1234';
const DOMAIN = 'scale.classpulse.edu'; // tags generated accounts; never matches real ones
const BATCH = 200; // professors committed per transaction (keeps the WAL file in check)

// One shared hash for every generated professor. verifyPassword re-derives scrypt
// from the stored salt, so a reused salt:hash string still accepts PASSWORD.
const SHARED_HASH = hashPassword(PASSWORD);

const FIRST = ['Aarav', 'Ananya', 'Rohan', 'Diya', 'Karthik', 'Meera', 'Vikram', 'Sneha', 'Arjun', 'Priya',
  'Rahul', 'Kavya', 'Siddharth', 'Ishita', 'Nikhil', 'Pooja', 'Aditya', 'Neha', 'Varun', 'Lakshmi',
  'Harsha', 'Divya', 'Manoj', 'Swathi', 'Teja', 'Bhavana', 'Sai', 'Keerthi', 'Pranav', 'Sahithi',
  'Ravi', 'Anjali', 'Kiran', 'Nandini', 'Suresh', 'Tanvi', 'Gautam', 'Shreya', 'Vamsi', 'Pavani'];
const LAST = ['Reddy', 'Sharma', 'Rao', 'Iyer', 'Nair', 'Kumar', 'Patel', 'Gupta', 'Varma', 'Menon'];

// Distinct course codes so UNIQUE(professor_id, code, section) is never violated:
// each professor is given courses from DISTINCT subjects (shuffled, sliced).
const SUBJECTS = [
  ['CS301', 'Data Structures & Algorithms'], ['CS402', 'Operating Systems'],
  ['CS205', 'Database Management Systems'], ['CS310', 'Computer Networks'],
  ['CS350', 'Machine Learning'], ['CS420', 'Compiler Design'],
  ['EE201', 'Digital Logic Design'], ['EE305', 'Signals & Systems'],
  ['MA101', 'Calculus'], ['MA204', 'Linear Algebra'],
  ['PH102', 'Engineering Physics'], ['ME210', 'Thermodynamics'],
  ['CS150', 'Discrete Mathematics'], ['CS360', 'Artificial Intelligence'],
  ['CS410', 'Distributed Systems'], ['EC220', 'Microprocessors'],
];
const SEMESTERS = ['Spring 2026', 'Fall 2026'];
const ASSESSMENT_POOL = [['Assignment 1', 10], ['Quiz 1', 20], ['Assignment 2', 10],
  ['Mid-term', 50], ['Quiz 2', 20], ['Lab Eval', 25], ['Project', 40], ['End-sem', 100]];

// Deterministic RNG so a given PROF_COUNT always produces the same data.
let seed = 20260101;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const randint = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const shuffled = (arr) => arr.map((v) => [rand(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

const ins = {
  prof: db.prepare('INSERT INTO professors (name, email, password_hash) VALUES (?, ?, ?)'),
  course: db.prepare('INSERT INTO courses (professor_id, code, name, section, semester, rr_cursor) VALUES (?, ?, ?, ?, ?, ?)'),
  student: db.prepare('INSERT INTO students (course_id, roll_no, name) VALUES (?, ?, ?)'),
  assess: db.prepare('INSERT INTO assessments (course_id, name, max_score, position) VALUES (?, ?, ?, ?)'),
  mark: db.prepare('INSERT INTO marks (student_id, assessment_id, score) VALUES (?, ?, ?)'),
  session: db.prepare('INSERT INTO class_sessions (course_id) VALUES (?)'),
  pick: db.prepare('INSERT INTO session_picks (session_id, student_id, category, position) VALUES (?, ?, ?, ?)'),
  resp: db.prepare('INSERT INTO viva_responses (session_id, student_id, correct) VALUES (?, ?, ?)'),
};

const totals = { prof: 0, course: 0, student: 0, assessment: 0, mark: 0, session: 0 };

function makeCourse(profId, [code, name]) {
  const section = randint(0, 1) ? 'A' : 'B';
  const courseId = Number(ins.course.run(profId, code, name, section, SUBJECTS.length && SEMESTERS[randint(0, SEMESTERS.length - 1)], '').lastInsertRowid);
  totals.course++;

  // Roster.
  const yy = randint(21, 24);
  const dept = code.replace(/[0-9]/g, '');
  const n = randint(20, 45);
  const students = [];
  for (let i = 0; i < n; i++) {
    const roll = `${yy}${dept}${String(i + 1).padStart(3, '0')}`;
    const sId = Number(ins.student.run(courseId, roll, `${FIRST[randint(0, FIRST.length - 1)]} ${LAST[randint(0, LAST.length - 1)]}`).lastInsertRowid);
    students.push({ id: sId, roll });
    totals.student++;
  }

  // Marks on most courses (the rest stay un-graded, like the demo's second course).
  const graded = rand() < 0.65;
  if (graded) {
    const cols = shuffled(ASSESSMENT_POOL).slice(0, randint(3, 5));
    cols.forEach(([aName, max], position) => {
      const aId = Number(ins.assess.run(courseId, aName, max, position).lastInsertRowid);
      totals.assessment++;
      students.forEach((s, i) => {
        if (rand() < 0.08) return; // a few blanks = not graded yet
        const ability = i % 9 === 4 ? 0.25 + rand() * 0.15 : 0.55 + rand() * 0.4;
        const score = Math.round(Math.min(1, ability + (rand() - 0.5) * 0.15) * max * 2) / 2;
        ins.mark.run(s.id, aId, score);
        totals.mark++;
      });
    });
  }

  // Viva sessions on some courses so dashboards and history have data too.
  if (students.length && rand() < 0.35) {
    const pickCount = Math.max(1, Math.round(students.length * 0.1));
    for (let s = 0; s < randint(1, 2); s++) {
      const sessionId = Number(ins.session.run(courseId).lastInsertRowid);
      totals.session++;
      const picked = shuffled(students).slice(0, pickCount);
      picked.forEach((stu, i) => {
        const category = i < Math.ceil(pickCount / 2) && graded ? 'attention' : 'rotation';
        ins.pick.run(sessionId, stu.id, category, i);
        if (rand() < 0.85) ins.resp.run(sessionId, stu.id, rand() < 0.7 ? 1 : 0); // most picks answered
      });
      const last = picked.at(-1);
      if (last) db.prepare('UPDATE courses SET rr_cursor = ? WHERE id = ?').run(last.roll, courseId);
    }
  }
}

function makeProfessor(n) {
  const email = `prof${String(n).padStart(5, '0')}@${DOMAIN}`;
  const name = `Dr. ${FIRST[randint(0, FIRST.length - 1)]} ${LAST[randint(0, LAST.length - 1)]}`;
  const profId = Number(ins.prof.run(name, email, SHARED_HASH).lastInsertRowid);
  totals.prof++;
  const courses = shuffled(SUBJECTS).slice(0, randint(1, 3));
  courses.forEach((subject) => makeCourse(profId, subject));
}

// Idempotent: drop a previous scale run (FK cascades remove its courses/students/marks/...).
const removed = db.prepare(`DELETE FROM professors WHERE email LIKE ?`).run(`%@${DOMAIN}`).changes;
if (removed) console.log(`Removed ${removed} professor(s) from a previous scale run.`);

console.log(`Generating ${PROF_COUNT} professors (shared password: ${PASSWORD})...`);
const started = Date.now();
for (let start = 1; start <= PROF_COUNT; start += BATCH) {
  const end = Math.min(start + BATCH - 1, PROF_COUNT);
  tx(() => { for (let n = start; n <= end; n++) makeProfessor(n); });
  process.stdout.write(`\r  ${end}/${PROF_COUNT} professors...`);
}
db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // fold the WAL back into the main db file
db.exec('ANALYZE');                         // refresh query planner stats for the larger tables

const secs = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\nDone in ${secs}s.`);
console.table(totals);
console.log(`Sign in with e.g. prof00001@${DOMAIN} / ${PASSWORD}  (demo@classpulse.edu is untouched).`);
