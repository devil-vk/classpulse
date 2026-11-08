import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useParams } from 'react-router';
import { api } from '../api.js';
import AppHeader from '../components/AppHeader.jsx';
import { ArrowLeftIcon, GridIcon, HistoryIcon, HomeIcon, SettingsIcon } from '../components/icons.jsx';
import { EmptyState, Spinner } from '../components/ui.jsx';

const TABS = [
  { to: 'dashboard', label: 'Dashboard', icon: HomeIcon },
  { to: 'students', label: 'Student Data', icon: GridIcon },
  { to: 'viva', label: 'Viva History', icon: HistoryIcon },
  { to: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function CourseLayout() {
  const { courseId } = useParams();
  const [course, setCourse] = useState(null);
  const [error, setError] = useState('');

  const reloadCourse = useCallback(
    () => api(`/courses/${courseId}`).then(setCourse).catch((err) => setError(err.message)),
    [courseId],
  );

  useEffect(() => { setCourse(null); setError(''); reloadCourse(); }, [reloadCourse]);

  return (
    <>
      <AppHeader />
      <div className="course-bar">
        <div className="container">
          <Link to="/courses" className="back-link"><ArrowLeftIcon size={16} /> All courses</Link>
          {course && (
            <div className="course-title">
              <span className="course-code">{course.code}{course.section && <span className="course-section"> · Sec {course.section}</span>}</span>
              <h1>{course.name}</h1>
            </div>
          )}
          <nav className="tabs" aria-label="Course sections">
            {TABS.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>
                <Icon size={16} /> {label}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
      <main className="container page">
        {error && <EmptyState title="Couldn't open this course">{error}</EmptyState>}
        {!course && !error && <div className="page-loading"><Spinner /></div>}
        {course && <Outlet context={{ course, setCourse, reloadCourse }} />}
      </main>
    </>
  );
}
