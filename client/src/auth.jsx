import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { api } from './api.js';
import { Spinner } from './components/ui.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [professor, setProfessor] = useState(null);
  // The session is an httpOnly cookie we can't read from JS, so always probe the server.
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    api('/auth/me')
      .then((p) => { setProfessor(p); setStatus('authed'); })
      .catch(() => setStatus('guest'));
  }, []);

  useEffect(() => {
    const onLogout = () => { setProfessor(null); setStatus('guest'); };
    window.addEventListener('auth:logout', onLogout);
    return () => window.removeEventListener('auth:logout', onLogout);
  }, []);

  const signIn = (p) => { setProfessor(p); setStatus('authed'); };

  const value = {
    professor,
    status,
    login: async (email, password, captcha) =>
      signIn((await api('/auth/login', { method: 'POST', body: { email, password, captcha } })).professor),
    register: async (fields) => signIn((await api('/auth/register', { method: 'POST', body: fields })).professor),
    googleLogin: async (credential) =>
      signIn((await api('/auth/google', { method: 'POST', body: { credential } })).professor),
    updateProfile: async (fields) => setProfessor(await api('/auth/me', { method: 'PATCH', body: fields })),
    changePassword: (currentPassword, newPassword) =>
      api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
    logout: async () => {
      try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
      setProfessor(null);
      setStatus('guest');
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <div className="page-loading"><Spinner /></div>;
  if (status === 'guest') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
