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
  assert.deepEqual(res, { mergedHabitsCount: 0, migratedCheckinsCount: 0 });
  assert.equal((await db.fetchAllHabits()).length, 2);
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
    assert.deepEqual(res, { mergedHabitsCount: 0, migratedCheckinsCount: 0 });
  } finally {
    conn.withTransactionAsync = realTransaction;
    console.warn = originalWarn;
  }

  assert.deepEqual((await db.fetchAllHabits()).map((h) => h.id).sort(), ['h_f1', 'h_f2']);
});

test('sqlite: after a merge the memory mirror matches SQLite, including saves made during it', async () => {
  await db.resetDatabase();
  await db.saveHabitRecord(makeHabit('h_m1', 'الصلاة', '2026-09-01T00:00:00.000Z'));
  await db.saveHabitRecord(makeHabit('h_m2', 'الصلاة', '2026-09-05T00:00:00.000Z'));
  await db.saveCheckinRecord(makeCheckin('c_m1', 'h_m1', '2026-09-18'));
  await db.saveCheckinRecord({ ...makeCheckin('c_m2', 'h_m2', '2026-09-18'), count: 3, note: 'ب' });
  await db.saveCheckinRecord(makeCheckin('c_m3', 'h_m2', '2026-09-19'));
  await db.saveCheckinRecord(makeCheckin('c_m4', 'h_m1', '2026-09-20'));
  await db.saveCheckinRecord(makeCheckin('c_m5', 'h_m1', '2026-09-21'));

  const conn: any = await expoSqliteAdapter.openDatabaseAsync();
  const realTransaction = conn.withTransactionAsync;
  const savesDuringMerge: Promise<void>[] = [];
  // While the merge transaction runs, the user saves another habit, re-saves the duplicate
  // the merge retires, and edits a check-in. Their SQLite writes queue behind the merge.
  conn.withTransactionAsync = async (task: () => Promise<void>) => {
    savesDuringMerge.push(
      db.saveHabitRecord(makeHabit('h_other', 'الماء', '2026-09-10T00:00:00.000Z')),
      db.saveHabitRecord(makeHabit('h_m2', 'الصلاة', '2026-09-05T00:00:00.000Z')),
      db.saveCheckinRecord({ ...makeCheckin('c_m5', 'h_m1', '2026-09-21'), count: 4 })
    );
    await realTransaction(task);
  };
  try {
    const res = await withTimeout(db.deduplicateLocalHabits(), 2000, 'deduplicateLocalHabits');
    assert.equal(res.mergedHabitsCount, 1);
    assert.equal(savesDuringMerge.length, 3);
    await withTimeout(Promise.all(savesDuringMerge), 2000, 'saves made during the merge');
  } finally {
    conn.withTransactionAsync = realTransaction;
  }

  const view = async () => ({
    habits: (await db.fetchAllHabits()).map((h) => h.id).sort(),
    checkins: (await db.fetchAllCheckins())
      .map((c) => `${c.id}:${c.habitId}:${c.count}:${c.note ?? ''}`)
      .sort(),
    deleted: (await db.fetchDeletedHabitIds()).sort(),
  });
  const inSqlite = await view();

  // Read the memory mirror: make SQLite reads fail so the fallback answers.
  const realGetAll = conn.getAllAsync;
  conn.getAllAsync = async () => {
    throw new Error('simulated read failure');
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  let inMemory: Awaited<ReturnType<typeof view>>;
  try {
    inMemory = await view();
  } finally {
    conn.getAllAsync = realGetAll;
    console.warn = originalWarn;
  }

  assert.deepEqual(inMemory, inSqlite);
  assert.ok(inSqlite.habits.includes('h_m1') && inSqlite.habits.includes('h_other'));
  assert.deepEqual(inSqlite.checkins, [
    'c_m1:h_m1:3:ب',
    'c_m3:h_m1:1:',
    'c_m4:h_m1:1:',
    'c_m5:h_m1:4:',
  ]);
});
