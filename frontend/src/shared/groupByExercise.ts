// Puts the sets of each exercise together, in the order the exercises first appear. Returns [exerciseId, sets] pairs
export function groupByExercise<T extends { exercise_id: number }>(sets: T[]): [number, T[]][] {
  const groups = new Map<number, T[]>()
  for (const set of sets) {
    groups.set(set.exercise_id, [...(groups.get(set.exercise_id) ?? []), set])
  }
  return [...groups.entries()]
}

// The sets that count. Warm-ups are left out of every number: records, sets and volume
export function withoutWarmups<T extends { warmup: boolean }>(sets: T[]): T[] {
  return sets.filter((set) => !set.warmup)
}
