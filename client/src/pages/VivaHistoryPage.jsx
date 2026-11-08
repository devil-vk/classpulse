import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router';
import { api } from '../api.js';
import { CheckIcon, HistoryIcon, TrashIcon, XIcon } from '../components/icons.jsx';
import { ConfirmDialog, EmptyState, Spinner, useToast } from '../components/ui.jsx';
import { fmtDate, fmtPct, scoreTone } from '../format.js';

export default function VivaHistoryPage() {
  const { course } = useOutletContext();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [onlyAsked, setOnlyAsked] = useState(true);

  const load = useCallback(
    () => api(`/courses/${course.id}/sessions`).then(setData).catch((err) => setError(err.message)),
    [course.id],
  );
  useEffect(() => { load(); }, [load]);

  const students = useMemo(() => {
    if (!data) return [];
    const rows = onlyAsked ? data.students.filter((s) => s.vivaAsked > 0) : data.students;
    return [...rows].sort((a, b) => (a.vivaPct ?? 101) - (b.vivaPct ?? 101) || b.vivaAsked - a.vivaAsked);
  }, [data, onlyAsked]);

  if (error) return <EmptyState title="Couldn't load viva history">{error}</EmptyState>;
  if (!data) return <div className="page-loading"><Spinner /></div>;

  if (data.sessions.length === 0) {
    return (
      <EmptyState icon={<HistoryIcon size={28} />} title="No class sessions yet">
        When you open the Dashboard, it picks students for viva. Every session and every ✓ / ✗ you record appears here.
      </EmptyState>
    );
  }

  return (
    <div className="history-grid">
      <section className="card">
        <header className="card-header">
          <div>
            <h2>Class sessions</h2>
            <p className="muted small">{data.sessions.length} session{data.sessions.length === 1 ? '' : 's'}, newest first</p>
          </div>
        </header>
        <ol className="session-list">
          {data.sessions.map((s, i) => {
            const answered = s.picks.filter((p) => p.response !== null);
            const correct = answered.filter((p) => p.response).length;
            return (
              <li key={s.id} className="session">
                <div className="session-head">
                  <div>
                    <strong>Session {data.sessions.length - i}</strong>
                    <span className="muted small"> · {fmtDate(s.created_at)}</span>
                  </div>
                  <div className="session-meta">
                    <span className="muted small">{correct}/{answered.length} correct</span>
                    <button type="button" className="icon-btn icon-btn-xs icon-btn-danger" title="Delete session" onClick={() => setDeleting(s)}>
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </div>
                <div className="chips">
                  {s.picks.map((p) => (
                    <span key={p.student_id} className={`chip chip-${p.response === null ? 'pending' : p.response ? 'yes' : 'no'}`} title={p.category === 'attention' ? 'Needs attention' : 'Round robin'}>
                      {p.response === true && <CheckIcon size={12} />}
                      {p.response === false && <XIcon size={12} />}
                      {p.category === 'attention' && <span className="chip-dot" />}
                      {p.name} <span className="chip-roll">{p.roll_no}</span>
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
        <p className="muted small legend"><span className="chip-dot" /> = picked because of a low score · the others were round robin</p>
      </section>

      <section className="card">
        <header className="card-header">
          <div>
            <h2>Viva record by student</h2>
            <p className="muted small">Lowest viva accuracy first</p>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={onlyAsked} onChange={(e) => setOnlyAsked(e.target.checked)} />
            Only students asked
          </label>
        </header>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>Student</th><th className="num">Asked</th><th className="num">Correct</th><th className="num">Viva %</th><th className="num">Overall</th><th>Last asked</th></tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <td><div className="cell-student"><span>{s.name}</span><span className="muted small mono">{s.roll_no}</span></div></td>
                  <td className="num">{s.vivaAsked}</td>
                  <td className="num">{s.vivaCorrect}</td>
                  <td className="num"><span className={`pill tone-${scoreTone(s.vivaPct)}`}>{fmtPct(s.vivaPct)}</span></td>
                  <td className="num"><span className={`pill tone-${scoreTone(s.score)}`}>{fmtPct(s.score)}</span></td>
                  <td className="muted small">{fmtDate(s.lastAsked, { dateStyle: 'medium' })}</td>
                </tr>
              ))}
              {students.length === 0 && <tr><td colSpan={6} className="no-results">No answers recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={!!deleting}
        title="Delete this class session?"
        message="The picks and every ✓ / ✗ recorded in this session will be removed, and students' overall scores will be recalculated."
        confirmLabel="Delete session"
        danger
        onConfirm={async () => {
          await api(`/courses/${course.id}/sessions/${deleting.id}`, { method: 'DELETE' });
          setDeleting(null);
          toast('Session deleted');
          load();
        }}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
