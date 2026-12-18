import { useEffect, useState } from 'react';

// Shows a small fixed banner while the API layer is retrying through a free-tier cold start
// (the server was idle and is waking up — see api.js, which dispatches the `api:waking` event).
// It never blocks anything; it just reassures the user during the one-time ~50s wake-up so they
// don't see a request as "failed". On a warm server this never appears.
export default function ColdStartBanner() {
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    const onWaking = (e) => setWaking(Boolean(e.detail?.active));
    window.addEventListener('api:waking', onWaking);
    return () => window.removeEventListener('api:waking', onWaking);
  }, []);

  if (!waking) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        padding: '0.65rem 1rem',
        textAlign: 'center',
        fontSize: '0.9rem',
        fontWeight: 500,
        color: '#ffffff',
        background: '#4f46e5',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
      }}
    >
      Waking up the server… this can take up to a minute on the free plan. Please wait — your request will go through automatically.
    </div>
  );
}
