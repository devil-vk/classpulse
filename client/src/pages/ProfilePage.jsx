import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import AppHeader from '../components/AppHeader.jsx';
import { ArrowLeftIcon, BookIcon, CalendarIcon, EditIcon, GridIcon, LockIcon, MailIcon, UserIcon, UsersIcon } from '../components/icons.jsx';
import { Button, Field, Spinner, useToast } from '../components/ui.jsx';
import { fmtDate, initials } from '../format.js';

export default function ProfilePage() {
  const { professor, updateProfile, changePassword } = useAuth();
  const location = useLocation();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(professor.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [courses, setCourses] = useState(null);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwOpen, setPwOpen] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState('');
  const setPwField = (key) => (e) => setPw((f) => ({ ...f, [key]: e.target.value }));

  const closePw = () => { setPwOpen(false); setPw({ current: '', next: '', confirm: '' }); setPwError(''); };

  const savePassword = async (e) => {
    e.preventDefault();
    setPwError('');
    if (pw.next.length < 6) return setPwError('New password must be at least 6 characters');
    if (pw.next !== pw.confirm) return setPwError('The new passwords do not match');
    setPwBusy(true);
    try {
      await changePassword(pw.current, pw.next);
      closePw();
      toast('Password changed');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setPwBusy(false);
    }
  };

  useEffect(() => {
    api('/courses').then(setCourses).catch(() => setCourses([]));
  }, []);

  const startEditing = () => {
    setName(professor.name);
    setError('');
    setEditing(true);
  };

  // "Edit profile" in the header menu navigates here with { edit: true }.
  useEffect(() => {
    if (location.state?.edit) startEditing();
  }, [location.key]);

  const save = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError('Name cannot be empty');
    if (trimmed === professor.name) return setEditing(false);
    setBusy(true);
    setError('');
    try {
      await updateProfile({ name: trimmed });
      setEditing(false);
      toast('Profile updated');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const memberSince = fmtDate(professor.created_at, { month: 'long', year: 'numeric' });
  const totalStudents = courses?.reduce((n, c) => n + c.student_count, 0) ?? 0;
  const totalAssessments = courses?.reduce((n, c) => n + c.assessment_count, 0) ?? 0;

  return (
    <>
      <AppHeader />
      <main className="container page profile-page">
        <Link to="/courses" className="back-link"><ArrowLeftIcon size={16} /> All courses</Link>

        <section className="card profile-hero">
          <span className="avatar avatar-xl">{initials(professor.name)}</span>
          <div className="profile-hero-text">
            <p className="eyebrow">Professor</p>
            <h1>{professor.name}</h1>
            <p className="muted">{professor.email}</p>
          </div>
          {!editing && (
            <Button variant="primary" onClick={startEditing}><EditIcon size={16} /> Edit profile</Button>
          )}
        </section>

        <div className="profile-grid">
          <section className="card">
            <header className="card-header">
              <h2>Account details</h2>
            </header>

            {editing ? (
              <form onSubmit={save} noValidate>
                <Field label="Full name" hint="This is how your name appears across ClassPulse">
                  <input
                    className="input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                    autoComplete="name"
                    autoFocus
                  />
                </Field>
                <Field label="Email" hint="Your sign-in email can't be changed">
                  <div className="input-locked">
                    <input className="input" value={professor.email} disabled readOnly aria-readonly="true" />
                    <LockIcon size={15} />
                  </div>
                </Field>
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className="form-actions">
                  <Button onClick={() => setEditing(false)} disabled={busy}>Cancel</Button>
                  <Button type="submit" variant="primary" busy={busy} disabled={!name.trim() || name.trim() === professor.name}>
                    Save changes
                  </Button>
                </div>
              </form>
            ) : (
              <dl className="detail-list">
                <div>
                  <dt><UserIcon size={15} /> Full name</dt>
                  <dd>{professor.name}</dd>
                </div>
                <div>
                  <dt><MailIcon size={15} /> Email</dt>
                  <dd>{professor.email} <span className="locked-tag"><LockIcon size={12} /> Sign-in ID</span></dd>
                </div>
                <div>
                  <dt><CalendarIcon size={15} /> Member since</dt>
                  <dd>{memberSince}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="card">
            <header className="card-header">
              <h2>Teaching</h2>
            </header>
            {!courses ? (
              <div className="page-loading profile-loading"><Spinner /></div>
            ) : (
              <>
                <div className="profile-stats">
                  <div><BookIcon size={16} /><strong>{courses.length}</strong><span>Courses</span></div>
                  <div><UsersIcon size={16} /><strong>{totalStudents}</strong><span>Students</span></div>
                  <div><GridIcon size={16} /><strong>{totalAssessments}</strong><span>Assessments</span></div>
                </div>
                {courses.length === 0 ? (
                  <p className="muted small">You haven't added any courses yet. <Link to="/courses">Add one</Link>.</p>
                ) : (
                  <ul className="profile-courses">
                    {courses.map((c) => (
                      <li key={c.id}>
                        <Link to={`/courses/${c.id}/dashboard`}>
                          <span className="course-code">{c.code}{c.section && <span className="course-section"> · Sec {c.section}</span>}</span>
                          <span className="profile-course-name">{c.name}</span>
                          <span className="muted small">{c.student_count} students</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        </div>

        <section className="card profile-security">
          <header className="card-header">
            <h2><LockIcon size={16} /> Password</h2>
            {!pwOpen && <Button onClick={() => setPwOpen(true)}>Change password</Button>}
          </header>
          {pwOpen ? (
            <form onSubmit={savePassword} noValidate className="password-form">
              <Field label="Current password">
                <input className="input" type="password" value={pw.current} onChange={setPwField('current')} autoComplete="current-password" autoFocus required />
              </Field>
              <Field label="New password" hint="At least 6 characters">
                <input className="input" type="password" value={pw.next} onChange={setPwField('next')} autoComplete="new-password" required />
              </Field>
              <Field label="Confirm new password">
                <input className="input" type="password" value={pw.confirm} onChange={setPwField('confirm')} autoComplete="new-password" required />
              </Field>
              {pwError && <p className="form-error" role="alert">{pwError}</p>}
              <div className="form-actions">
                <Button onClick={closePw} disabled={pwBusy}>Cancel</Button>
                <Button type="submit" variant="primary" busy={pwBusy} disabled={!pw.current || !pw.next || !pw.confirm}>Update password</Button>
              </div>
            </form>
          ) : (
            <p className="muted small">Choose a strong password you don't use anywhere else. You'll stay signed in after changing it.</p>
          )}
        </section>
      </main>
    </>
  );
}
