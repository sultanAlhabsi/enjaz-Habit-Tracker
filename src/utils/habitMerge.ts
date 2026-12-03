import type { Habit, HabitCheckin } from '../types/habit';

interface CheckinValues {
  completed: boolean;
  count: number;
  note?: string | null;
}

/**
 * Whether any two habits share a name under the key deduplicateLocalHabits merges on
 * (trimmed, case-insensitive). Lets startup skip the merge on the common, duplicate-free path.
 */
export const hasDuplicateHabitNames = (habits: Habit[]): boolean => {
  const seen = new Set<string>();
  for (const h of habits) {
    const key = h.name.trim().toLowerCase();
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
};

/**
 * Combine two check-ins on the same date when duplicate habits are merged: completed if
 * either was, the higher count, and both notes when they differ.
 */
export const mergeCheckinValues = (
  kept: CheckinValues,
  merged: CheckinValues
): { completed: boolean; count: number; note: string | null | undefined } => {
  let note = kept.note;
  if (!note && merged.note) {
    note = merged.note;
  } else if (note && merged.note && note !== merged.note) {
    note = `${note} | ${merged.note}`;
  }
  return {
    completed: kept.completed || merged.completed,
    count: Math.max(kept.count, merged.count),
    note,
  };
};

/**
 * Apply a duplicate-habit merge to habits and check-ins already in memory, the way
 * deduplicateLocalHabits applied it in SQLite: drop each merged-away habit and fold its
 * check-ins into the habit it was merged into. `mergedInto` maps duplicate id to kept id.
 */
export const applyHabitMerge = (
  habits: Habit[],
  checkins: HabitCheckin[],
  mergedInto: Record<string, string>
): { habits: Habit[]; checkins: HabitCheckin[] } => {
  const targetOf = new Map(Object.entries(mergedInto));
  const keptHabits = habits.filter((h) => !targetOf.has(h.id));
  const keptIds = new Set(keptHabits.map((h) => h.id));
  const key = (habitId: string, date: string) => `${habitId}|${date}`;
  const next: HabitCheckin[] = [];
  const indexByKey = new Map<string, number>();

  for (const c of checkins) {
    if (targetOf.has(c.habitId)) continue;
    indexByKey.set(key(c.habitId, c.date), next.length);
    next.push(c);
  }

  for (const c of checkins) {
    const habitId = targetOf.get(c.habitId);
    // Skip rows of habits that stay, and drop rows whose kept habit was deleted meanwhile.
    if (habitId === undefined || !keptIds.has(habitId)) continue;
    const at = indexByKey.get(key(habitId, c.date));
    if (at === undefined) {
      indexByKey.set(key(habitId, c.date), next.length);
      next.push({ ...c, habitId });
    } else {
      const values = mergeCheckinValues(next[at], c);
      next[at] = { ...next[at], ...values, note: values.note ?? undefined };
    }
  }

  return { habits: keptHabits, checkins: next };
};
