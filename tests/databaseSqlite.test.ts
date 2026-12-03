/**
 * Runs src/services/database.ts against a real SQLite engine (node:sqlite) instead of
 * the in-memory fallback used by database.test.ts, so the actual SQL paths are exercised.
 *
 * database.ts loads the native driver with `require('expo-sqlite')`. In this ESM test
 * runtime `require` is not defined, so a global shim maps 'expo-sqlite' to a small
 * adapter that exposes the subset of the expo-sqlite async API the module uses.
 * Each test file runs in its own process, so the shim does not leak into other tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import type { Habit, HabitCheckin } from '../src/types/habit.ts';

const createExpoSqliteAdapter = () => {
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
};

const expoSqliteAdapter = createExpoSqliteAdapter();
(globalThis as any).require = (id: string) => {
  if (id === 'expo-sqlite') return expoSqliteAdapter;
  throw new Error(`Unexpected require in test: ${id}`);
};

const db = await import('../src/services/database.ts');

const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not settle within ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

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

const makeCheckin = (id: string, habitId: string, date: string): HabitCheckin => ({
  id,
  habitId,
  date,
  count: 1,
  completed: true,
  updatedAt: `${date}T10:00:00.000Z`,
});

test('sqlite: deduplicateLocalHabits merges duplicates without stalling the query queue', async () => {
  await db.initDatabase();
  await db.resetDatabase();

  await db.saveHabitRecord(makeHabit('h_dup_1', 'القراءة', '2026-09-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_dup_2', 'القراءة', '2026-09-05T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_1', 'h_dup_1', '2026-09-18'));
  await db.saveCheckinRecord(makeCheckin('c_2', 'h_dup_2', '2026-09-19'));

  const res = await withTimeout(db.deduplicateLocalHabits(), 2000, 'deduplicateLocalHabits');
  assert.equal(res.mergedHabitsCount, 1);
  assert.equal(res.migratedCheckinsCount, 1);
  assert.deepEqual(res.mergedInto, { h_dup_2: 'h_dup_1' });

  // Later queries must still resolve after a merge (the queue must not be wedged).
  const habits = await withTimeout(db.fetchAllHabits(), 2000, 'fetchAllHabits after dedup');
  assert.deepEqual(
    habits.map((h) => h.id),
    ['h_dup_1']
  );

  const checkins = await withTimeout(db.fetchAllCheckins(), 2000, 'fetchAllCheckins after dedup');
  assert.equal(checkins.length, 2);
  assert.ok(checkins.every((c) => c.habitId === 'h_dup_1'));

  const deletedIds = await db.fetchDeletedHabitIds();
  assert.ok(deletedIds.includes('h_dup_2'));
});

test('sqlite: deduplicateLocalHabits is a no-op when names are unique', async () => {
  await db.resetDatabase();
  await db.saveHabitRecord(makeHabit('h_a', 'رياضة', '2026-09-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_b', 'قراءة', '2026-09-02T00:00:00.000Z'));

  const res = await withTimeout(db.deduplicateLocalHabits(), 2000, 'deduplicateLocalHabits');
  assert.deepEqual(res, { mergedHabitsCount: 0, migratedCheckinsCount: 0, mergedInto: {} });
  assert.equal((await db.fetchAllHabits()).length, 2);
});

test('sqlite: check-in writes that still name a merged-away habit land on the kept habit', async () => {
  await db.resetDatabase();
  await db.saveHabitRecord(makeHabit('h_k', 'الماء', '2026-09-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_d', 'الماء', '2026-09-05T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_k1', 'h_k', '2026-10-01'));
  await db.saveCheckinRecord(makeCheckin('c_k5', 'h_k', '2026-10-05'));
  await db.saveCheckinRecord(makeCheckin('c_k6', 'h_k', '2026-10-06'));
  await db.saveCheckinRecord(makeCheckin('c_d1', 'h_d', '2026-10-02'));
  await db.saveCheckinRecord(makeCheckin('c_d2', 'h_d', '2026-10-04'));

  const res = await withTimeout(db.deduplicateLocalHabits(), 2000, 'deduplicateLocalHabits');
  assert.deepEqual(res.mergedInto, { h_d: 'h_k' });

  // The store still showed h_d when these writes were issued, so they name the old id.
  await db.saveCheckinRecord({ ...makeCheckin('c_d1', 'h_d', '2026-10-02'), count: 3 });
  await db.saveCheckinRecord(makeCheckin('c_d_new', 'h_d', '2026-10-03'));
  await db.batchSaveCheckinRecords([makeCheckin('c_d_batch', 'h_d', '2026-10-07')]);
  await db.removeCheckinRecord('h_d', '2026-10-04');

  const all = await db.fetchAllCheckins();
  assert.deepEqual(
    all.filter((c) => c.habitId === 'h_d'),
    []
  );
  const kept = await db.fetchCheckinsForHabit('h_k');
  assert.deepEqual(kept.map((c) => c.id).sort(), [
    'c_d1',
    'c_d_batch',
    'c_d_new',
    'c_k1',
    'c_k5',
    'c_k6',
  ]);
  assert.equal(kept.find((c) => c.id === 'c_d1')?.count, 3);
});

test('sqlite: a failed merge transaction is not applied to the memory mirror', async () => {
  await db.resetDatabase();
  await db.saveHabitRecord(makeHabit('h_f1', 'المشي', '2026-09-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_f2', 'المشي', '2026-09-05T00:00:00.000Z'));

  const conn: any = await expoSqliteAdapter.openDatabaseAsync();
  const realTransaction = conn.withTransactionAsync;
  conn.withTransactionAsync = async () => {
    throw new Error('simulated SQLite failure');
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const res = await withTimeout(db.deduplicateLocalHabits(), 2000, 'deduplicateLocalHabits');
    // SQLite rolled back, so nothing was merged and the caller must not drop either habit.
    assert.deepEqual(res, { mergedHabitsCount: 0, migratedCheckinsCount: 0, mergedInto: {} });
  } finally {
    conn.withTransactionAsync = realTransaction;
    console.warn = originalWarn;
  }

  assert.deepEqual((await db.fetchAllHabits()).map((h) => h.id).sort(), ['h_f1', 'h_f2']);
});
