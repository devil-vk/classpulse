// Loads key=value pairs from the project's .env into process.env, if the file exists.
// Done in code (rather than node's --env-file flag) because `--env-file` + `--watch`
// trigger an infinite restart loop during development. Values already set in the real
// environment win, matching --env-file semantics. Imported first in index.js so the
// variables are available before any other module reads process.env.
import fs from 'node:fs';

const file = process.env.ENV_FILE ? new URL(process.env.ENV_FILE, import.meta.url) : new URL('../.env', import.meta.url);

try {
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!key || process.env[key] !== undefined) continue; // real env wins
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
} catch {
  // No .env file (or unreadable) — that's fine, everything falls back to defaults.
}
