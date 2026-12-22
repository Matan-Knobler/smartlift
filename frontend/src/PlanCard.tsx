import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { countDone, isFinished, isWithoutPlan, saveWithoutPlan, suggestedDay, type PlanItem } from './plan'
import type { Exercise, Program, Workout, WorkoutSet } from './types'
import { CHECK } from './icons'
import './plan.css'

type PlanCardProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  workout: Workout
  // The workout after its plan day or its marks changed on the server
  onWorkout: (workout: Workout) => void
  // The sets of the running workout
  sets: WorkoutSet[]
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Nothing chosen or typed in the add-set form yet
  formEmpty: boolean
  // The exercise in the form, or null
  formExercise: number | null
  // Puts an exercise of the plan and its numbers in the form. Adding the set still takes a tap on the add button
  onFill: (item: PlanItem, weight: number | null, reps: number) => void
  // The user tapped an exercise in the list, so the screen can show where the set is added
  onPicked: () => void
  // Changes when an injury or a swap changed, so the plan is read again
  version: number
  // Back to the exercise the plan asks for
  onUndoSwap: (item: PlanItem) => void
}

const withoutSwaps = (programs: Program[]) => programs.map((program) => ({
  ...program,
  days: program.days.map((day) => ({ ...day, last: day.last && { ...day.last, swaps: [] } })),
}))

