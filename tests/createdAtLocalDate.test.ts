import test from 'node:test';
import assert from 'node:assert/strict';
import { isHabitDueOnDate, calculateHabitStats } from '../src/utils/habitUtils.ts';
import type { Habit, HabitCheckin } from '../src/types/habit.ts';

// createdAt is stored as a UTC ISO string (dayjs().toISOString()), but every
// schedule comparison works on local calendar days. These tests pin the
// timezone so the creation day must be read in local time, not UTC.

const withTimezone = (tz: string, fn: () => void) => {
  const previous = process.env.TZ;
  process.env.TZ = tz;
  try {
    fn();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
};

const dailyHabit = (createdAt: string): Habit => ({
  id: 'tz-habit',
  name: 'قراءة',
  icon: 'book-outline',
  color: '#2A4B3A',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt,
});

const doneOn = (date: string): HabitCheckin => ({
  id: `c-${date}`,
  habitId: 'tz-habit',
  date,
  completed: true,
  count: 1,
});

test('UTC+4: habit created at 01:30 local is not due on the previous local day', () => {
  withTimezone('Asia/Muscat', () => {
    // 2026-12-04 01:30 in Muscat
    const habit = dailyHabit('2026-12-03T21:30:00.000Z');
    assert.equal(isHabitDueOnDate(habit, '2026-12-03'), false);
    assert.equal(isHabitDueOnDate(habit, '2026-12-04'), true);
  });
});

test('UTC+4: habit created after midnight and done the same day has a 100% rate', () => {
  withTimezone('Asia/Muscat', () => {
    const habit = dailyHabit('2026-12-03T21:30:00.000Z');
    const stats = calculateHabitStats(habit, [doneOn('2026-12-04')], '2026-12-04');
    assert.equal(stats.completionRate, 100);
  });
});

test('UTC-5: habit created at 21:30 local is due on that same local day', () => {
  withTimezone('America/New_York', () => {
    // 2026-12-03 21:30 in New York
    const habit = dailyHabit('2026-12-04T02:30:00.000Z');
    assert.equal(isHabitDueOnDate(habit, '2026-12-03'), true);
    assert.equal(isHabitDueOnDate(habit, '2026-12-02'), false);
  });
});

test('A date-only createdAt keeps its calendar day in any timezone', () => {
  withTimezone('America/New_York', () => {
    const habit = dailyHabit('2026-12-04');
    assert.equal(isHabitDueOnDate(habit, '2026-12-03'), false);
    assert.equal(isHabitDueOnDate(habit, '2026-12-04'), true);
  });
});

test('UTC+4: habit archived at 01:30 local is still due on its local archive day', () => {
  withTimezone('Asia/Muscat', () => {
    // Created 2026-12-01, archived 2026-12-04 01:30 in Muscat.
    const habit: Habit = {
      ...dailyHabit('2026-12-01T08:00:00.000Z'),
      archivedAt: '2026-12-03T21:30:00.000Z',
    };
    assert.equal(isHabitDueOnDate(habit, '2026-12-04', false), true);
    assert.equal(isHabitDueOnDate(habit, '2026-12-05', false), false);
  });
});

test('UTC+4: the local archive day is still a scheduled day in the stats', () => {
  withTimezone('Asia/Muscat', () => {
    // Created 2026-12-03, archived 2026-12-04 01:30 local: two due days, one done.
    const habit: Habit = {
      ...dailyHabit('2026-12-03T08:00:00.000Z'),
      archivedAt: '2026-12-03T21:30:00.000Z',
    };
    const stats = calculateHabitStats(habit, [doneOn('2026-12-03')], '2026-12-04');
    assert.equal(stats.completionRate, 50);
  });
});
