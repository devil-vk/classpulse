import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.join(import.meta.dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(process.env.DB_PATH ?? path.join(DATA_DIR, 'classpulse.db'));

db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA journal_mode = WAL');

const NOW = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

db.exec(`
CREATE TABLE IF NOT EXISTS professors (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS courses (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  professor_id INTEGER NOT NULL REFERENCES professors(id) ON DELETE CASCADE,
  code         TEXT NOT NULL COLLATE NOCASE,
  name         TEXT NOT NULL,
  section      TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
  semester     TEXT NOT NULL DEFAULT '',
  -- Share (0-100) of the overall score that comes from in-class viva answers.
  viva_weight  INTEGER NOT NULL DEFAULT 30 CHECK (viva_weight BETWEEN 0 AND 100),
  -- Roll number of the last student picked by round robin; the next pick starts after it.
  rr_cursor    TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT ${NOW},
  UNIQUE (professor_id, code, section)
);

CREATE TABLE IF NOT EXISTS students (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  roll_no   TEXT NOT NULL COLLATE NOCASE,
  name      TEXT NOT NULL,
  UNIQUE (course_id, roll_no)
);

-- One row per sheet column (assignment, quiz, exam...).
CREATE TABLE IF NOT EXISTS assessments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  max_score  REAL NOT NULL CHECK (max_score > 0),
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS marks (
  student_id    INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  score         REAL NOT NULL,
  PRIMARY KEY (student_id, assessment_id)
);

-- A class session is one generated set of viva picks (typically one per lecture).
CREATE TABLE IF NOT EXISTS class_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id  INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE IF NOT EXISTS session_picks (
  session_id INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  category   TEXT NOT NULL CHECK (category IN ('attention', 'rotation')),
  position   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, student_id)
);

CREATE TABLE IF NOT EXISTS viva_responses (
  session_id INTEGER NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  correct    INTEGER NOT NULL CHECK (correct IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (session_id, student_id)
);

-- Append-only audit trail of sensitive actions (logins, course + mark changes, password changes).
-- Writing here is best-effort and never blocks the action it records (see server/audit.js).
CREATE TABLE IF NOT EXISTS audit_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at   TEXT NOT NULL DEFAULT ${NOW},
  professor_id INTEGER,
  email        TEXT,
  action       TEXT NOT NULL,
  detail       TEXT,
  ip           TEXT
);

CREATE INDEX IF NOT EXISTS idx_courses_professor ON courses(professor_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_professor ON audit_log(professor_id);
CREATE INDEX IF NOT EXISTS idx_students_course ON students(course_id);
CREATE INDEX IF NOT EXISTS idx_assessments_course ON assessments(course_id);
CREATE INDEX IF NOT EXISTS idx_marks_assessment ON marks(assessment_id);
CREATE INDEX IF NOT EXISTS idx_sessions_course ON class_sessions(course_id);
CREATE INDEX IF NOT EXISTS idx_viva_student ON viva_responses(student_id);
`);

/** Run fn inside a transaction; rolls back if it throws. */
export function tx(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
