// Remove generated/demo data from the database, leaving real accounts untouched.
//   npm run db:clean
//
// Deletes the demo professor (demo@classpulse.edu) and every bulk "scale" account
// (…@scale.classpulse.edu, created by `npm run seed:scale`). Foreign-key cascades clean up
// their courses, students, marks and viva sessions. The database is backed up first and then
// VACUUMed so the file shrinks back down. Idempotent — safe to run repeatedly.
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from './db.js';

const DEMO_EMAIL = 'demo@classpulse.edu';
const SCALE_DOMAIN = 'scale.classpulse.edu';

const dbFile = process.env.DB_PATH ?? path.join(DATA_DIR, 'classpulse.db');
if (fs.existsSync(dbFile)) {
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const backup = path.join(DATA_DIR, `classpulse.backup-${stamp}.db`);
  fs.copyFileSync(dbFile, backup);
  console.log(`Backed up database to ${backup}`);
}

const demo = db.prepare('SELECT COUNT(*) n FROM professors WHERE email = ?').get(DEMO_EMAIL).n;
const scale = db.prepare('SELECT COUNT(*) n FROM professors WHERE email LIKE ?').get(`%@${SCALE_DOMAIN}`).n;

db.exec('BEGIN');
try {
  db.prepare('DELETE FROM professors WHERE email = ?').run(DEMO_EMAIL);
  db.prepare('DELETE FROM professors WHERE email LIKE ?').run(`%@${SCALE_DOMAIN}`);
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
}

db.exec('VACUUM');
db.exec('ANALYZE');

const remaining = db.prepare('SELECT COUNT(*) n FROM professors').get().n;
console.log(`Removed ${demo} demo and ${scale} scale account(s). ${remaining} account(s) remain.`);
