import type { Habit } from '../types/habit';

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
