// Following a program during a workout: the rules, with no React and no server in them
import { withoutWarmups } from './groupByExercise'
import { readStored, writeStored } from './storage'
import type { Program, ProgramDay, WorkoutSet } from './types'

// swappedFrom: the exercise the plan asks for, when an injury made the trainee do another one.
// marked: the trainee said it is done, with fewer sets than planned
export type PlanItem = ProgramDay["exercises"][number] & { done: number; swappedFrom: number | null; marked: boolean }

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

// How many sets of each planned exercise this workout already has. An exercise that appears twice
// in a day fills its first place before the second
export function countDone(day: ProgramDay, sets: WorkoutSet[], markedDone: number[]): PlanItem[] {
  // What is really done today: a swapped exercise takes the place of the planned one, and its weight is the trainee's to find
  const planned = day.exercises.map((item) => item.swap_exercise_id == null
    ? { ...item, swappedFrom: null }
    : { ...item, exercise_id: item.swap_exercise_id, weight_kg: null, swappedFrom: item.exercise_id })
  const left = new Map<number, number>()
  for (const set of withoutWarmups(sets)) left.set(set.exercise_id, (left.get(set.exercise_id) ?? 0) + 1)
  return planned.map((item, index) => {
    const available = left.get(item.exercise_id) ?? 0
    const again = planned.slice(index + 1).some((later) => later.exercise_id === item.exercise_id)
    const done = again ? Math.min(available, item.sets) : available
    left.set(item.exercise_id, available - done)
    return { ...item, done, marked: markedDone.includes(index) }
  })
}
