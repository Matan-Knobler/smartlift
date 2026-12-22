import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { countDone, loadChoice, rememberDay, saveChoice, suggestedDay, type PlanChoice, type PlanItem } from './plan'
import type { Exercise, Program, WorkoutSet } from './types'
import './plan.css'

type PlanCardProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  workoutId: number
  // The sets of the running workout
  sets: WorkoutSet[]
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Nothing chosen or typed in the add-set form yet
  formEmpty: boolean
  // Puts an exercise and its numbers in the form. Adding the set still takes a tap on the add button
  onFill: (exerciseId: number, weight: number | null, reps: number) => void
  // The user tapped an exercise in the list, so the screen can show where the set is added
  onPicked: () => void
  // Changes when an injury or a swap changed, so the plan is read again
  version: number
  // Back to the exercise the plan asks for
  onUndoSwap: (exerciseId: number) => void
}

// The program of the running workout: what is next, and on demand everything planned for the day.
// It suggests an order and never forces one, so a taken machine only means tapping another exercise
function PlanCard({ request, workoutId, sets, exercises, nameOf, formEmpty, onFill, onPicked, version, onUndoSwap }: PlanCardProps) {
  const { t } = useTranslation()
  const [programs, setPrograms] = useState<Program[] | null>(null)
  const [choice, setChoice] = useState<PlanChoice | null>(() => loadChoice(workoutId))
  const [choosing, setChoosing] = useState(false)
  const [open, setOpen] = useState(false)

  // Once per workout, and after a swap. It is an extra: if it fails, logging sets works as always
  useEffect(() => {
    request("/programs/current")
      .then((response) => response.json())
      // The coach's program first
      .then((list: Program[]) => setPrograms([...list].sort((a, b) => Number(b.by_coach) - Number(a.by_coach))))
      .catch(() => setPrograms(null))
  }, [request, workoutId, version])

  const program = programs?.find((item) => item.id === choice?.programId)
  const day = program?.days[choice?.day ?? 0]
  const items = day === undefined ? [] : countDone(day.exercises, sets)
  const nextIndex = items.findIndex((item) => item.done < item.sets)
  const next: PlanItem | undefined = items[nextIndex]
  const trained = items.some((item) => item.done > 0)

  useEffect(() => {
    if (trained && choice !== null && choice.programId !== null) rememberDay({ ...choice, programId: choice.programId })
  }, [trained, choice])

  // The latest exercise asked for. An older answer that arrives late is ignored
  const asked = useRef(0)

  const fill = useCallback((item: PlanItem) => {
    const turn = ++asked.current
    // What was actually lifted today wins over the plan
    const lifted = sets.filter((set) => set.exercise_id === item.exercise_id).at(-1)
    const weight = lifted?.weight_kg ?? item.weight_kg
    const reps = lifted?.reps ?? item.reps
    if (weight !== null) {
      onFill(item.exercise_id, weight, reps)
      return
    }
    // No weight in the plan: the one from last time
    request(`/sets/last?exercise_id=${item.exercise_id}`)
      .then((response) => response.json())
      .then((last: WorkoutSet[]) => last[0]?.weight_kg ?? null)
      .catch(() => null)
      .then((found) => {
        if (turn === asked.current) onFill(item.exercise_id, found, reps)
      })
  }, [sets, onFill, request])

  // Moves the form on by itself when the next exercise changes. undefined: the card just appeared
  const filled = useRef<string | null | undefined>(undefined)
  const nextKey = program && next ? `${program.id}:${choice?.day}:${nextIndex}:${next.exercise_id}` : null

  useEffect(() => {
    if (nextKey === null || next === undefined || filled.current === nextKey) return
    const appeared = filled.current === undefined
    filled.current = nextKey
    // Coming back to the screen must not replace what the user put in the form
    if (appeared && !formEmpty) return
    fill(next)
  }, [nextKey, next, formEmpty, fill])

  if (programs === null || programs.length === 0) {
    return null
  }

  function choose(programId: number | null, chosenDay: number) {
    const picked = { workoutId, programId, day: chosenDay }
    saveChoice(picked)
    setChoice(picked)
    setChoosing(false)
    // A new choice fills the form even if something is already there
    filled.current = null
  }

  const without = choice !== null && choice.programId === null
  if (choosing || choice === null || (!without && day === undefined)) {
    return (
      <div className="plan-card">
        <p className="plan-title">{t("planChoose")}</p>
        {programs.map((item) => {
          const suggested = suggestedDay(item, workoutId)
          return (
            <div className="plan-program" key={item.id}>
              <span>{item.name} · {t(item.by_coach ? "programFromCoach" : "programOwn")}</span>
              <div className="plan-days">
                {item.days.map((option, index) => (
                  <button type="button" key={index} className={index === suggested ? "plan-day suggested" : "plan-day"}
                    onClick={() => choose(item.id, index)}>
                    {option.name}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        <button type="button" className="plan-link" onClick={() => choose(null, 0)}>{t("planNone")}</button>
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
                <button type="button" className={item.done >= item.sets ? "plan-item done" : "plan-item"}
                  onClick={() => { fill(item); setOpen(false); onPicked() }}>
                  <span className="plan-name">{nameById(item.exercise_id)}</span>
                  <small>
                    {item.done >= item.sets ? t("programDone") : t("programSetsDone", { done: item.done, sets: item.sets })}
                  </small>
                  {item.swappedFrom !== null && <small className="plan-note">{t("swapInsteadOf", { name: nameById(item.swappedFrom) })}</small>}
                  {item.note !== null && item.swappedFrom === null && <small className="plan-note">{item.note}</small>}
                </button>
                {item.swappedFrom !== null && (
                  <button type="button" className="plan-link" onClick={() => onUndoSwap(item.swappedFrom!)}>{t("swapUndo")}</button>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="plan-link" onClick={() => setChoosing(true)}>{t("planChange")}</button>
        </div>
      )}
    </div>
  )
}

export default PlanCard
