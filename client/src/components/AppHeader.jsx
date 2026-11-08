import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { initials } from '../format.js';
import { ChevronDownIcon, EditIcon, LogoutIcon, UserIcon } from './icons.jsx';
import Logo from './Logo.jsx';
import ThemeToggle from './ThemeToggle.jsx';

export default function AppHeader() {
  return (
    <header className="app-header">
      <div className="container app-header-inner">
        <Link to="/courses" className="brand">
          <Logo size={28} />
          <span>ClassPulse</span>
        </Link>
        <div className="header-actions">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

/** Professor's name in the top-right corner; opens a menu with profile links and sign out. */
function UserMenu() {
  const { professor, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    rootRef.current?.querySelector('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (path, state) => {
    setOpen(false);
    navigate(path, { state });
  };

  const name = professor?.name ?? '';

  return (
    <div className="user-menu" ref={rootRef}>
      <button
        type="button"
        className={`user-menu-trigger${open ? ' open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="avatar avatar-sm">{initials(name || '?')}</span>
        <span className="header-user-name">{name}</span>
        <ChevronDownIcon size={16} className="user-menu-chevron" />
      </button>

      {open && (
        <div className="user-menu-panel" role="menu" aria-label="Account">
          <div className="user-menu-head">
            <span className="avatar">{initials(name || '?')}</span>
            <div className="user-menu-id">
              <strong>{name}</strong>
              <span>{professor?.email}</span>
            </div>
          </div>
          <button type="button" role="menuitem" onClick={() => go('/profile')}>
            <UserIcon size={16} /> My profile
          </button>
          <button type="button" role="menuitem" onClick={() => go('/profile', { edit: true })}>
            <EditIcon size={16} /> Edit profile
          </button>
          <div className="user-menu-sep" role="separator" />
          <button type="button" role="menuitem" className="danger" onClick={logout}>
            <LogoutIcon size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}
