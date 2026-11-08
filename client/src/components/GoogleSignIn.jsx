import { useEffect, useRef, useState } from 'react';

// Configure in client/.env as VITE_GOOGLE_CLIENT_ID (see .env.example). When unset, the button
// is hidden and the app falls back to email + password. VITE_GOOGLE_HD optionally restricts the
// Google account chooser to a hosted domain (the server enforces the domain regardless).
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const HOSTED_DOMAIN = import.meta.env.VITE_GOOGLE_HD;

let gsiPromise;
function loadGsi() {
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('load failed'));
    document.head.appendChild(s);
  });
  return gsiPromise;
}

// Start fetching the Google script as soon as this module is parsed (while React renders),
// instead of waiting for the component's effect — this is what makes the button appear quickly.
if (CLIENT_ID && typeof window !== 'undefined') loadGsi().catch(() => {});

export default function GoogleSignIn({ onCredential, onError }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!CLIENT_ID) return undefined;
    let cancelled = false;
    loadGsi()
      .then(() => {
        if (cancelled || !window.google?.accounts?.id || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: (resp) => onCredential?.(resp.credential),
          ...(HOSTED_DOMAIN ? { hd: HOSTED_DOMAIN } : {}),
        });
        window.google.accounts.id.renderButton(ref.current, {
          theme: 'outline', size: 'large', width: 320, text: 'signin_with', shape: 'pill',
        });
        setReady(true);
      })
      .catch(() => onError?.('Could not load Google sign-in. Check your connection and try again.'));
    return () => { cancelled = true; };
  }, [onCredential, onError]);

  if (!CLIENT_ID) return null;
  return (
    <div className="google-signin">
      <div className="auth-divider"><span>or</span></div>
      <div className="gsi-button">
        {/* Placeholder keeps the button's shape visible until Google's script renders the real one. */}
        {!ready && <div className="gsi-skeleton" aria-hidden="true" />}
        <div ref={ref} className={ready ? '' : 'gsi-hidden'} />
      </div>
    </div>
  );
}
