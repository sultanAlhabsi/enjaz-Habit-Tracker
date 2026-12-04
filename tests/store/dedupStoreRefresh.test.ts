/**
 * Startup merges habits that share a name (deduplicateLocalHabits) before the store first
 * shows them; otherwise the deleted duplicate stays on screen and tapping it writes
 * check-ins for a habit id that no longer exists.
 *
 * Runs the real store and the real database.ts against SQLite (node:sqlite), so the
 * production SQL merge path is exercised rather than the in-memory fallback.
 */
import dayjs from 'dayjs';
import { waitFor } from '@testing-library/react-native';
import type { Habit, HabitCheckin } from '../../src/types/habit';

jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = require('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => {
      sqlite.exec(sql);
    },
    runAsync: async (sql: string, params: any[] = []) => {
      const res = sqlite.prepare(sql).run(...params);
      return { changes: Number(res.changes), lastInsertRowId: Number(res.lastInsertRowid) };
    },
    getAllAsync: async (sql: string, params: any[] = []) => sqlite.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, params: any[] = []) =>
      sqlite.prepare(sql).get(...params) ?? null,
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return { openDatabaseAsync: async () => db };
});

// Side-effect services the idle job also touches; irrelevant to the merge itself.
jest.mock('../../src/services/notificationService.ts', () => ({
  scheduleHabitReminder: jest.fn(async () => {}),
  cancelHabitReminders: jest.fn(async () => {}),
  rescheduleAllHabitReminders: jest.fn(async () => {}),
  requestNotificationPermissions: jest.fn(async () => true),
  scheduleEveningReviewReminder: jest.fn(async () => {}),
  cancelEveningReviewReminder: jest.fn(async () => {}),
}));
jest.mock('../../src/services/soundService.ts', () => ({
  initSound: jest.fn(async () => {}),
  playCompletionSound: jest.fn(async () => {}),
}));
jest.mock('../../src/services/reviewService.ts', () => ({
  maybeRequestReview: jest.fn(async () => {}),
}));
jest.mock('../../src/services/telemetryService.ts', () => ({
  setDiagnosticsEnabled: jest.fn(),
}));
jest.mock('../../src/services/neonService.ts', () => ({
  isCloudSyncConfigured: () => false,
}));
jest.mock('../../src/services/syncService.ts', () => ({
  syncWithNeon: jest.fn(async () => ({ success: false, state: 'idle' })),
  pushHabitChangeAsync: jest.fn(async () => {}),
  pushHabitDeletionAsync: jest.fn(async () => {}),
  pushCheckinChangeAsync: jest.fn(async () => {}),
  pushMetaChangeAsync: jest.fn(async () => {}),
  getLastSyncTime: jest.fn(async () => null),
}));

import * as db from '../../src/services/database.ts';
import { rescheduleAllHabitReminders } from '../../src/services/notificationService.ts';
import { useHabitStore } from '../../src/store/useHabitStore.ts';

const rescheduleMock = rescheduleAllHabitReminders as jest.MockedFunction<
  typeof rescheduleAllHabitReminders
>;

const makeHabit = (id: string, name: string, createdAt: string): Habit => ({
  id,
  name,
  icon: 'book-outline',
  color: '#0D9488',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt,
});

const makeCheckin = (id: string, habitId: string, daysAgo: number): HabitCheckin => {
  const date = dayjs().subtract(daysAgo, 'day').format('YYYY-MM-DD');
  return {
    id,
    habitId,
    date,
    count: 1,
    completed: true,
    updatedAt: `${date}T10:00:00.000Z`,
  };
};

