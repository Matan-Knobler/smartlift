import { useCallback, useEffect, useState } from 'react'
import { countDone, type PlanItem } from './plan'
import type { Program, Workout, WorkoutSet } from '../shared/types'

const withoutSwaps = (programs: Program[]) => programs.map((program) => ({
  ...program,
  days: program.days.map((day) => ({ ...day, last: day.last && { ...day.last, swaps: [] } })),
}))

// The programs, and the day the running workout follows with what is already done in it.
// shown: the workout screen is open. A program can be edited on another screen, so coming back reads it again.
// version: changes when an injury or a swap changed, and then it is read again too
export function usePlan(request: (path: string, options?: RequestInit) => Promise<Response>, workout: Workout | null, sets: WorkoutSet[], shown: boolean, version: number) {
  // Remembers which workout it was read for, so nothing is left from the one before, or from another user.
  // programs is null when it failed
  const [answer, setAnswer] = useState<{ workoutId: number; programs: Program[] | null } | null>(null)
  const workoutId = workout?.id ?? null
  const dayId = workout?.program_day_id ?? null

  // An extra: if it fails, logging sets works as always
  useEffect(() => {
    if (workoutId === null || !shown) return
    let current = true
    request("/programs/current")
      .then((response) => response.json())
      // The coach's program first
      .then((list: Program[]) => [...list].sort((a, b) => Number(b.by_coach) - Number(a.by_coach)))
      .catch(() => null)
      .then((programs) => { if (current) setAnswer({ workoutId, programs }) })
    return () => { current = false }
  }, [request, workoutId, shown, version])

  // undefined until the server answers
  const programs = answer === null || answer.workoutId !== workoutId ? undefined : answer.programs
  const day = programs?.flatMap((program) => program.days).find((one) => one.id === dayId)
  const items: PlanItem[] = day === undefined || workout === null ? [] : countDone(day, sets, workout)

  // Leaving a day clears its swaps on the server, so they must not come back if it is chosen again
  const forgetSwaps = useCallback(
    () => setAnswer((last) => last && { ...last, programs: last.programs && withoutSwaps(last.programs) }),
    []
  )

  return { programs, followsDay: day !== undefined, items, forgetSwaps }
}

export type Plan = ReturnType<typeof usePlan>
