// npm run db:backup — write a consistent, timestamped snapshot of the database to data/backups/.
// Uses SQLite's `VACUUM INTO`, which produces a clean, fully-checkpointed copy even while the app
// is running in WAL mode (a plain file copy could miss un-checkpointed WAL pages). Read-only with
// respect to the live database. Keeps the most recent BACKUP_KEEP (default 10) snapshots.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.join(import.meta.dirname, '..', 'data');
const src = process.env.DB_PATH ?? path.join(DATA_DIR, 'classpulse.db');

if (!fs.existsSync(src)) {
  console.error(`No database found at ${src} — nothing to back up.`);
  process.exit(1);
}

const backupsDir = path.join(DATA_DIR, 'backups');
fs.mkdirSync(backupsDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(backupsDir, `classpulse-${stamp}.db`);

const db = new DatabaseSync(src, { readOnly: true });
db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
db.close();

// Retention: keep only the newest BACKUP_KEEP snapshots.
const keep = Math.max(1, Number(process.env.BACKUP_KEEP ?? 10));
const files = fs.readdirSync(backupsDir)
  .filter((f) => f.startsWith('classpulse-') && f.endsWith('.db'))
  .sort();
for (const f of files.slice(0, Math.max(0, files.length - keep))) {
  fs.rmSync(path.join(backupsDir, f), { force: true });
}

const { size } = fs.statSync(dest);
console.log(`Backup written: ${dest} (${(size / 1024).toFixed(0)} KB).`);
console.log(`Keeping the ${Math.min(files.length, keep)} most recent backup(s) in ${backupsDir}.`);
