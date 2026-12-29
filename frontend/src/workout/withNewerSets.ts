import type { WorkoutSet } from '../shared/types'

// The list from the server, plus what the screen has and that answer could not know about yet: sets still
// waiting to be saved (their temporary ids are negative), and sets saved while it was on its way
export function withNewerSets(fresh: WorkoutSet[], current: WorkoutSet[]): WorkoutSet[] {
  const newest = Math.max(0, ...fresh.map((set) => set.id))
  return [...fresh, ...current.filter((set) => set.id < 0 || set.id > newest)]
}
