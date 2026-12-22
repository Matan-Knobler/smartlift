// Puts the sets of each exercise together, in the order the exercises first appear. Returns [exerciseId, sets] pairs
export function groupByExercise<T extends { exercise_id: number }>(sets: T[]): [number, T[]][] {
  const groups = new Map<number, T[]>()
  for (const set of sets) {
    groups.set(set.exercise_id, [...(groups.get(set.exercise_id) ?? []), set])
  }
  return [...groups.entries()]
}
