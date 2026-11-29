/**
 * The startup idle job merges habits that share a name (deduplicateLocalHabits). The
 * store must then reflect the merge in the same session; otherwise the deleted duplicate
 * stays on screen and tapping it writes check-ins for a habit id that no longer exists.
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

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('store and reminders drop merged duplicate habits after the startup dedup job', async () => {
  await db.initDatabase();
  // h_read_a keeps the most check-ins, so it is the canonical habit for "القراءة".
  await db.saveHabitRecord(makeHabit('h_read_a', 'القراءة', '2026-01-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_read_b', '  القراءة ', '2026-02-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_walk', 'المشي', '2026-01-15T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_a1', 'h_read_a', 1));
  await db.saveCheckinRecord(makeCheckin('c_a2', 'h_read_a', 2));
  await db.saveCheckinRecord(makeCheckin('c_b1', 'h_read_b', 3));
  await db.saveCheckinRecord(makeCheckin('c_w1', 'h_walk', 1));

  await useHabitStore.getState().init();

  // Before the idle job runs, the store mirrors the pre-merge database.
  const initial = useHabitStore.getState();
  expect(initial.habits.map((h) => h.id).sort()).toEqual(['h_read_a', 'h_read_b', 'h_walk']);
  const checkinsBeforeMerge = initial.checkins;

  // runWhenIdle fires after 1.5s; waitFor advances the fake clock while polling.
  await waitFor(
    () => {
      expect(
        useHabitStore
          .getState()
          .habits.map((h) => h.id)
          .sort()
      ).toEqual(['h_read_a', 'h_walk']);
    },
    { timeout: 3000 }
  );

  const { checkins } = useHabitStore.getState();
  expect(checkins).not.toBe(checkinsBeforeMerge);
  expect(checkins.some((c) => c.habitId === 'h_read_b')).toBe(false);
  expect(checkins.find((c) => c.id === 'c_b1')?.habitId).toBe('h_read_a');
  expect(checkins).toHaveLength(4);

  // The store now matches what SQLite holds after the merge.
  expect((await db.fetchAllHabits()).map((h) => h.id).sort()).toEqual(['h_read_a', 'h_walk']);
  expect(await db.fetchDeletedHabitIds()).toContain('h_read_b');

  // Reminders are rescheduled once, from the merged habits, so the deleted duplicate's
  // reminder is not left scheduled.
  await waitFor(
    () => {
      expect(rescheduleMock).toHaveBeenCalled();
      expect(rescheduleMock.mock.lastCall![0].map((h) => h.id).sort()).toEqual([
        'h_read_a',
        'h_walk',
      ]);
    },
    { timeout: 3000 }
  );
  expect(rescheduleMock).toHaveBeenCalledTimes(1);
  expect(rescheduleMock.mock.lastCall!.slice(1)).toEqual([true, false, '21:00']);
});
