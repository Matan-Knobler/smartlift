// Following a program during a workout: the rules, with no React and no server in them
import { readStored, writeStored } from './storage'
import type { Program, ProgramExercise, WorkoutSet } from './types'

// What the user picked for one workout. programId null means "without a program"
export type PlanChoice = { workoutId: number; programId: number | null; day: number }

// swappedFrom: the exercise the plan asks for, when an injury made the trainee do another one
export type PlanItem = ProgramExercise & { done: number; swappedFrom: number | null }

const CHOICE_KEY = "planChoice"
const lastDayKey = (programId: number) => `planLastDay:${programId}`

// The choice is a convenience kept in this browser only. Without it the user is simply asked again
function read<T>(key: string): T | null {
  try {
    return JSON.parse(readStored(key) ?? "null") as T | null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  writeStored(key, JSON.stringify(value))
}

export function loadChoice(workoutId: number): PlanChoice | null {
  const choice = read<PlanChoice>(CHOICE_KEY)
  return choice?.workoutId === workoutId ? choice : null
}

export function saveChoice(choice: PlanChoice) {
  write(CHOICE_KEY, choice)
}

// Called once a day of the program was really trained, so the next workout suggests the one after it
export function rememberDay(choice: PlanChoice & { programId: number }) {
  write(lastDayKey(choice.programId), { workoutId: choice.workoutId, day: choice.day })
}

export function suggestedDay(program: Program, workoutId: number) {
  const last = read<{ workoutId: number; day: number }>(lastDayKey(program.id))
  if (last === null) return 0
  const day = last.workoutId === workoutId ? last.day : last.day + 1
  return day % program.days.length
}

// How many sets of each planned exercise this workout already has. An exercise that appears twice
// in a day fills its first place before the second
export function countDone(plannedByCoach: ProgramExercise[], sets: WorkoutSet[]): PlanItem[] {
  // What is really done today: a swapped exercise takes the place of the planned one, and its weight is the trainee's to find
  const planned = plannedByCoach.map((item) => item.swap_exercise_id == null
    ? { ...item, swappedFrom: null }
    : { ...item, exercise_id: item.swap_exercise_id, weight_kg: null, swappedFrom: item.exercise_id })
  const left = new Map<number, number>()
  for (const set of sets) left.set(set.exercise_id, (left.get(set.exercise_id) ?? 0) + 1)
  return planned.map((item, index) => {
    const available = left.get(item.exercise_id) ?? 0
    const again = planned.slice(index + 1).some((later) => later.exercise_id === item.exercise_id)
    const done = again ? Math.min(available, item.sets) : available
    left.set(item.exercise_id, available - done)
    return { ...item, done }
  })
}
