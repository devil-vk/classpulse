export function fmtNumber(n, digits = 2) {
  if (n == null) return '—';
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: digits });
}

export function fmtPct(n) {
  return n == null ? '—' : `${n.toFixed(1)}%`;
}

/** Colour band for a percentage, shared by the sheet, dashboard and history. */
export function scoreTone(pct) {
  if (pct == null) return 'none';
  if (pct < 40) return 'danger';
  if (pct < 60) return 'warning';
  if (pct < 75) return 'neutral';
  return 'good';
}

export function fmtDate(iso, opts = { dateStyle: 'medium', timeStyle: 'short' }) {
  return iso ? new Intl.DateTimeFormat(undefined, opts).format(new Date(iso)) : '—';
}

export function isToday(iso) {
  return iso && new Date(iso).toDateString() === new Date().toDateString();
}

const TITLES = /^(dr|prof|professor|mr|mrs|ms|miss|sir)\.?$/i;

/** "Dr. Ramesh Kumar" → "RK" (honorifics are skipped). */
export function initials(name) {
  const words = name.split(/\s+/).filter(Boolean);
  const real = words.filter((w) => !TITLES.test(w));
  return (real.length ? real : words).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}
