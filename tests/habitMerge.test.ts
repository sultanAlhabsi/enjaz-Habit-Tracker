import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDuplicateHabitNames } from '../src/utils/habitMerge.ts';
import type { Habit } from '../src/types/habit.ts';

const named = (id: string, name: string): Habit => ({
  id,
  name,
  icon: 'book-outline',
  color: '#0D9488',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
});

test('hasDuplicateHabitNames matches names the way the database merge does', () => {
  assert.equal(hasDuplicateHabitNames([named('a', 'القراءة'), named('b', 'المشي')]), false);
  assert.equal(hasDuplicateHabitNames([named('a', 'القراءة'), named('b', '  القراءة ')]), true);
  assert.equal(hasDuplicateHabitNames([named('a', 'Walk'), named('b', 'walk')]), true);
  assert.equal(hasDuplicateHabitNames([]), false);
});
