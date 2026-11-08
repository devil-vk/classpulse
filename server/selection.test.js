// Unit tests for the pure viva-selection logic — the core of the product.
// Run with `npm test`. DB_PATH is pointed at a throwaway file so importing the module
// (which opens SQLite) never touches the real database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

process.env.DB_PATH = path.join(os.tmpdir(), `classpulse-unit-${process.pid}.db`);
// Dynamic import AFTER setting DB_PATH, so db.js opens the temp file, not data/classpulse.db.
const { pickPlan, selectStudents } = await import('./selection.js');

/** Build `n` students ordered by roll ('01','02',...), each scored via scoreFn(index). */
function mkPerf(n, scoreFn = () => null) {
  return Array.from({ length: n }, (_, i) => {
    const roll = String(i + 1).padStart(2, '0');
    return { id: i + 1, roll_no: roll, name: `S${roll}`, score: scoreFn(i), vivaAsked: 0 };
  });
}

test('pickPlan: empty class picks nobody', () => {
  assert.deepEqual(pickPlan(0, 0), { total: 0, attention: 0, rotation: 0 });
});

test('pickPlan: ~10% of the class, at least one', () => {
  assert.deepEqual(pickPlan(10, 10), { total: 1, attention: 1, rotation: 0 });
  assert.deepEqual(pickPlan(20, 20), { total: 2, attention: 1, rotation: 1 });
  assert.deepEqual(pickPlan(100, 100), { total: 10, attention: 5, rotation: 5 });
});

test('pickPlan: with no scored students yet, every pick is rotation', () => {
  assert.deepEqual(pickPlan(37, 0), { total: 4, attention: 0, rotation: 4 });
});

test('pickPlan: attention never exceeds the number of scored students', () => {
  assert.deepEqual(pickPlan(100, 3), { total: 10, attention: 3, rotation: 7 });
});

test('selectStudents: no scores → pure round robin from the top', () => {
  const perf = mkPerf(20);
  const { attention, rotation, nextCursor } = selectStudents(perf, '');
  assert.equal(attention.length, 0);
  assert.deepEqual(rotation.map((p) => p.roll_no), ['01', '02']);
  assert.equal(nextCursor, '02');
});

test('selectStudents: round robin resumes after the saved cursor', () => {
  const perf = mkPerf(20);
  const { rotation, nextCursor } = selectStudents(perf, '02');
  assert.deepEqual(rotation.map((p) => p.roll_no), ['03', '04']);
  assert.equal(nextCursor, '04');
});

test('selectStudents: round robin wraps around the end of the roster', () => {
  const perf = mkPerf(20);
  const { rotation, nextCursor } = selectStudents(perf, '19');
  assert.deepEqual(rotation.map((p) => p.roll_no), ['20', '01']);
  assert.equal(nextCursor, '01');
});

test('selectStudents: lowest performers go to the attention half', () => {
  // score ascending with roll, so '01' is the weakest.
  const perf = mkPerf(20, (i) => i);
  const { attention, rotation } = selectStudents(perf, '');
  assert.deepEqual(attention.map((p) => p.roll_no), ['01']);
  // rotation skips anyone already picked for attention.
  assert.equal(rotation.length, 1);
  assert.ok(!rotation.some((p) => p.roll_no === '01'));
});

test('selectStudents: a student picked for attention is not also picked by rotation', () => {
  const perf = mkPerf(40, (i) => i);
  const { attention, rotation } = selectStudents(perf, '');
  const ids = new Set(attention.map((p) => p.id));
  assert.ok(!rotation.some((p) => ids.has(p.id)), 'no overlap between attention and rotation');
});
