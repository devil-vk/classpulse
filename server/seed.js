// Creates (or resets) a demo professor with two sample courses.
//   npm run seed   →   demo@classpulse.edu / demo1234
import { db, tx } from './db.js';
import { hashPassword } from './auth.js';

const EMAIL = 'demo@classpulse.edu';
const PASSWORD = 'demo1234';

const FIRST = ['Aarav', 'Ananya', 'Rohan', 'Diya', 'Karthik', 'Meera', 'Vikram', 'Sneha', 'Arjun', 'Priya',
  'Rahul', 'Kavya', 'Siddharth', 'Ishita', 'Nikhil', 'Pooja', 'Aditya', 'Neha', 'Varun', 'Lakshmi',
  'Harsha', 'Divya', 'Manoj', 'Swathi', 'Teja', 'Bhavana', 'Sai', 'Keerthi', 'Pranav', 'Sahithi',
  'Ravi', 'Anjali', 'Kiran', 'Nandini', 'Suresh', 'Tanvi', 'Gautam', 'Shreya', 'Vamsi', 'Pavani'];
const LAST = ['Reddy', 'Sharma', 'Rao', 'Iyer', 'Nair', 'Kumar', 'Patel', 'Gupta', 'Varma', 'Menon'];

// Deterministic pseudo-random so the demo looks the same every time.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

tx(() => {
  db.prepare('DELETE FROM professors WHERE email = ?').run(EMAIL);
  const profId = Number(
    db.prepare('INSERT INTO professors (name, email, password_hash) VALUES (?, ?, ?)')
      .run('Dr. Demo Professor', EMAIL, hashPassword(PASSWORD)).lastInsertRowid,
  );

  const addCourse = (code, name, section, semester) => Number(
    db.prepare('INSERT INTO courses (professor_id, code, name, section, semester) VALUES (?, ?, ?, ?, ?)')
      .run(profId, code, name, section, semester).lastInsertRowid,
  );
  const addStudents = (courseId, prefix, count) => Array.from({ length: count }, (_, i) => Number(
    db.prepare('INSERT INTO students (course_id, roll_no, name) VALUES (?, ?, ?)')
      .run(courseId, `${prefix}${String(i + 1).padStart(3, '0')}`, `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`)
      .lastInsertRowid,
  ));

  // Course 1: marks already entered.
  const ds = addCourse('CS301', 'Data Structures & Algorithms', 'A', 'Fall 2026');
  const dsStudents = addStudents(ds, '23CS', 40);
  const columns = [['Assignment 1', 10], ['Quiz 1', 20], ['Assignment 2', 10], ['Mid-term', 50]];
  columns.forEach(([name, max], position) => {
    const aId = Number(
      db.prepare('INSERT INTO assessments (course_id, name, max_score, position) VALUES (?, ?, ?, ?)')
        .run(ds, name, max, position).lastInsertRowid,
    );
    dsStudents.forEach((sId, i) => {
      const ability = i % 9 === 4 ? 0.25 + rand() * 0.15 : 0.55 + rand() * 0.4; // a few struggling students
      const score = Math.round(Math.min(1, ability + (rand() - 0.5) * 0.15) * max * 2) / 2;
      db.prepare('INSERT INTO marks (student_id, assessment_id, score) VALUES (?, ?, ?)').run(sId, aId, score);
    });
  });

  // Course 2: roster only, no marks yet → picks are pure round robin.
  const os = addCourse('CS402', 'Operating Systems', 'B', 'Fall 2026');
  addStudents(os, '22CS', 30);
});

console.log(`Demo data ready. Sign in with ${EMAIL} / ${PASSWORD}`);
