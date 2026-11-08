import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useOutletContext } from 'react-router';
import { api } from '../api.js';
import { DownloadIcon, EditIcon, GridIcon, PlusIcon, SearchIcon, SortIcon, TrashIcon, UploadIcon } from '../components/icons.jsx';
import { Button, ConfirmDialog, EmptyState, Field, Modal, Spinner, useToast } from '../components/ui.jsx';
import { fmtNumber, fmtPct, scoreTone } from '../format.js';
import { compareRoll, draftToPayload, isBlankRow, sheetToDraft, validateDraft } from '../sheet.js';

const NO_ERRORS = {};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function SheetPage() {
  const { course, reloadCourse } = useOutletContext();
  const toast = useToast();
  const [sheet, setSheet] = useState(null);
  const [loadError, setLoadError] = useState('');

  const [draft, setDraft] = useState(null); // non-null ⇔ edit mode
  const pristine = useRef('');
  const nextKey = useRef(1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: 'roll', dir: 'asc' });
  const [columnDialog, setColumnDialog] = useState(null); // { key?: string } — key present when editing a column
  const [confirm, setConfirm] = useState(null);
  const tableRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    api(`/courses/${course.id}/sheet`).then(setSheet).catch((err) => setLoadError(err.message));
  }, [course.id]);

  const editing = draft !== null;
  const dirty = editing && JSON.stringify(draft) !== pristine.current;
  const validation = useMemo(() => (draft ? validateDraft(draft) : null), [draft]);

  // Guard against losing unsaved edits (in-app navigation and tab close).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const newKey = (prefix) => `${prefix}${nextKey.current++}`;
  const blankRow = (assessments) => ({
    key: newKey('new-s'), roll_no: '', name: '', marks: Object.fromEntries(assessments.map((a) => [a.key, ''])),
  });

  const startEditing = () => {
    const d = sheetToDraft(sheet);
    if (d.students.length === 0) d.students.push(blankRow(d.assessments));
    pristine.current = JSON.stringify(d);
    setDraft(d);
    setSaveError('');
    setQuery('');
  };

  const stopEditing = () => { setDraft(null); setSaveError(''); };

  const cancelEditing = () => {
    if (!dirty) return stopEditing();
    setConfirm({
      title: 'Discard your changes?',
      message: 'Everything you changed since clicking Edit will be lost.',
      confirmLabel: 'Discard changes',
      danger: true,
      onConfirm: () => { stopEditing(); setConfirm(null); },
    });
  };

  const save = async () => {
    if (validation.count > 0) {
      setSaveError(`Fix the ${validation.count} highlighted cell${validation.count === 1 ? '' : 's'} before saving.`);
      tableRef.current?.querySelector('.cell-invalid')?.focus();
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      const saved = await api(`/courses/${course.id}/sheet`, { method: 'PUT', body: draftToPayload(draft) });
      setSheet(saved);
      stopEditing();
      reloadCourse();
      toast('Student data saved');
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  // ---- draft mutations (stable callbacks so memoised rows don't re-render needlessly)
  const updateCell = useCallback((rowKey, field, value) => {
    setDraft((d) => ({
      ...d,
      students: d.students.map((s) => {
        if (s.key !== rowKey) return s;
        return field === 'roll_no' || field === 'name' ? { ...s, [field]: value } : { ...s, marks: { ...s.marks, [field]: value } };
      }),
    }));
  }, []);

  const addRow = () => {
    setDraft((d) => ({ ...d, students: [...d.students, blankRow(d.assessments)] }));
    // Focus the new row's roll-number cell once it renders.
    requestAnimationFrame(() => {
      const cells = tableRef.current?.querySelectorAll('input[data-c="0"]');
      cells?.[cells.length - 1]?.focus();
    });
  };

  const deleteRow = useCallback((row) => {
    const remove = () => setDraft((d) => ({ ...d, students: d.students.filter((s) => s.key !== row.key) }));
    if (!row.id && isBlankRow(row)) return remove();
    setConfirm({
      title: 'Remove this student?',
      message: <>Remove <strong>{row.name || row.roll_no || 'this row'}</strong> from the sheet? Their marks and viva history are deleted when you save.</>,
      confirmLabel: 'Remove student',
      danger: true,
      onConfirm: () => { remove(); setConfirm(null); },
    });
  }, []);

  const saveColumn = ({ key, name, max_score }) => {
    setDraft((d) => {
      if (key) {
        return { ...d, assessments: d.assessments.map((a) => (a.key === key ? { ...a, name, max_score } : a)) };
      }
      const col = { key: newKey('new-a'), name, max_score };
      return {
        assessments: [...d.assessments, col],
        students: d.students.map((s) => ({ ...s, marks: { ...s.marks, [col.key]: '' } })),
      };
    });
    setColumnDialog(null);
  };

  const deleteColumn = (col) => {
    const filled = draft.students.filter((s) => (s.marks[col.key] ?? '').trim() !== '').length;
    setConfirm({
      title: `Delete column “${col.name}”?`,
      message: filled
        ? <>This column has marks for <strong>{filled} student{filled === 1 ? '' : 's'}</strong>. They're deleted permanently when you save.</>
        : 'This column is empty. It is removed when you save.',
      confirmLabel: 'Delete column',
      danger: true,
      onConfirm: () => {
        setDraft((d) => ({ ...d, assessments: d.assessments.filter((a) => a.key !== col.key) }));
        setConfirm(null);
      },
    });
  };

  /** Paste a block of cells (tab/newline separated, as copied from Excel or Google Sheets). */
  const pasteBlock = useCallback((e, rowIndex, colIndex) => {
    const raw = e.clipboardData.getData('text/plain');
    if (!raw.includes('\t') && !raw.replace(/\r?\n$/, '').includes('\n')) return; // single value: normal paste
    e.preventDefault();
    const grid = raw.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((line) => line.split('\t'));
    setDraft((d) => {
      const columns = ['roll_no', 'name', ...d.assessments.map((a) => a.key)];
      const students = [...d.students];
      grid.forEach((cells, i) => {
        const r = rowIndex + i;
        if (r >= students.length) students.push(blankRow(d.assessments));
        const row = { ...students[r], marks: { ...students[r].marks } };
        cells.forEach((value, j) => {
          const field = columns[colIndex + j];
          if (!field) return;
          if (field === 'roll_no' || field === 'name') row[field] = value.trim();
          else row.marks[field] = value.trim();
        });
        students[r] = row;
      });
      return { ...d, students };
    });
    toast(`Pasted ${grid.length} row${grid.length === 1 ? '' : 's'}`);
  }, [toast]);

  /**
   * Import a roster from an .xlsx / .xls / .csv file. Finds the Roll No + Name columns (and any
   * columns whose header matches an existing assignment), then merges rows into the draft by roll
   * number. Everything is saved later through the normal, fully parameterised PUT — the import
   * never builds SQL, so there is no injection surface.
   */
  const importRoster = async (file) => {
    setSaveError('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      if (!ws) throw new Error('That file has no sheets.');
      const grid = XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false, defval: '' });
      const norm = (s) => String(s ?? '').trim().toLowerCase();

      let headerIdx = grid.findIndex((r) => r.some((c) => norm(c).includes('roll')) && r.some((c) => norm(c).includes('name')));
      if (headerIdx === -1) headerIdx = 0;
      const headers = (grid[headerIdx] ?? []).map(norm);
      const rollCol = headers.findIndex((h) => h.includes('roll'));
      const nameCol = headers.findIndex((h) => h.includes('name'));
      if (rollCol === -1 || nameCol === -1) throw new Error('Could not find "Roll No" and "Name" columns in that file.');

      // Match extra spreadsheet columns to existing assignment columns by name.
      const markCols = [];
      draft.assessments.forEach((a) => {
        const idx = headers.findIndex((h) => h === norm(a.name));
        if (idx !== -1) markCols.push([idx, a.key]);
      });
      const blank = Object.fromEntries(draft.assessments.map((a) => [a.key, '']));

      const students = draft.students.map((s) => ({ ...s, marks: { ...s.marks } }));
      const indexByRoll = new Map();
      students.forEach((s, i) => { if (s.roll_no.trim()) indexByRoll.set(norm(s.roll_no), i); });

      let added = 0;
      let updated = 0;
      for (const row of grid.slice(headerIdx + 1)) {
        const roll = String(row[rollCol] ?? '').trim();
        const name = String(row[nameCol] ?? '').trim();
        if (!roll && !name) continue;
        const marks = {};
        for (const [ci, key] of markCols) {
          const v = String(row[ci] ?? '').trim();
          if (v) marks[key] = v;
        }
        const at = roll ? indexByRoll.get(norm(roll)) : undefined;
        if (at != null) {
          students[at] = { ...students[at], name: name || students[at].name, marks: { ...students[at].marks, ...marks } };
          updated += 1;
        } else {
          students.push({ key: newKey('new-s'), roll_no: roll, name, marks: { ...blank, ...marks } });
          if (roll) indexByRoll.set(norm(roll), students.length - 1);
          added += 1;
        }
      }
      if (!added && !updated) throw new Error('No student rows found in that file.');

      const cleaned = students.filter((s) => !isBlankRow(s));
      setDraft((d) => ({ ...d, students: cleaned.length ? cleaned : students }));
      toast(`Imported ${added} added, ${updated} updated`);
    } catch (err) {
      setSaveError(err.message || 'Could not read that file.');
    }
  };

  /** Excel-style vertical movement: Enter / ↓ moves down, ↑ moves up. */
  const navigate = useCallback((e) => {
    const { r, c } = e.currentTarget.dataset;
    let nextRow;
    if (e.key === 'Enter' || e.key === 'ArrowDown') nextRow = Number(r) + (e.shiftKey && e.key === 'Enter' ? -1 : 1);
    else if (e.key === 'ArrowUp') nextRow = Number(r) - 1;
    else return;
    e.preventDefault();
    const next = tableRef.current?.querySelector(`input[data-r="${nextRow}"][data-c="${c}"]`);
    if (next) { next.focus(); next.select(); }
  }, []);

  // ---- view-mode rows
  const viewRows = useMemo(() => {
    if (!sheet) return [];
    const q = query.trim().toLowerCase();
    const rows = q
      ? sheet.students.filter((s) => s.name.toLowerCase().includes(q) || s.roll_no.toLowerCase().includes(q))
      : [...sheet.students];
    const value = (s) => {
      switch (sort.key) {
        case 'roll': return s.roll_no;
        case 'name': return s.name;
        case 'total': return s.marksObtained;
        case 'pct': return s.marksPct;
        case 'viva': return s.vivaAsked ? s.vivaCorrect / s.vivaAsked : null;
        case 'overall': return s.score;
        default: return s.marks[sort.key] ?? null;
      }
    };
    const dir = sort.dir === 'asc' ? 1 : -1;
    return rows.sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      if (va == null || vb == null) return va == null && vb == null ? 0 : va == null ? 1 : -1; // blanks last
      return (typeof va === 'string' ? compareRoll(va, vb) : va - vb) * dir;
    });
  }, [sheet, query, sort]);

  const columnAverages = useMemo(() => {
    if (!sheet) return {};
    return Object.fromEntries(sheet.assessments.map((a) => {
      const vals = sheet.students.map((s) => s.marks[a.id]).filter((v) => v != null);
      return [a.id, vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null];
    }));
  }, [sheet]);

  const exportCsv = () => {
    const esc = (v) => {
      if (v == null) return '';
      let s = String(v);
      // Neutralise CSV formula injection: a cell starting with = + - @ (or a tab/CR) can be run
      // as a formula by Excel/Sheets. Prefix such text values with a single quote. Genuine
      // numbers (e.g. a negative total) are left untouched so the sheet still computes.
      if (/^[=+\-@\t\r]/.test(s) && !Number.isFinite(Number(s))) s = `'${s}`;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Roll No', 'Name', ...sheet.assessments.map((a) => `${a.name} (/${a.max_score})`), 'Total', 'Marks %', 'Viva correct', 'Viva asked', 'Overall %'];
    const lines = sheet.students.map((s) => [
      s.roll_no, s.name, ...sheet.assessments.map((a) => s.marks[a.id]),
      s.marksObtained, s.marksPct?.toFixed(2), s.vivaCorrect, s.vivaAsked, s.score?.toFixed(2),
    ]);
    const csv = [header, ...lines].map((l) => l.map(esc).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${course.code}-student-data.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loadError) return <EmptyState title="Couldn't load student data">{loadError}</EmptyState>;
  if (!sheet) return <div className="page-loading"><Spinner /></div>;

  const toggleSort = (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
  const sortHead = (k, className, children) => (
    <th key={k} className={className} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-sort" onClick={() => toggleSort(k)}>
        {children}<SortIcon dir={sort.key === k ? sort.dir : null} />
      </button>
    </th>
  );

  const columnBeingEdited = columnDialog?.key ? draft.assessments.find((a) => a.key === columnDialog.key) : null;

  return (
    <div className={`sheet-page${editing ? ' is-editing' : ''}`}>
      <div className="sheet-toolbar">
        {editing ? (
          <>
            <div className="edit-indicator">
              <span className="pulse-dot" /> Editing
              {dirty && <span className="muted small"> · unsaved changes</span>}
            </div>
            <div className="toolbar-actions">
              <Button onClick={addRow}><PlusIcon size={16} /> Add student</Button>
              <Button onClick={() => setColumnDialog({})}><PlusIcon size={16} /> Add column</Button>
              <Button onClick={() => fileInputRef.current?.click()}><UploadIcon size={16} /> Import Excel</Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={(e) => { const f = e.target.files?.[0]; if (f) importRoster(f); e.target.value = ''; }}
              />
              <span className="toolbar-sep" />
              <Button onClick={cancelEditing} disabled={saving}>Cancel</Button>
              <Button variant="primary" onClick={save} busy={saving} disabled={!dirty}>Save changes</Button>
            </div>
          </>
        ) : (
          <>
            <div className="search">
              <SearchIcon size={16} />
              <input className="input" placeholder="Search name or roll number" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search students" />
            </div>
            <div className="toolbar-actions">
              <span className="muted small">{plural(sheet.students.length, 'student')} · {plural(sheet.assessments.length, 'column')}</span>
              <Button onClick={exportCsv} disabled={!sheet.students.length}><DownloadIcon size={16} /> Export CSV</Button>
              <Button variant="primary" onClick={startEditing}><EditIcon size={16} /> Edit</Button>
            </div>
          </>
        )}
      </div>

      {editing && (
        <p className="sheet-hint">
          Tip: copy cells from Excel or Google Sheets and paste them into any cell to fill many rows at once.
          Enter and the arrow keys move between rows. Leave a mark blank if it isn't graded yet (blanks don't count toward the average).
        </p>
      )}
      {saveError && <p className="form-error" role="alert">{saveError}</p>}

      {!editing && sheet.students.length === 0 ? (
        <EmptyState
          icon={<GridIcon size={28} />}
          title="The sheet is empty"
          action={<Button variant="primary" onClick={startEditing}><EditIcon size={16} /> Start editing</Button>}
        >
          Click Edit to add students (roll number and name), then add a column for each assignment with its maximum score.
        </EmptyState>
      ) : (
        <div className="sheet-scroll">
          <table className="sheet" ref={tableRef}>
            <thead>
              <tr>
                <th className="col-idx sticky-1">#</th>
                {editing ? (
                  <>
                    <th className="col-roll sticky-2">Roll No</th>
                    <th className="col-name sticky-3">Name</th>
                    {draft.assessments.map((a) => (
                      <th key={a.key} className="col-mark">
                        <div className="th-assessment">
                          <span className="th-name" title={a.name}>{a.name}</span>
                          <span className="th-max">/ {fmtNumber(a.max_score)}</span>
                          <span className="th-tools">
                            <button type="button" className="icon-btn icon-btn-xs" title="Rename / change max score" onClick={() => setColumnDialog({ key: a.key })}><EditIcon size={13} /></button>
                            <button type="button" className="icon-btn icon-btn-xs icon-btn-danger" title="Delete column" onClick={() => deleteColumn(a)}><TrashIcon size={13} /></button>
                          </span>
                        </div>
                      </th>
                    ))}
                    <th className="col-add">
                      <button type="button" className="add-col-btn" onClick={() => setColumnDialog({})}><PlusIcon size={14} /> Column</button>
                    </th>
                  </>
                ) : (
                  <>
                    {sortHead('roll', 'col-roll sticky-2', 'Roll No')}
                    {sortHead('name', 'col-name sticky-3', 'Name')}
                    {sheet.assessments.map((a) => sortHead(a.id, 'col-mark', (
                      <span className="th-assessment">
                        <span className="th-name" title={a.name}>{a.name}</span>
                        <span className="th-max">/ {fmtNumber(a.max_score)}</span>
                      </span>
                    )))}
                    {sortHead('total', 'col-calc', 'Total')}
                    {sortHead('pct', 'col-calc', 'Marks %')}
                    {sortHead('viva', 'col-calc', 'Viva')}
                    {sortHead('overall', 'col-calc', 'Overall')}
                  </>
                )}
              </tr>
            </thead>

            <tbody>
              {editing
                ? draft.students.map((row, i) => (
                  <EditRow
                    key={row.key}
                    row={row}
                    index={i}
                    assessments={draft.assessments}
                    errors={validation.errors[row.key] ?? NO_ERRORS}
                    onChange={updateCell}
                    onDelete={deleteRow}
                    onPaste={pasteBlock}
                    onKeyDown={navigate}
                  />
                ))
                : viewRows.map((s, i) => (
                  <tr key={s.id}>
                    <td className="col-idx sticky-1">{i + 1}</td>
                    <td className="col-roll sticky-2 mono">{s.roll_no}</td>
                    <td className="col-name sticky-3">{s.name}</td>
                    {sheet.assessments.map((a) => {
                      const v = s.marks[a.id];
                      return (
                        <td key={a.id} className={`col-mark num${v == null ? ' blank' : ''}`}>
                          {v == null ? '—' : fmtNumber(v)}
                        </td>
                      );
                    })}
                    <td className="col-calc num">{fmtNumber(s.marksObtained)}</td>
                    <td className="col-calc num"><span className={`pill tone-${scoreTone(s.marksPct)}`}>{fmtPct(s.marksPct)}</span></td>
                    <td className="col-calc num">{s.vivaAsked ? `${s.vivaCorrect}/${s.vivaAsked}` : '—'}</td>
                    <td className="col-calc num"><span className={`pill tone-${scoreTone(s.score)}`}>{fmtPct(s.score)}</span></td>
                  </tr>
                ))}
              {editing && (
                <tr className="add-row">
                  <td colSpan={draft.assessments.length + 4}>
                    <button type="button" className="add-row-btn" onClick={addRow}><PlusIcon size={14} /> Add student</button>
                  </td>
                </tr>
              )}
              {!editing && viewRows.length === 0 && (
                <tr><td colSpan={sheet.assessments.length + 7} className="no-results">No students match “{query}”.</td></tr>
              )}
            </tbody>

            {!editing && sheet.students.length > 0 && sheet.assessments.length > 0 && (
              <tfoot>
                <tr>
                  <td className="sticky-1" />
                  <td className="sticky-2" />
                  <td className="sticky-3">Class average</td>
                  {sheet.assessments.map((a) => <td key={a.id} className="num">{fmtNumber(columnAverages[a.id], 1)}</td>)}
                  <td colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {!editing && sheet.students.length > 0 && (
        <p className="muted small sheet-foot">
          Overall = {100 - sheet.vivaWeight}% marks + {sheet.vivaWeight}% viva answers. The dashboard uses it to pick the lowest performers.
        </p>
      )}

      <ColumnDialog
        open={columnDialog !== null}
        column={columnBeingEdited}
        existingNames={(draft?.assessments ?? []).filter((a) => a.key !== columnDialog?.key).map((a) => a.name.toLowerCase())}
        highestMark={columnBeingEdited
          ? Math.max(0, ...draft.students.map((s) => Number(s.marks[columnBeingEdited.key]) || 0))
          : 0}
        onClose={() => setColumnDialog(null)}
        onSave={(values) => saveColumn({ key: columnDialog?.key, ...values })}
      />

      <ConfirmDialog
        open={!!confirm}
        {...confirm}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="You have unsaved changes in the student sheet. If you leave now, they're lost."
        confirmLabel="Leave page"
        danger
        onConfirm={() => blocker.proceed()}
        onCancel={() => blocker.reset()}
      />
    </div>
  );
}

const EditRow = memo(function EditRow({ row, index, assessments, errors, onChange, onDelete, onPaste, onKeyDown }) {
  const cell = (field, col, props = {}) => {
    const value = field === 'roll_no' || field === 'name' ? row[field] : row.marks[field] ?? '';
    const error = errors[field];
    return (
      <input
        className={`cell-input${error ? ' cell-invalid' : ''}`}
        value={value}
        title={error}
        aria-invalid={!!error}
        data-r={index}
        data-c={col}
        onChange={(e) => onChange(row.key, field, e.target.value)}
        onPaste={(e) => onPaste(e, index, col)}
        onKeyDown={onKeyDown}
        onFocus={(e) => e.target.select()}
        {...props}
      />
    );
  };

  return (
    <tr>
      <td className="col-idx sticky-1">
        <button type="button" className="icon-btn icon-btn-xs icon-btn-danger row-delete" title="Remove student" onClick={() => onDelete(row)}>
          <TrashIcon size={13} />
        </button>
        <span className="row-num">{index + 1}</span>
      </td>
      <td className="col-roll sticky-2">{cell('roll_no', 0, { placeholder: 'Roll no', 'aria-label': `Row ${index + 1} roll number` })}</td>
      <td className="col-name sticky-3">{cell('name', 1, { placeholder: 'Student name', 'aria-label': `Row ${index + 1} name` })}</td>
      {assessments.map((a, j) => (
        <td key={a.key} className="col-mark">
          {cell(a.key, j + 2, { inputMode: 'decimal', className: `cell-input num${errors[a.key] ? ' cell-invalid' : ''}`, 'aria-label': `Row ${index + 1} ${a.name}` })}
        </td>
      ))}
      <td className="col-add" />
    </tr>
  );
});

function ColumnDialog({ open, column, existingNames, highestMark, onClose, onSave }) {
  const [name, setName] = useState('');
  const [max, setMax] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(column?.name ?? '');
    setMax(column ? String(column.max_score) : '');
    setError('');
  }, [open, column]);

  const submit = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    const maxScore = Number(max);
    if (!trimmed) return setError('Give the assignment a name');
    if (existingNames.includes(trimmed.toLowerCase())) return setError('Another column already has this name');
    if (!max.trim() || !Number.isFinite(maxScore) || maxScore <= 0) return setError('Max score must be a number greater than 0');
    if (maxScore < highestMark) return setError(`A student already has ${highestMark} in this column. Max score can't be lower than that.`);
    onSave({ name: trimmed, max_score: maxScore });
  };

  return (
    <Modal open={open} onClose={onClose} title={column ? 'Edit column' : 'Add a column'} size="sm">
      <form onSubmit={submit} noValidate>
        <Field label="Assignment name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Assignment 3, Quiz 2, Mid-term" maxLength={60} />
        </Field>
        <Field label="Max score" hint="The highest mark a student can get">
          <input className="input" value={max} onChange={(e) => setMax(e.target.value)} inputMode="decimal" placeholder="e.g. 10" />
        </Field>
        {error && <p className="form-error">{error}</p>}
        <div className="form-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary">{column ? 'Update column' : 'Add column'}</Button>
        </div>
      </form>
    </Modal>
  );
}
