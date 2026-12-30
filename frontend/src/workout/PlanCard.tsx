import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import { groupByExercise, withoutWarmups } from '../shared/groupByExercise'
import { isFinished, isWithoutPlan, saveWithoutPlan, type PlanItem } from '../programs/plan'
import type { Exercise, Workout, WorkoutSet } from '../shared/types'
import type { Plan } from '../programs/usePlan'
import { CHECK } from '../shared/icons'
import { repsText } from '../programs/reps'
import DayPicker from './DayPicker'
import './plan.css'

type PlanCardProps = {
  hiddenIds: number[]
  request: (path: string, options?: RequestInit) => Promise<Response>
  workout: Workout
  plan: Plan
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
  // Its place in the plan, or null when it was chosen freely
  formPosition: number | null
  // Puts an exercise of the plan and its numbers in the form. Adding the set still takes a tap on the add button
  onFill: (item: PlanItem, weight: number | null, reps: number) => void
  // The user tapped an exercise in the list, so the screen can show where the set is added
  onPicked: () => void
  // Back to an exercise that was already done. Gets its last set
  onOpen: (set: WorkoutSet) => void
  // Back to the exercise the plan asks for
  onUndoSwap: (item: PlanItem) => void
  // The user chose to train without a program, so the exercise is theirs to choose
  onWithout: () => void
}

