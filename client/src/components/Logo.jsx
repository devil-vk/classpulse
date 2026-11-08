// ─────────────────────────────────────────────────────────────────────────────
// App logo — two options prepared to show the professor:
//
//   1. IIT Hyderabad emblem  (ACTIVE)
//   2. ClassPulse "pulse" mark (kept below, commented out)
//
// To switch to the ClassPulse mark:
//   a) uncomment `ClassPulseMark` below,
//   b) in <Logo>, comment the IITH line and uncomment the ClassPulse line,
//   c) swap the favicon in client/index.html the same way.
// ─────────────────────────────────────────────────────────────────────────────

/** IIT Hyderabad emblem: three mirrored panels on each side, like an open book. */
export function IITHMark({ size = 32, onDark = false }) {
  // viewBox is cropped tight around the panels; width keeps the emblem's ~1.3:1 ratio.
  return (
    <svg
      width={Math.round((size * 434) / 332)}
      height={size}
      viewBox="50 21 434 332"
      aria-hidden="true"
      className="logo-mark"
      fill={onDark ? '#ffffff' : 'var(--logo-color)'}
    >
      <polygon points="55,54 87,62 87,319 55,327" />
      <polygon points="98,41 129,52 129,328 98,340" />
      <polygon points="140,26 261,72 261,307 140,347" />
      <polygon points="272,72 393,26 393,347 272,307" />
      <polygon points="404,52 435,41 435,340 404,328" />
      <polygon points="446,62 478,54 478,327 446,319" />
    </svg>
  );
}

/* Option 2 — original ClassPulse mark (indigo tile with a pulse line).
export function ClassPulseMark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
      <rect width="32" height="32" rx="8" fill="var(--brand)" />
      <path d="M6 17h5l3-7 4 13 3-6h5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
*/

/** The logo used everywhere in the app (header, login page). */
export default function Logo({ size = 32, onDark = false }) {
  return <IITHMark size={size} onDark={onDark} />;
  // return <ClassPulseMark size={size} />;
}
