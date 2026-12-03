import test from 'node:test';
import assert from 'node:assert/strict';
import { applyHabitMerge, hasDuplicateHabitNames } from '../src/utils/habitMerge.ts';
import type { Habit, HabitCheckin } from '../src/types/habit.ts';

const habit = (id: string): Habit => ({
  id,
  name: id,
  icon: 'book-outline',
  color: '#0D9488',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const checkin = (
  id: string,
  habitId: string,
  date: string,
  extra: Partial<HabitCheckin> = {}
): HabitCheckin => ({
  id,
  habitId,
  date,
  count: 1,
  completed: true,
  updatedAt: `${date}T10:00:00.000Z`,
  ...extra,
});

test('applyHabitMerge drops the duplicate and folds its check-ins into the kept habit', () => {
  const result = applyHabitMerge(
    [habit('keep'), habit('dup'), habit('other')],
    [
      checkin('k1', 'keep', '2026-11-01', { note: 'أ' }),
      checkin('d1', 'dup', '2026-11-01', { count: 3, note: 'ب' }),
      checkin('d2', 'dup', '2026-11-02', { completed: false }),
      checkin('o1', 'other', '2026-11-01'),
    ],
    { dup: 'keep' }
  );

  assert.deepEqual(
    result.habits.map((h) => h.id),
    ['keep', 'other']
  );
  assert.deepEqual(
    result.checkins.map((c) => [c.id, c.habitId]),
    [
      ['k1', 'keep'],
      ['o1', 'other'],
      ['d2', 'keep'],
    ]
  );
  // Same date: the kept row stays and takes the higher count and both notes.
  assert.deepEqual(result.checkins[0], {
    ...checkin('k1', 'keep', '2026-11-01'),
    count: 3,
    note: 'أ | ب',
  });
  assert.equal(result.checkins[2].completed, false);
});

test('applyHabitMerge does not bring back a habit deleted before the merge was applied', () => {
  const result = applyHabitMerge(
    [habit('other')],
    [checkin('d1', 'dup', '2026-11-01'), checkin('o1', 'other', '2026-11-01')],
    { dup: 'keep' }
  );

  assert.deepEqual(
    result.habits.map((h) => h.id),
    ['other']
  );
  // The kept habit is gone, so the duplicate's rows are dropped rather than left orphaned.
  assert.deepEqual(
    result.checkins.map((c) => c.id),
    ['o1']
  );
});

test('applyHabitMerge leaves habits and check-ins unchanged when nothing was merged', () => {
  const habits = [habit('a')];
  const checkins = [checkin('c1', 'a', '2026-11-01')];
  const result = applyHabitMerge(habits, checkins, {});
  assert.deepEqual(result, { habits, checkins });
});

test('hasDuplicateHabitNames matches names the way the database merge does', () => {
  const named = (id: string, name: string): Habit => ({ ...habit(id), name });
  assert.equal(hasDuplicateHabitNames([named('a', 'القراءة'), named('b', 'المشي')]), false);
  assert.equal(hasDuplicateHabitNames([named('a', 'القراءة'), named('b', '  القراءة ')]), true);
  assert.equal(hasDuplicateHabitNames([named('a', 'Walk'), named('b', 'walk')]), true);
  assert.equal(hasDuplicateHabitNames([]), false);
});