// Everything in the running workout besides the exercise in the form: the day of the program, and what was done without it.
// It suggests an order and never forces one, so a taken machine only means tapping another exercise
function PlanCard({ hiddenIds, request, workout, plan, onWorkout, sets, exercises, nameOf, formEmpty, formExercise, formPosition, onFill, onPicked, onOpen, onUndoSwap, onWithout }: PlanCardProps) {
  const { t } = useTranslation()
  const { programs, followsDay, items, forgetSwaps } = plan
  const [without, setWithout] = useState(() => isWithoutPlan(workout.id))
  const [failed, setFailed] = useState(false)
  const [choosing, setChoosing] = useState(false)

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
        if (dayId !== workout.program_day_id) forgetSwaps()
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
    if (lifted) {
      onFill(item, weight, lifted.reps)
      return
    }
    // In a range the reps go on from last time, so it is asked even when the plan has the weight
    const top = item.reps_max
    if (weight !== null && !top) {
      onFill(item, weight, item.reps)
      return
    }
    request(`/sets/last?exercise_id=${item.exercise_id}`)
      .then((response) => response.json())
      .then((last: WorkoutSet[]) => last.find((set) => !hiddenIds.includes(set.id)))
      .catch(() => undefined)
      .then((found) => {
        if (turn !== asked.current) return
        // With another weight than last time the range starts again from its bottom
        const goesOn = top && found && (weight === null || found.weight_kg === weight)
        const reps = goesOn ? Math.min(top, Math.max(item.reps, found.reps)) : item.reps
        onFill(item, weight ?? found?.weight_kg ?? null, reps)
      })
  }, [sets, onFill, request, hiddenIds])

  // Moves the form on by itself when the next exercise changes. undefined: the card just appeared
  const filled = useRef<string | null | undefined>(undefined)
  const nextPlace = `${workout.program_day_id}:${nextIndex}:`
  const nextKey = next ? `${nextPlace}${next.exercise_id}` : null

  // The places that were finished when this last ran
  const finishedBefore = useRef<{ dayId: number | null; places: number[] } | null>(null)

  useEffect(() => {
    const before = finishedBefore.current
    const finished = items.filter(isFinished)
    finishedBefore.current = { dayId: workout.program_day_id, places: finished.map((item) => item.position) }
    // The exercise in the form was finished just now. When it was done out of order, the next one is still the one that was skipped
    const formFinished = before?.dayId === workout.program_day_id && finished.some((item) => !before.places.includes(item.position)
      && (formPosition === null ? item.exercise_id === formExercise : item.position === formPosition))
    if (nextKey === null || next === undefined || (filled.current === nextKey && !formFinished)) return
    const appeared = filled.current === undefined
    // Swapped just now, and the form already shows the other exercise. Filling again would erase what was typed since
    const swappedInForm = filled.current?.startsWith(nextPlace) && formExercise === next.exercise_id
    filled.current = nextKey
    if (swappedInForm) return
    // Coming back to the screen must not replace what the user put in the form
    if (appeared && !formEmpty) return
    fill(next)
  }, [nextKey, nextPlace, next, items, workout.program_day_id, formEmpty, formExercise, formPosition, fill])

  if (programs === undefined) {
    return null
  }

  const nameById = (id: number) => {
    const found = exercises.find((exercise) => exercise.id === id)
    return found === undefined ? "" : nameOf(found)
  }

  // Exercises that were done and are neither in the form nor in the list of the day. The latest first
  const listed = new Set([formExercise, ...items.map((item) => item.exercise_id)])
  const others = groupByExercise(sets).filter(([id]) => !listed.has(id)).reverse()
  const doneList = others.length > 0 && (
    <ul className="plan-list" aria-label={t("alsoDone")}>
      {others.map(([id, group]) => {
        const last = group[group.length - 1]
        return (
          <li key={id}>
            <button type="button" className="plan-item done" onClick={() => onOpen(last)}>
              <span className="plan-name">{nameById(id)}</span>
              <small>{t("setsCount", { count: withoutWarmups(group).length })} · {describeSet(t, last.weight_kg, last.reps)}</small>
            </button>
          </li>
        )
      })}
    </ul>
  )

  if (programs === null || programs.length === 0) {
    return doneList && <div className="plan-card">{doneList}</div>
  }

  // null: without a program
  function choose(dayId: number | null) {
    saveWithoutPlan(dayId === null ? workout.id : null)
    setWithout(dayId === null)
    setChoosing(false)
    // A new choice fills the form even if something is already there
    filled.current = null
    if (dayId !== workout.program_day_id) follow(dayId, [])
    if (dayId === null) onWithout()
  }

  if (choosing || (!without && !followsDay)) {
    return (
      <div className="plan-card plan-choosing">
        <p className="plan-title">{t("planChoose")}</p>
        {programs.map((item) => (
          <div className="plan-program" key={item.id}>
            <span>{item.name} · {t(item.by_coach ? "programFromCoach" : "programOwn")}</span>
            <DayPicker program={item} workoutId={workout.id} nameById={nameById} onChoose={choose} />
          </div>
        ))}
        <button type="button" className="plan-link" onClick={() => choose(null)}>{t("planNone")}</button>
        {failed && <p className="error" role="alert">{t("planSaveError")}</p>}
      </div>
    )
  }

  if (without) {
    return (
      <div className="plan-card">
        {doneList}
        <button type="button" className="plan-link" onClick={() => setChoosing(true)}>{t("planUse")}</button>
      </div>
    )
  }

  return (
    <div className="plan-card">
      {next === undefined && <p className="plan-title">{t("planAllDone")}</p>}
      <ul className="plan-list">
        {items.map((item, index) => {
          const now = item.position === formPosition
          return (
            <li key={index} className={now ? "now" : undefined}>
              <button type="button" className={isFinished(item) ? "plan-item done" : "plan-item"} aria-current={now ? "step" : undefined}
                onClick={() => { fill(item); onPicked() }}>
                <span className="plan-name">{nameById(item.exercise_id)}</span>
                <small>
                  {now || item.done > 0
                    ? <>
                        {t("programSetsDone", { done: item.done, sets: item.sets })}
                        {/* The target stays in sight while its sets are being done */}
                        {item.reps_max && <> · <bdi>{repsText(item)}</bdi> {t("repsShort")}</>}
                      </>
                    : <bdi>{item.sets} × {repsText(item)}</bdi>}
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
          )
        })}
      </ul>
      {doneList}
      {failed && <p className="error" role="alert">{t("planSaveError")}</p>}
      <button type="button" className="plan-link" onClick={() => setChoosing(true)}>{t("planChange")}</button>
    </div>
  )
}

export default PlanCard