// The program of the running workout: what is next, and on demand everything planned for the day.
// It suggests an order and never forces one, so a taken machine only means tapping another exercise
function PlanCard({ request, workout, onWorkout, sets, exercises, nameOf, formEmpty, formExercise, onFill, onPicked, version, onUndoSwap }: PlanCardProps) {
  const { t } = useTranslation()
  const [programs, setPrograms] = useState<Program[] | null>(null)
  const [without, setWithout] = useState(() => isWithoutPlan(workout.id))
  const [failed, setFailed] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [open, setOpen] = useState(false)

  // Once per workout, and after a swap. It is an extra: if it fails, logging sets works as always
  useEffect(() => {
    request("/programs/current")
      .then((response) => response.json())
      // The coach's program first
      .then((list: Program[]) => setPrograms([...list].sort((a, b) => Number(b.by_coach) - Number(a.by_coach))))
      .catch(() => setPrograms(null))
  }, [request, workout.id, version])

  const program = programs?.find((item) => item.days.some((one) => one.id === workout.program_day_id))
  const day = program?.days.find((one) => one.id === workout.program_day_id)
  const items = day === undefined ? [] : countDone(day, sets, workout)
  const nextIndex = items.findIndex((item) => !isFinished(item))
  const next: PlanItem | undefined = items[nextIndex]

  // Saved on the server, so another phone and the coach see the same
  function follow(dayId: number | null, markedDone: number[]) {
    setFailed(false)
    return request(`/workouts/${workout.id}/plan`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ program_day_id: dayId, marked_done: markedDone }),
    })
      .then((response) => response.json())
      .then((updated: Workout) => {
        // Leaving a day clears its swaps on the server, so they must not come back if it is chosen again
        if (dayId !== workout.program_day_id) setPrograms((list) => list && withoutSwaps(list))
        onWorkout(updated)
      })
      .catch(() => setFailed(true))
  }

  function toggleDone(index: number) {
    const marked = workout.marked_done
    follow(workout.program_day_id, marked.includes(index) ? marked.filter((one) => one !== index) : [...marked, index])
  }

  // The latest exercise asked for. An older answer that arrives late is ignored
  const asked = useRef(0)

  const fill = useCallback((item: PlanItem) => {
    const turn = ++asked.current
    // What was actually lifted today wins over the plan
    const lifted = sets.filter((set) => set.exercise_id === item.exercise_id).at(-1)
    const weight = lifted?.weight_kg ?? item.weight_kg
    const reps = lifted?.reps ?? item.reps
    if (weight !== null) {
      onFill(item, weight, reps)
      return
    }
    // No weight in the plan: the one from last time
    request(`/sets/last?exercise_id=${item.exercise_id}`)
      .then((response) => response.json())
      .then((last: WorkoutSet[]) => last[0]?.weight_kg ?? null)
      .catch(() => null)
      .then((found) => {
        if (turn === asked.current) onFill(item, found, reps)
      })
  }, [sets, onFill, request])

  // Moves the form on by itself when the next exercise changes. undefined: the card just appeared
  const filled = useRef<string | null | undefined>(undefined)
  const nextPlace = `${workout.program_day_id}:${nextIndex}:`
  const nextKey = next ? `${nextPlace}${next.exercise_id}` : null

  useEffect(() => {
    if (nextKey === null || next === undefined || filled.current === nextKey) return
    const appeared = filled.current === undefined
    // Swapped just now, and the form already shows the other exercise. Filling again would erase what was typed since
    const swappedInForm = filled.current?.startsWith(nextPlace) && formExercise === next.exercise_id
    filled.current = nextKey
    if (swappedInForm) return
    // Coming back to the screen must not replace what the user put in the form
    if (appeared && !formEmpty) return
    fill(next)
  }, [nextKey, nextPlace, next, formEmpty, formExercise, fill])

  if (programs === null || programs.length === 0) {
    return null
  }

  // null: without a program
  function choose(dayId: number | null) {
    saveWithoutPlan(dayId === null ? workout.id : null)
    setWithout(dayId === null)
    setChoosing(false)
    // A new choice fills the form even if something is already there
    filled.current = null
    if (dayId !== workout.program_day_id) follow(dayId, [])
  }

  if (choosing || (!without && day === undefined)) {
    return (
      <div className="plan-card">
        <p className="plan-title">{t("planChoose")}</p>
        {programs.map((item) => {
          const suggested = suggestedDay(item, workout.id)
          return (
            <div className="plan-program" key={item.id}>
              <span>{item.name} · {t(item.by_coach ? "programFromCoach" : "programOwn")}</span>
              <div className="plan-days">
                {item.days.map((option, index) => (
                  <button type="button" key={option.id} className={index === suggested ? "plan-day suggested" : "plan-day"}
                    onClick={() => choose(option.id!)}>
                    {option.name}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        <button type="button" className="plan-link" onClick={() => choose(null)}>{t("planNone")}</button>
        {failed && <p className="error" role="alert">{t("planSaveError")}</p>}
      </div>
    )
  }

  if (without) {
    return <button type="button" className="plan-link" onClick={() => setChoosing(true)}>{t("planUse")}</button>
  }

  const nameById = (id: number) => {
    const found = exercises.find((exercise) => exercise.id === id)
    return found === undefined ? "" : nameOf(found)
  }

  return (
    <div className="plan-card">
      <button type="button" className="plan-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        {next === undefined ? (
          <span className="plan-name">{t("planAllDone")}</span>
        ) : (
          <>
            <span className="plan-label">{t("planNext")}</span>
            <span className="plan-name">{nameById(next.exercise_id)}</span>
            <small>{t("programSetsDone", { done: next.done, sets: next.sets })}</small>
          </>
        )}
      </button>
      {open && (
        <div className="plan-panel">
          <ul className="plan-list">
            {items.map((item, index) => (
              <li key={index}>
                <button type="button" className={isFinished(item) ? "plan-item done" : "plan-item"}
                  onClick={() => { fill(item); setOpen(false); onPicked() }}>
                  <span className="plan-name">{nameById(item.exercise_id)}</span>
                  <small>
                    {t("programSetsDone", { done: item.done, sets: item.sets })}
                  </small>
                  {item.swap !== null && (
                    <small className="plan-note">
                      {t(item.swap === "injury" ? "swapInsteadOf" : "swapInsteadToday", { name: nameById(item.planned.exercise_id) })}
                    </small>
                  )}
                  {item.note !== null && item.swap === null && <small className="plan-note">{item.note}</small>}
                </button>
                {/* Marks itself when all the sets are in, and then there is nothing to press */}
                <button type="button" className="plan-check" aria-pressed={isFinished(item)} disabled={item.done >= item.sets}
                  aria-label={t("planMarkDone", { name: nameById(item.exercise_id) })} onClick={() => toggleDone(index)}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6"
                    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={CHECK} /></svg>
                </button>
                {item.swap !== null && (
                  <button type="button" className="plan-link" onClick={() => onUndoSwap(item)}>{t("swapUndo")}</button>
                )}
              </li>
            ))}
          </ul>
          {failed && <p className="error" role="alert">{t("planSaveError")}</p>}
          <button type="button" className="plan-link" onClick={() => setChoosing(true)}>{t("planChange")}</button>
        </div>
      )}
    </div>
  )
}

export default PlanCard
