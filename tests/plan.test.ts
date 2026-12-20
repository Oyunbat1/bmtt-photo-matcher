import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoBreak, emptyState, plan, type Photo, type Student } from '../lib/plan.ts';

const F = 0, L = -1.5, R = 1.5;
const shots = (yaws: (number | null)[], step = 4000): Photo[] => yaws.map((yaw, i) => ({ name: `p${i}`, time: i * step, yaw }));
const kids = (n: number): Student[] => Array.from({ length: n }, (_, i) => ({ id: `id${i}`, cls: '1а', last: 'A', first: `S${i}` }));
const sizes = (p: Photo[], s = emptyState()) => plan(p, kids(9), s).rows.map((r) => r.photos.length);

test('a photo facing the camera starts a new student', () => {
  assert.deepEqual(sizes(shots([F, L, R, F, R, L, F, L, R])), [3, 3, 3]);
});
test('a retake facing the camera stays with the same student', () => {
  assert.deepEqual(sizes(shots([F, F, L, R, F, L, R])), [4, 3]);
});
test('an extra profile shot stays with the same student', () => {
  assert.deepEqual(sizes(shots([F, L, R, R, F, L, R])), [4, 3]);
});
test('a profile with no face found does not split the student', () => {
  assert.deepEqual(sizes(shots([F, null, R, F, L, null])), [3, 3]);
});
test('without poses, groups split on gaps over 8 seconds', () => {
  const p: Photo[] = [0, 3, 6, 20, 23, 26, 40].map((s, i) => ({ name: `p${i}`, time: s * 1000 }));
  assert.equal(autoBreak(p, 3, false), true);
  assert.deepEqual(sizes(p), [3, 3, 1]);
});
test('suggestions follow the list order and continue after a manual pick', () => {
  const p = shots([F, L, R, F, L, R, F, L, R]);
  const s = { ...emptyState(), picks: { p3: 'id5' } };
  const P = plan(p, kids(9), s);
  assert.deepEqual(P.rows.map((r) => [r.student?.id, r.status]), [['id0', 'suggested'], ['id5', 'confirmed'], ['id6', 'suggested']]);
  assert.equal(P.confirmed, 1);
  assert.equal(P.missing.length, 8);
});
test('a suggestion never repeats a student confirmed elsewhere', () => {
  const p = shots([F, L, R, F, L, R]);
  const P = plan(p, kids(3), { ...emptyState(), picks: { p3: 'id0' } });
  assert.deepEqual(P.rows.map((r) => r.student?.id), ['id1', 'id0']);
  assert.deepEqual(P.twice, []);
});
test('the same student confirmed twice is reported', () => {
  const P = plan(shots([F, L, R, F, L, R]), kids(3), { ...emptyState(), picks: { p0: 'id1', p3: 'id1' } });
  assert.deepEqual(P.twice, ['id1']);
});
test('forced split, forced merge, skipped photo and "not a student"', () => {
  const p = shots([F, L, R, F, L, R]);
  assert.deepEqual(sizes(p, { ...emptyState(), brk: { p2: true } }), [2, 1, 3]);
  assert.deepEqual(sizes(p, { ...emptyState(), brk: { p3: false } }), [6]);
  assert.deepEqual(sizes(p, { ...emptyState(), skip: ['p1'] }), [2, 3]);
  const P = plan(p, kids(2), { ...emptyState(), picks: { p0: '' } });
  assert.deepEqual(P.rows.map((r) => [r.status, r.student?.id]), [['not_student', undefined], ['suggested', 'id0']]);
  assert.equal(P.confirmed, 1);
});
test('more groups than students leaves the rest unassigned; a pick from another class is ignored', () => {
  const p = shots([F, L, R, F, L, R]);
  assert.deepEqual(plan(p, kids(1), emptyState()).rows.map((r) => r.status), ['suggested', 'none']);
  assert.deepEqual(plan(p, kids(1), { ...emptyState(), picks: { p0: 'other' } }).rows.map((r) => r.status), ['suggested', 'none']);
  assert.deepEqual(plan([], kids(1), emptyState()).rows, []);
});
