import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Button, Field } from '../components/ui.jsx';
import { TargetIcon, GridIcon, CheckIcon } from '../components/icons.jsx';
import Logo from '../components/Logo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import GoogleSignIn from '../components/GoogleSignIn.jsx';

export default function LoginPage() {
  const { status, login, register, googleLogin } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState(null); // { token, question } once a captcha is required
  const [captchaAnswer, setCaptchaAnswer] = useState('');

  if (status === 'authed') return <Navigate to={location.state?.from ?? '/courses'} replace />;

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const refreshCaptcha = async () => {
    try {
      setCaptcha(await api('/auth/captcha'));
      setCaptchaAnswer('');
    } catch {
      setCaptcha(null);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(form.email, form.password, captcha ? { token: captcha.token, answer: captchaAnswer } : undefined);
      } else {
        await register(form);
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
      if (err.data?.captchaRequired) await refreshCaptcha();
    }
  };

  const onGoogle = async (credential) => {
    setError('');
    setBusy(true);
    try {
      await googleLogin(credential);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const switchMode = (next) => { setMode(next); setError(''); setCaptcha(null); };

  return (
    <div className="auth-page">
      <aside className="auth-hero">
        <div className="brand brand-light"><Logo size={36} onDark /><span>ClassPulse</span></div>
        <div>
          <h1>Know who needs you, <br />before the lecture ends.</h1>
          <ul className="auth-points">
            <li><GridIcon /> Keep marks for every assignment in one clean sheet</li>
            <li><TargetIcon /> Get 10% of the class picked for viva each session, weakest students first</li>
            <li><CheckIcon /> Tap ✓ or ✗ as they answer, and the scores update right away</li>
          </ul>
        </div>
        <p className="auth-foot">Professor portal</p>
      </aside>

      <main className="auth-main">
        <ThemeToggle className="auth-theme-toggle" />
        <form className="auth-card" onSubmit={submit} noValidate>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="muted">{mode === 'login' ? 'Sign in to manage your courses.' : 'Set up a professor account in seconds.'}</p>

          <div className="segmented" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>Register</button>
          </div>

          {mode === 'register' && (
            <Field label="Full name">
              <input className="input" value={form.name} onChange={update('name')} placeholder="Dr. Jane Doe" autoComplete="name" required />
            </Field>
          )}
          <Field label="Email" hint={mode === 'register' ? 'Use your institute @iith.ac.in address' : undefined}>
            <input className="input" type="email" value={form.email} onChange={update('email')} placeholder="you@iith.ac.in" autoComplete="email" required />
          </Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 6 characters' : undefined}>
            <input className="input" type="password" value={form.password} onChange={update('password')} placeholder="••••••••"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
          </Field>

          {mode === 'login' && captcha && (
            <Field label="Security check" hint="Too many attempts — please answer to continue">
              <div className="captcha-row">
                <span className="captcha-question">{captcha.question}</span>
                <input className="input" value={captchaAnswer} onChange={(e) => setCaptchaAnswer(e.target.value)}
                  inputMode="numeric" placeholder="Answer" aria-label="Captcha answer" required />
              </div>
            </Field>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}

          <Button type="submit" variant="primary" size="lg" busy={busy} className="btn-block">
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>

          <GoogleSignIn onCredential={onGoogle} onError={setError} />
        </form>
      </main>
    </div>
  );
}
