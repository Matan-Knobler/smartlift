// Following a program during a workout: the rules, with no React and no server in them
import { withoutWarmups } from '../shared/groupByExercise'
import { readStored, writeStored } from '../shared/storage'
import type { Program, ProgramDay, Workout, WorkoutSet } from '../shared/types'

// One place in the day, with what is really done in it today: exercise_id and weight_kg are of the swapped exercise, when there is one
export type PlanItem = ProgramDay["exercises"][number] & {
  position: number
  // What the plan asks for
  planned: { exercise_id: number; weight_kg: number | null }
  // Why it is another exercise: until an injury heals, or only in this workout
  swap: "injury" | "today" | null
  done: number
  // The trainee said it is done, with fewer sets than planned
  marked: boolean
}

export const isFinished = (item: PlanItem) => item.marked || item.done >= item.sets

// "Without a program" is a choice for one workout, kept only in this browser. Which day a workout follows is on the server
const WITHOUT_KEY = "withoutPlan"
export const isWithoutPlan = (workoutId: number) => readStored(WITHOUT_KEY) === String(workoutId)
export const saveWithoutPlan = (workoutId: number | null) => writeStored(WITHOUT_KEY, workoutId === null ? null : String(workoutId))

// The day after the last one that was trained, and the first again after the last
export function suggestedDay(program: Program, workoutId: number) {
  let latest = -1
  program.days.forEach((day, index) => {
    if (day.last == null || day.last.workout_id === workoutId) return
    if (latest < 0 || day.last.started_at > program.days[latest].last!.started_at) latest = index
  })
  return (latest + 1) % program.days.length
}

// The names of the days, with a number only where a name repeats: Push, Pull, Push becomes Push 1, Pull, Push 2
export function dayNames(days: { name: string }[]): string[] {
  const seen = new Map<string, number>()
  return days.map(({ name }) => {
    if (days.filter((other) => other.name === name).length === 1) return name
    const number = (seen.get(name) ?? 0) + 1
    seen.set(name, number)
    return `${name} ${number}`
  })
}

// The day of this workout, place by place, with how many sets each one already has. Sets of the planned exercise and
// of the one done instead both count. An exercise that appears twice in a day fills its first place before the second.
// The server counts by the same rules for the program screen, in finished_exercises
export function countDone(day: ProgramDay, sets: WorkoutSet[], workout: Workout): PlanItem[] {
  const today = new Map(day.last?.workout_id === workout.id ? day.last.swaps?.map((swap) => [swap.position, swap.exercise_id]) : [])
  const places = day.exercises.map((item, position) => {
    // A swap for an injury is the newer choice: it can only be made while the exercise is blocked
    const other = item.swap_exercise_id ?? today.get(position)
    const swap: PlanItem["swap"] = other === undefined ? null : item.swap_exercise_id == null ? "today" : "injury"
    return {
      ...item,
      position,
      planned: { exercise_id: item.exercise_id, weight_kg: item.weight_kg },
      swap,
      exercise_id: other ?? item.exercise_id,
      // The plan's weight is for the planned exercise. In another one it is the trainee's to find
      weight_kg: other === undefined ? item.weight_kg : null,
      marked: workout.marked_done.includes(position),
    }
  })
  const left = new Map<number, number>()
  for (const set of withoutWarmups(sets)) left.set(set.exercise_id, (left.get(set.exercise_id) ?? 0) + 1)
  return places.map((place) => {
    let done = 0
    for (const id of new Set([place.planned.exercise_id, place.exercise_id])) {
      const available = left.get(id) ?? 0
      // Sets over the plan stay here too, unless a later place needs them
      const again = places.slice(place.position + 1).some((later) => later.exercise_id === id || later.planned.exercise_id === id)
      const used = again ? Math.min(available, Math.max(place.sets - done, 0)) : available
      left.set(id, available - used)
      done += used
    }
    return { ...place, done }
  })
}
