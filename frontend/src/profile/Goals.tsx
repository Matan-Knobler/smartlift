import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import ExercisePicker from '../exercises/ExercisePicker'
import type { Exercise, SavedGoals, WeightGoal } from '../shared/types'
import { usesDumbbells } from '../shared/weightLabel'
import './profile.css'
import './goals.css'

type GoalsProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Goes up after each delete on the server: a delete can take back a goal that was reached
  version: number
}

type GoalCardProps = {
  title: string
  // Above the box: what the number means
  label: string
  // The server's goal. null for one that wasn't saved yet
  goal: WeightGoal | null
  min: number
  max: number
  step: number
  busy: boolean
  onSave: (targetKg: number) => void
  onDelete?: () => void
}

// One target: its box, where the user started, saving and deleting
function GoalCard({ title, label, goal, min, max, step, busy, onSave, onDelete }: GoalCardProps) {
  const { t, i18n } = useTranslation()
  const [target, setTarget] = useState(goal ? String(goal.target_kg) : "")
  // Nothing to save until the number is another one
  const changed = target !== "" && Number(target) !== goal?.target_kg

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (changed) onSave(Number(target))
  }

  return (
    <form className="goal-card" onSubmit={handleSubmit}>
      <div className="goal-top">
        <h3>{title}</h3>
        {onDelete && <button type="button" className="goal-delete" disabled={busy} aria-label={`${t("goalDelete")}: ${title}`} onClick={onDelete}>{t("setDelete")}</button>}
      </div>
      {goal?.achieved_at && (
        <p className="goal-reached">
          {t("goalReachedOn", { date: new Date(goal.achieved_at).toLocaleDateString(i18n.language, { day: "numeric", month: "long" }) })}
        </p>
      )}
      {goal?.start_kg != null && <p className="goal-start">{t("goalStart", { kg: goal.start_kg })}</p>}
      <div className="goal-row">
        <label>
          {label}
          <input type="number" inputMode="decimal" required min={min} max={max} step={step} value={target}
            onChange={(event) => setTarget(event.target.value)} />
        </label>
        {changed && <button type="submit" className="primary-button" disabled={busy}>{t("profileSave")}</button>}
      </div>
    </form>
  )
}

function Goals({ request, exercises, nameOf, version }: GoalsProps) {
  const { t } = useTranslation()
  // null until the saved goals arrive
  const [goals, setGoals] = useState<SavedGoals | null>(null)
  // An exercise that was picked and has no saved goal yet
  const [adding, setAdding] = useState<number | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The older of two answers may arrive last, so only the newest read is used
  const newestRead = useRef(0)

  const load = useCallback(() => {
    const read = ++newestRead.current
    return request("/goals")
      .then((response) => response.json())
      .then((saved: SavedGoals) => {
        if (read !== newestRead.current) return
        setGoals(saved)
        setError(null)
      })
  }, [request])

  useEffect(() => { load().catch(() => setError("goalsLoadError")) }, [load, version])

  // Saving and deleting both end by reading the goals again, so the screen shows what the server keeps
  function send(path: string, options: RequestInit) {
    setBusy(true)
    setError(null)
    request(path, options)
      .then(load)
      .then(() => setAdding(null))
      .catch(() => setError("goalError"))
      .finally(() => setBusy(false))
  }

  function save(path: string, targetKg: number) {
    send(path, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target_kg: targetKg }),
    })
  }

  function titleOf(exerciseId: number) {
    const exercise = exercises.find((item) => item.id === exerciseId)
    return exercise ? nameOf(exercise) : ""
  }

  // A dumbbell set is logged with the weight of one, so its goal is too
  function targetLabelOf(exerciseId: number) {
    const exercise = exercises.find((item) => item.id === exerciseId)
    return t(usesDumbbells(exercise) ? "goalTargetDumbbell" : "goalTarget")
  }

  if (goals === null) {
    return (
      <section className="profile-form">
        {error ? <p role="alert" className="error">{t(error)}</p> : <p className="status">{t("loading")}</p>}
      </section>
    )
  }

  const isNew = adding !== null && !goals.strength.some((goal) => goal.exercise_id === adding)

  return (
    <section className="profile-form">
      <h2>{t("myGoals")}</h2>
      {error && <p role="alert" className="error">{t(error)}</p>}

      {/* The key starts a fresh box when the saved goal appears or disappears */}
      <GoalCard key={goals.weight ? "saved" : "empty"} title={t("goalBodyWeight")} label={t("goalTarget")} goal={goals.weight}
        min={30} max={300} step={0.1} busy={busy}
        onSave={(kg) => save("/goals/weight", kg)}
        onDelete={goals.weight ? () => send("/goals/weight", { method: "DELETE" }) : undefined} />

      {goals.strength.map((goal) => (
        <GoalCard key={goal.exercise_id} title={titleOf(goal.exercise_id)} label={targetLabelOf(goal.exercise_id)} goal={goal}
          min={0.25} max={600} step={0.25} busy={busy}
          onSave={(kg) => save(`/goals/strength/${goal.exercise_id}`, kg)}
          onDelete={() => send(`/goals/strength/${goal.exercise_id}`, { method: "DELETE" })} />
      ))}

      {isNew && (
        <GoalCard key={adding} title={titleOf(adding)} label={targetLabelOf(adding)} goal={null} min={0.25} max={600} step={0.25} busy={busy}
          onSave={(kg) => save(`/goals/strength/${adding}`, kg)} />
      )}

      <button type="button" className="goal-add" onClick={() => setPicking(true)}>{t("goalAdd")}</button>
      {picking && (
        <ExercisePicker exercises={exercises} nameOf={nameOf}
          onSelect={(exercise) => { setAdding(exercise.id); setPicking(false) }}
          onClose={() => setPicking(false)} />
      )}
    </section>
  )
}

export default Goals
