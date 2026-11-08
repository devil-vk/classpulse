// Pure helpers for the Student Data sheet's edit draft.
//
// Draft shape (all cell values are strings while editing):
//   { assessments: [{ key, id?, name, max_score }],
//     students:    [{ key, id?, roll_no, name, marks: { [assessmentKey]: string } }] }

export const compareRoll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;

export function sheetToDraft(sheet) {
  const assessments = sheet.assessments.map((a) => ({ key: `a${a.id}`, id: a.id, name: a.name, max_score: a.max_score }));
  const students = sheet.students.map((s) => ({
    key: `s${s.id}`,
    id: s.id,
    roll_no: s.roll_no,
    name: s.name,
    marks: Object.fromEntries(sheet.assessments.map((a) => [`a${a.id}`, s.marks[a.id] == null ? '' : String(s.marks[a.id])])),
  }));
  return { assessments, students };
}

/** A newly added row nobody typed into; silently dropped on save. */
export function isBlankRow(row) {
  return !row.roll_no.trim() && !row.name.trim() && Object.values(row.marks).every((v) => !String(v).trim());
}

/** Returns { errors: { [rowKey]: { [field]: message } }, count }. */
export function validateDraft(draft) {
  const errors = {};
  let count = 0;
  const flag = (rowKey, field, message) => {
    errors[rowKey] ??= {};
    if (!errors[rowKey][field]) count++;
    errors[rowKey][field] = message;
  };

  const rollOwner = new Map();
  for (const row of draft.students) {
    if (!row.id && isBlankRow(row)) continue;

    const roll = row.roll_no.trim();
    if (!roll) flag(row.key, 'roll_no', 'Roll number is required');
    else {
      const k = roll.toLowerCase();
      if (rollOwner.has(k)) {
        flag(row.key, 'roll_no', `Duplicate roll number ${roll}`);
        flag(rollOwner.get(k), 'roll_no', `Duplicate roll number ${roll}`);
      } else rollOwner.set(k, row.key);
    }
    if (!row.name.trim()) flag(row.key, 'name', 'Name is required');

    for (const a of draft.assessments) {
      const raw = String(row.marks[a.key] ?? '').trim();
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isFinite(n)) flag(row.key, a.key, 'Enter a number');
      else if (n < 0 || n > a.max_score) flag(row.key, a.key, `Must be between 0 and ${a.max_score}`);
    }
  }
  return { errors, count };
}

export function draftToPayload(draft) {
  return {
    assessments: draft.assessments.map((a) => ({ key: a.key, id: a.id, name: a.name.trim(), max_score: Number(a.max_score) })),
    students: draft.students
      .filter((row) => row.id || !isBlankRow(row))
      .map((row) => ({
        id: row.id,
        roll_no: row.roll_no.trim(),
        name: row.name.trim(),
        marks: Object.fromEntries(draft.assessments.map((a) => {
          const raw = String(row.marks[a.key] ?? '').trim();
          return [a.key, raw === '' ? null : Number(raw)];
        })),
      })),
  };
}
