import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { AlertIcon } from './icons.jsx';
import { Button, Field, Modal } from './ui.jsx';

const EMPTY = { code: '', name: '', section: '', semester: '' };

export function CourseFormModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setForm(EMPTY); setError(''); setBusy(false); } }, [open]);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onCreated(await api('/courses', { method: 'POST', body: form }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Add a course">
      <form onSubmit={submit} className="form-grid" noValidate>
        <Field label="Course code">
          <input className="input" value={form.code} onChange={update('code')} placeholder="CS301" maxLength={20} required />
        </Field>
        <Field label="Section" hint="Optional">
          <input className="input" value={form.section} onChange={update('section')} placeholder="A" maxLength={40} />
        </Field>
        <div className="span-2">
          <Field label="Course name">
            <input className="input" value={form.name} onChange={update('name')} placeholder="Data Structures & Algorithms" maxLength={120} required />
          </Field>
        </div>
        <div className="span-2">
          <Field label="Semester / term" hint="Optional">
            <input className="input" value={form.semester} onChange={update('semester')} placeholder="Fall 2026" maxLength={40} />
          </Field>
        </div>
        {error && <p className="form-error span-2">{error}</p>}
        <div className="form-actions span-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy}>Add course</Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Two-step delete: first "Do you really want to delete…?", then type the course code to confirm.
 */
export function DeleteCourseDialog({ course, onClose, onDeleted }) {
  const [step, setStep] = useState(1);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setStep(1); setTyped(''); setBusy(false); setError(''); }, [course?.id]);

  if (!course) return null;
  const matches = typed.trim().toLowerCase() === course.code.toLowerCase();

  const remove = async (e) => {
    e?.preventDefault();
    if (!matches) return;
    setBusy(true);
    try {
      await api(`/courses/${course.id}`, { method: 'DELETE' });
      onDeleted(course);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={step === 1 ? 'Delete this course?' : 'Confirm permanent deletion'} size="sm">
      {step === 1 ? (
        <>
          <div className="confirm-icon"><AlertIcon size={22} /></div>
          <p className="confirm-message">
            Do you really want to delete <strong>{course.code} · {course.name}</strong>?
          </p>
          <div className="form-actions">
            <Button onClick={onClose} data-autofocus>No, keep it</Button>
            <Button variant="danger" onClick={() => setStep(2)}>Yes, delete</Button>
          </div>
        </>
      ) : (
        <form onSubmit={remove}>
          <p className="confirm-message">
            This permanently removes <strong>{course.student_count ?? 0} students</strong>, all their marks and every viva record for this course.
            You can't undo this.
          </p>
          <Field label={<>Type <code>{course.code}</code> to confirm</>}>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </Field>
          {error && <p className="form-error">{error}</p>}
          <div className="form-actions">
            <Button onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={!matches} busy={busy}>Delete forever</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