beforeEach(async () => {
  jest.useFakeTimers();
  // Each test seeds its own data, so it also passes when run alone.
  await db.initDatabase();
  await db.resetDatabase();
  useHabitStore.setState({ habits: [], checkins: [] });
  rescheduleMock.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

test('startup merges duplicate habits before the store first shows them', async () => {
  // h_read_a keeps the most check-ins, so it is the canonical habit for "القراءة".
  await db.saveHabitRecord(makeHabit('h_read_a', 'القراءة', '2026-01-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_read_b', '  القراءة ', '2026-02-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_walk', 'المشي', '2026-01-15T00:00:00.000Z'));
  // An imported Loop habit with the same name and more check-ins. The one-time Loop purge
  // must land first; otherwise the merge would keep it and the purge would delete h_walk's data.
  await db.saveHabitRecord(makeHabit('loop_walk', 'المشي', '2025-12-01T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_a1', 'h_read_a', 1));
  await db.saveCheckinRecord(makeCheckin('c_a2', 'h_read_a', 2));
  await db.saveCheckinRecord(makeCheckin('c_a3', 'h_read_a', 4));
  await db.saveCheckinRecord(makeCheckin('c_b1', 'h_read_b', 3));
  // Same date as c_a1, so the merge folds it into c_a1 instead of moving it.
  await db.saveCheckinRecord({ ...makeCheckin('c_b2', 'h_read_b', 1), count: 2, note: 'ملاحظة' });
  await db.saveCheckinRecord(makeCheckin('c_w1', 'h_walk', 1));
  await db.saveCheckinRecord(makeCheckin('c_l1', 'loop_walk', 1));
  await db.saveCheckinRecord(makeCheckin('c_l2', 'loop_walk', 2));

  const everShown = new Set<string>();
  const unsubscribe = useHabitStore.subscribe((state) => {
    state.habits.forEach((h) => everShown.add(h.id));
  });
  try {
    await useHabitStore.getState().init();
  } finally {
    unsubscribe();
  }

  // The duplicate never reaches the store, so it can never be tapped or re-saved.
  expect(everShown.has('h_read_b')).toBe(false);
  const { habits, checkins } = useHabitStore.getState();
  expect(habits.map((h) => h.id).sort()).toEqual(['h_read_a', 'h_walk']);
  expect(checkins.map((c) => c.id).sort()).toEqual(['c_a1', 'c_a2', 'c_a3', 'c_b1', 'c_w1']);
  expect(checkins.find((c) => c.id === 'c_b1')?.habitId).toBe('h_read_a');
  expect(checkins.find((c) => c.id === 'c_a1')).toMatchObject({ count: 2, note: 'ملاحظة' });

  // SQLite agrees: the duplicate is tombstoned, and h_walk kept its own check-in.
  expect((await db.fetchAllHabits()).map((h) => h.id).sort()).toEqual(['h_read_a', 'h_walk']);
  expect(await db.fetchDeletedHabitIds()).toContain('h_read_b');
  expect((await db.fetchCheckinsForHabit('h_walk')).map((c) => c.id)).toEqual(['c_w1']);

  // Reminders are rescheduled once, from the merged habits.
  await waitFor(
    () => {
      expect(rescheduleMock).toHaveBeenCalled();
    },
    { timeout: 3000 }
  );
  expect(rescheduleMock).toHaveBeenCalledTimes(1);
  expect(rescheduleMock.mock.lastCall![0].map((h) => h.id).sort()).toEqual(['h_read_a', 'h_walk']);
  expect(rescheduleMock.mock.lastCall!.slice(1)).toEqual([true, false, '21:00']);
});

test('manual duplicate cleanup merges habits and loads every check-in', async () => {
  await db.saveHabitRecord(makeHabit('h_walk', 'المشي', '2026-01-15T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_x1', 'الماء', '2026-03-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_x2', 'الماء', '2026-03-05T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_x1', 'h_x1', 1));
  await db.saveCheckinRecord(makeCheckin('c_x2', 'h_x2', 2));
  // Older than the 90-day window the store holds after startup or a cloud sync.
  await db.saveCheckinRecord(makeCheckin('c_w_old', 'h_walk', 200));

  const [habits, checkins] = await Promise.all([db.fetchAllHabits(), db.fetchRecentCheckins(90)]);
  useHabitStore.setState({ habits, checkins });
  expect(checkins.some((c) => c.id === 'c_w_old')).toBe(false);

  const res = await useHabitStore.getState().deduplicateHabits();
  expect(res.mergedHabitsCount).toBe(1);

  const state = useHabitStore.getState();
  expect(state.habits.map((h) => h.id).sort()).toEqual(['h_walk', 'h_x1']);
  expect(state.checkins.find((c) => c.id === 'c_x2')?.habitId).toBe('h_x1');
  // Every check-in is loaded, so toggling an old day finds its existing record.
  expect(state.checkins.some((c) => c.id === 'c_w_old')).toBe(true);
});

test('startup merge keeps a real check-in that shares today with a legacy demo row', async () => {
  // Old mock-data versions left "checkin_" rows for today; startup deletes those rows.
  await db.saveHabitRecord(makeHabit('h_y1', 'التأمل', '2026-04-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_y2', 'التأمل', '2026-04-05T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('checkin_demo', 'h_y1', 0));
  await db.saveCheckinRecord(makeCheckin('c_y1', 'h_y1', 1));
  await db.saveCheckinRecord({ ...makeCheckin('c_y2', 'h_y2', 0), note: 'حقيقي' });

  await useHabitStore.getState().init();

  // The demo row is removed before the merge, so the duplicate's real check-in moves to the
  // kept habit instead of being folded into the demo row and deleted with it.
  const today = dayjs().format('YYYY-MM-DD');
  const stored = (await db.fetchCheckinsForHabit('h_y1')).find((c) => c.date === today);
  expect(stored).toMatchObject({ id: 'c_y2', note: 'حقيقي' });
  const shown = useHabitStore
    .getState()
    .checkins.find((c) => c.habitId === 'h_y1' && c.date === today);
  expect(shown?.id).toBe('c_y2');
});
