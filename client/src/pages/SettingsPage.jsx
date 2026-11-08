import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router';
import { api } from '../api.js';
import { DeleteCourseDialog } from '../components/CourseDialogs.jsx';
import { TrashIcon } from '../components/icons.jsx';
import { Button, Field, useToast } from '../components/ui.jsx';

export default function SettingsPage() {
  const { course, setCourse } = useOutletContext();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    code: course.code, name: course.name, section: course.section, semester: course.semester, viva_weight: course.viva_weight,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const dirty = ['code', 'name', 'section', 'semester'].some((k) => form[k] !== course[k]) || Number(form.viva_weight) !== course.viva_weight;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/courses/${course.id}`, { method: 'PATCH', body: { ...form, viva_weight: Number(form.viva_weight) } });
      setCourse(updated);
      setForm({ code: updated.code, name: updated.name, section: updated.section, semester: updated.semester, viva_weight: updated.viva_weight });
      toast('Course settings saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const w = Number(form.viva_weight);

  return (
    <div className="settings">
      <form className="card" onSubmit={save} noValidate>
        <header className="card-header"><h2>Course details</h2></header>
        <div className="form-grid">
          <Field label="Course code"><input className="input" value={form.code} onChange={update('code')} maxLength={20} /></Field>
          <Field label="Section"><input className="input" value={form.section} onChange={update('section')} maxLength={40} /></Field>
          <div className="span-2"><Field label="Course name"><input className="input" value={form.name} onChange={update('name')} maxLength={120} /></Field></div>
          <div className="span-2"><Field label="Semester / term"><input className="input" value={form.semester} onChange={update('semester')} maxLength={40} /></Field></div>
        </div>

        <header className="card-header card-header-sub"><h2>How students are evaluated</h2></header>
        <Field label={<>Viva weight: <strong>{w}%</strong></>} hint="How much ✓ / ✗ answers from class count in a student's overall score">
          <input type="range" min="0" max="100" step="5" value={form.viva_weight} onChange={update('viva_weight')} className="range" />
        </Field>
        <div className="weight-bar" aria-hidden="true">
          <span className="weight-marks" style={{ flexBasis: `${100 - w}%` }}>{100 - w > 12 && `Marks ${100 - w}%`}</span>
          <span className="weight-viva" style={{ flexBasis: `${w}%` }}>{w > 12 && `Viva ${w}%`}</span>
        </div>
        <p className="muted small">
          Overall score = marks % × {(100 - w) / 100} + viva accuracy × {w / 100}. If a student has only one of the two, that one is used on its own.
          Each session, the dashboard picks the students with the lowest overall score as <em>needs attention</em>.
        </p>

        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <Button type="submit" variant="primary" busy={busy} disabled={!dirty}>Save settings</Button>
        </div>
      </form>

      <section className="card danger-zone">
        <header className="card-header"><h2>Danger zone</h2></header>
        <div className="danger-row">
          <div>
            <strong>Delete this course</strong>
            <p className="muted small">Removes the course with all its students, marks and viva history.</p>
          </div>
          <Button variant="danger-outline" onClick={() => setDeleting(true)}><TrashIcon size={16} /> Delete course</Button>
        </div>
      </section>

      <DeleteCourseDialog
        course={deleting ? course : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => { toast(`${course.code} deleted`); navigate('/courses', { replace: true }); }}
      />
    </div>
  );
}
