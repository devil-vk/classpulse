import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import AppHeader from '../components/AppHeader.jsx';
import { CourseFormModal, DeleteCourseDialog } from '../components/CourseDialogs.jsx';
import { BookIcon, GridIcon, PlusIcon, TrashIcon, UsersIcon } from '../components/icons.jsx';
import { Button, EmptyState, Spinner, useToast } from '../components/ui.jsx';

export default function CoursesPage() {
  const { professor } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [courses, setCourses] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(null);

  useEffect(() => {
    api('/courses').then(setCourses).catch((err) => setError(err.message));
  }, []);

  const firstName = professor?.name.replace(/^(dr|prof)\.?\s+/i, '').split(' ')[0];

  return (
    <>
      <AppHeader />
      <main className="container page">
        <div className="page-head">
          <div>
            <p className="eyebrow">Hello, {firstName}</p>
            <h1>Your courses</h1>
          </div>
          <Button variant="primary" onClick={() => setAdding(true)}><PlusIcon /> Add course</Button>
        </div>

        {error && <p className="form-error">{error}</p>}
        {!courses && !error && <div className="page-loading"><Spinner /></div>}

        {courses?.length === 0 && (
          <EmptyState
            icon={<BookIcon size={28} />}
            title="No courses yet"
            action={<Button variant="primary" onClick={() => setAdding(true)}><PlusIcon /> Add your first course</Button>}
          >
            Add a course you're teaching this term. Then fill in the student sheet and start picking students for viva.
          </EmptyState>
        )}

        {courses?.length > 0 && (
          <div className="course-grid">
            {courses.map((c) => (
              <Link key={c.id} to={`/courses/${c.id}/dashboard`} className="course-card">
                <div className="course-card-top">
                  <span className="course-code">{c.code}{c.section && <span className="course-section"> · Sec {c.section}</span>}</span>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    title="Delete course"
                    aria-label={`Delete ${c.code}`}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDeleting(c); }}
                  >
                    <TrashIcon size={16} />
                  </button>
                </div>
                <h3>{c.name}</h3>
                <p className="muted small">{c.semester || 'No term set'}</p>
                <div className="course-card-stats">
                  <span><UsersIcon size={15} /> {c.student_count} students</span>
                  <span><GridIcon size={15} /> {c.assessment_count} assessments</span>
                </div>
              </Link>
            ))}
            <button type="button" className="course-card course-card-add" onClick={() => setAdding(true)}>
              <PlusIcon size={22} />
              <span>Add course</span>
            </button>
          </div>
        )}
      </main>

      <CourseFormModal
        open={adding}
        onClose={() => setAdding(false)}
        onCreated={(course) => {
          setAdding(false);
          toast(`${course.code} added`);
          navigate(`/courses/${course.id}/students`);
        }}
      />
      <DeleteCourseDialog
        course={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(course) => {
          setDeleting(null);
          setCourses((cs) => cs.filter((c) => c.id !== course.id));
          toast(`${course.code} deleted`);
        }}
      />
    </>
  );
}
