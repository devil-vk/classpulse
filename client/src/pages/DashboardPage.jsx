import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { api } from '../api.js';
import { AlertIcon, CheckIcon, GridIcon, RefreshIcon, RotateIcon, TargetIcon, UsersIcon, XIcon } from '../components/icons.jsx';
import { Button, ConfirmDialog, EmptyState, Modal, Spinner, useToast } from '../components/ui.jsx';
import { fmtDate, fmtPct, initials, isToday, scoreTone } from '../format.js';

export default function DashboardPage() {
  const { course } = useOutletContext();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState(null); // student_id of the open pick card
  const [confirmNew, setConfirmNew] = useState(false);
  const autoStarted = useRef(false);

  const load = useCallback(async () => {
    try {
      let d = await api(`/courses/${course.id}/dashboard`);
      // First visit with a roster: pick the first set of students automatically.
      if (!d.session && d.stats.students > 0 && !autoStarted.current) {
        autoStarted.current = true;
        await api(`/courses/${course.id}/sessions`, { method: 'POST' });
        d = await api(`/courses/${course.id}/dashboard`);
      }
      setData(d);
    } catch (err) {
      setError(err.message);
    }
  }, [course.id]);

  useEffect(() => { load(); }, [load]);

  const startNewSession = async () => {
    await api(`/courses/${course.id}/sessions`, { method: 'POST' });
    await load();
    setConfirmNew(false);
    toast('New students picked for this class');
  };

  const respond = async (pick, correct) => {
    const path = `/courses/${course.id}/sessions/${data.session.id}/responses/${pick.student_id}`;
    try {
      if (correct === null) await api(path, { method: 'DELETE' });
      else await api(path, { method: 'PUT', body: { correct } });
      setActive(null);
      await load();
      if (correct !== null) toast(`${pick.name}: ${correct ? 'answered correctly' : 'could not answer'}`, correct ? 'success' : 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (error) return <EmptyState title="Couldn't load the dashboard">{error}</EmptyState>;
  if (!data) return <div className="page-loading"><Spinner /></div>;

  const { stats, plan, session, distribution, assessments } = data;

  if (stats.students === 0) {
    return (
      <EmptyState
        icon={<UsersIcon size={28} />}
        title="No students in this course yet"
        action={<Link to="../students" className="btn btn-primary"><GridIcon /> Open Student Data</Link>}
      >
        Add your class roster in the Student Data sheet. You can paste it straight from Excel. After that, the dashboard starts picking students for viva.
      </EmptyState>
    );
  }

  const attention = session?.picks.filter((p) => p.category === 'attention') ?? [];
  const rotation = session?.picks.filter((p) => p.category === 'rotation') ?? [];
  const asked = session?.picks.filter((p) => p.response !== null).length ?? 0;
  const activePick = session?.picks.find((p) => p.student_id === active);
  const maxBand = Math.max(1, ...distribution.map((b) => b.count));

  return (
    <div className="dashboard">
      <section className="stat-grid">
        <StatTile label="Students" value={stats.students} icon={<UsersIcon />} />
        <StatTile label="Assessments" value={stats.assessments} icon={<GridIcon />} />
        <StatTile label="Class average (marks)" value={fmtPct(stats.classAverage)} tone={scoreTone(stats.classAverage)} />
        <StatTile
          label="Viva accuracy"
          value={stats.vivaAsked ? fmtPct((stats.vivaCorrect / stats.vivaAsked) * 100) : '—'}
          sub={`${stats.vivaCorrect} of ${stats.vivaAsked} correct`}
        />
        <StatTile label="Below 40% overall" value={stats.belowForty} tone={stats.belowForty ? 'danger' : 'none'} icon={<AlertIcon />} />
      </section>

      <div className="dashboard-grid">
        <section className="card picks-card">
          <header className="card-header">
            <div>
              <h2>Viva picks for this class</h2>
              <p className="muted small">
                {session ? <>Picked {fmtDate(session.created_at)} · {asked} of {session.picks.length} asked</> : 'No picks yet'}
              </p>
            </div>
            <Button onClick={() => setConfirmNew(true)}><RefreshIcon size={16} /> New class session</Button>
          </header>

          {session && !isToday(session.created_at) && (
            <div className="banner">
              These students were picked on {fmtDate(session.created_at, { dateStyle: 'medium' })}. Is this a new lecture?
              <button type="button" className="link-btn" onClick={() => setConfirmNew(true)}>Pick new students</button>
            </div>
          )}

          <p className="plan-note">
            Each session picks <strong>10% of the class ({plan.total} student{plan.total === 1 ? '' : 's'})</strong>:{' '}
            {plan.attention > 0
              ? <><strong>{plan.attention}</strong> with the lowest overall score and <strong>{plan.rotation}</strong> by round robin from the rest.</>
              : <>all by <strong>round robin</strong>, because there are no marks or viva results yet.</>}
          </p>

          {attention.length > 0 && (
            <PickGroup
              title="Needs attention"
              subtitle="Lowest overall score"
              icon={<TargetIcon size={16} />}
              tone="attention"
              picks={attention}
              onOpen={setActive}
            />
          )}
          {rotation.length > 0 && (
            <PickGroup
              title="Round robin"
              subtitle="Next in roll-number order"
              icon={<RotateIcon size={16} />}
              tone="rotation"
              picks={rotation}
              onOpen={setActive}
            />
          )}
        </section>

        <aside className="dashboard-side">
          <section className="card">
            <header className="card-header"><h2>Overall score distribution</h2></header>
            {stats.scoredStudents === 0 ? (
              <p className="muted small">Shows up once marks or viva answers are recorded.</p>
            ) : (
              <div className="bars">
                {distribution.map((b) => (
                  <div className="bar-row" key={b.label}>
                    <span className="bar-label">{b.label}</span>
                    <span className="bar-track"><span className={`bar-fill tone-${b.tone}`} style={{ width: `${(b.count / maxBand) * 100}%` }} /></span>
                    <span className="bar-value">{b.count}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="muted small formula">
              Overall = {100 - stats.vivaWeight}% marks + {stats.vivaWeight}% viva.
              {' '}<Link to="../settings">Change weight</Link>
            </p>
          </section>

          <section className="card">
            <header className="card-header"><h2>Assessment averages</h2></header>
            {assessments.length === 0 ? (
              <p className="muted small">No assessment columns yet. <Link to="../students">Add one in Student Data</Link>.</p>
            ) : (
              <div className="bars">
                {assessments.map((a) => {
                  const pct = a.avg_score == null ? null : (a.avg_score / a.max_score) * 100;
                  return (
                    <div className="bar-row" key={a.id} title={`${a.graded} of ${stats.students} graded`}>
                      <span className="bar-label" title={a.name}>{a.name}</span>
                      <span className="bar-track"><span className={`bar-fill tone-${scoreTone(pct)}`} style={{ width: `${pct ?? 0}%` }} /></span>
                      <span className="bar-value">{pct == null ? '—' : `${Math.round(pct)}%`}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      <PickCardModal pick={activePick} onClose={() => setActive(null)} onRespond={respond} />

      <ConfirmDialog
        open={confirmNew}
        title="Start a new class session?"
        message={<>
          This picks a new set of {plan.total} students: the {plan.attention || 'no'} lowest scorers right now, plus the next {plan.rotation} in round-robin order.
          The current picks and their answers are saved in Viva History.
        </>}
        confirmLabel="Pick students"
        onConfirm={startNewSession}
        onCancel={() => setConfirmNew(false)}
      />
    </div>
  );
}

function StatTile({ label, value, sub, icon, tone = 'none' }) {
  return (
    <div className={`stat-tile tone-${tone}`}>
      <div className="stat-label">{icon}{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function PickGroup({ title, subtitle, icon, tone, picks, onOpen }) {
  return (
    <div className={`pick-group pick-group-${tone}`}>
      <div className="pick-group-head">
        <span className="pick-group-icon">{icon}</span>
        <h3>{title}</h3>
        <span className="muted small">{subtitle}</span>
      </div>
      <div className="pick-list">
        {picks.map((p) => (
          <button key={p.student_id} type="button" className={`pick ${p.response === null ? '' : p.response ? 'pick-yes' : 'pick-no'}`} onClick={() => onOpen(p.student_id)}>
            <span className="avatar">{initials(p.name)}</span>
            <span className="pick-text">
              <span className="pick-name">{p.name}</span>
              <span className="pick-roll">{p.roll_no}</span>
            </span>
            {p.response === null ? (
              <span className={`pick-score tone-${scoreTone(p.score)}`}>{p.score == null ? 'New' : `${Math.round(p.score)}%`}</span>
            ) : (
              <span className="pick-status">{p.response ? <CheckIcon size={16} /> : <XIcon size={16} />}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function PickCardModal({ pick, onClose, onRespond }) {
  const [busy, setBusy] = useState(null);
  useEffect(() => setBusy(null), [pick?.student_id]);
  if (!pick) return null;

  const answer = async (value) => {
    setBusy(value);
    await onRespond(pick, value);
    setBusy(null);
  };

  return (
    <Modal open onClose={onClose} size="sm">
      <div className="student-card">
        <button type="button" className="icon-btn student-card-close" onClick={onClose} aria-label="Close"><XIcon /></button>
        <span className={`badge badge-${pick.category}`}>
          {pick.category === 'attention' ? <><TargetIcon size={13} /> Needs attention</> : <><RotateIcon size={13} /> Round robin</>}
        </span>
        <span className="avatar avatar-lg">{initials(pick.name)}</span>
        <h2>{pick.name}</h2>
        <p className="student-card-roll">{pick.roll_no}</p>

        <dl className="student-card-stats">
          <div><dt>Overall</dt><dd className={`tone-text-${scoreTone(pick.score)}`}>{fmtPct(pick.score)}</dd></div>
          <div><dt>Marks</dt><dd>{fmtPct(pick.marksPct)}</dd></div>
          <div><dt>Viva</dt><dd>{pick.vivaCorrect}/{pick.vivaAsked}</dd></div>
        </dl>

        <p className="muted small">Did the student answer the question correctly?</p>
        <div className="viva-actions">
          <button type="button" className={`viva-btn viva-yes${pick.response === true ? ' selected' : ''}`} onClick={() => answer(true)} disabled={busy !== null} data-autofocus>
            {busy === true ? <Spinner small /> : <CheckIcon size={30} />}
            <span>Correct</span>
          </button>
          <button type="button" className={`viva-btn viva-no${pick.response === false ? ' selected' : ''}`} onClick={() => answer(false)} disabled={busy !== null}>
            {busy === false ? <Spinner small /> : <XIcon size={30} />}
            <span>Incorrect</span>
          </button>
        </div>
        {pick.response !== null && (
          <button type="button" className="link-btn" onClick={() => answer(null)} disabled={busy !== null}>Clear this answer</button>
        )}
      </div>
    </Modal>
  );
}
