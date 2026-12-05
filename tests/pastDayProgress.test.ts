import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getHabitsForDate,
  getProgressHabitsForDate,
  calculateOverallStats,
  formatDailySummaryForShare,
} from '../src/utils/habitUtils.ts';
import type { Habit, HabitCheckin } from '../src/types/habit.ts';

// On a past day the home list shows every active habit so it can be logged
// retroactively, but the "X من Y مكتملة" progress must only count habits that
// existed that day, plus any habit actually logged that day.

const habit = (id: string, name: string, createdAt: string): Habit => ({
  id,
  name,
  icon: 'book-outline',
  color: '#2A4B3A',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt,
});

const doneOn = (habitId: string, date: string): HabitCheckin => ({
  id: `${habitId}-${date}`,
  habitId,
  date,
  completed: true,
  count: 1,
});

const older = habit('older', 'قراءة', '2026-12-01T08:00:00.000Z');
const newer = habit('newer', 'مشي', '2026-12-03T08:00:00.000Z');
const PAST_DAY = '2026-12-02';

test('the past-day list still shows a habit created later, for retroactive logging', () => {
  const listed = getHabitsForDate([older, newer], [doneOn('older', PAST_DAY)], PAST_DAY);
  assert.deepEqual(listed.map((h) => h.id).sort(), ['newer', 'older']);
});

test('past-day progress ignores a habit created later and not logged that day', () => {
  const counted = getProgressHabitsForDate([older, newer], [doneOn('older', PAST_DAY)], PAST_DAY);
  assert.deepEqual(
    counted.map((h) => h.id),
    ['older']
  );
});

test('past-day progress counts a habit created later once it is logged that day', () => {
  const checkins = [doneOn('older', PAST_DAY), doneOn('newer', PAST_DAY)];
  const counted = getProgressHabitsForDate([older, newer], checkins, PAST_DAY);
  assert.deepEqual(counted.map((h) => h.id).sort(), ['newer', 'older']);
});

test('overall stats for a past day count only habits that existed that day', () => {
  const stats = calculateOverallStats([older, newer], [doneOn('older', PAST_DAY)], PAST_DAY);
  assert.equal(stats.todayTotalCount, 1);
  assert.equal(stats.todayCompletedCount, 1);
  assert.equal(stats.todayCompletionRate, 100);
});

test('the shared summary of a past day does not list a habit created later', () => {
  const text = formatDailySummaryForShare(PAST_DAY, [older, newer], [doneOn('older', PAST_DAY)]);
  assert.ok(text.includes('قراءة'));
  assert.ok(!text.includes('مشي'), text);
});

test('past-day progress counts a later habit with a partial log that day, as not completed', () => {
  const partial: HabitCheckin = {
    id: 'newer-partial',
    habitId: 'newer',
    date: PAST_DAY,
    completed: false,
    count: 1,
  };
  const checkins = [doneOn('older', PAST_DAY), partial];
  const counted = getProgressHabitsForDate([older, newer], checkins, PAST_DAY);
  assert.deepEqual(counted.map((h) => h.id).sort(), ['newer', 'older']);

  const stats = calculateOverallStats([older, newer], checkins, PAST_DAY);
  assert.equal(stats.todayTotalCount, 2);
  assert.equal(stats.todayCompletedCount, 1);
});

test('a note alone on a past day does not count a later habit', () => {
  const noteOnly: HabitCheckin = {
    id: 'newer-note',
    habitId: 'newer',
    date: PAST_DAY,
    completed: false,
    count: 0,
    note: 'ملاحظة',
  };
  const counted = getProgressHabitsForDate(
    [older, newer],
    [doneOn('older', PAST_DAY), noteOnly],
    PAST_DAY
  );
  assert.deepEqual(
    counted.map((h) => h.id),
    ['older']
  );
});
