import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import ExercisePicker from '../exercises/ExercisePicker'
import type { Exercise, ProgressRow, SavedGoals } from '../shared/types'
import ExerciseList from './ExerciseList'
import StrengthGoalForm from './StrengthGoalForm'
import WeightCard from './WeightCard'
import '../profile/profile.css'
import './progress.css'

type ProgressProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Goes up after each delete on the server: a delete can take back a goal that was reached
  version: number
}

// How far the user got: the exercises and their graphs, body weight, strength goals, and the way to all the past workouts
function Progress({ request, exercises, nameOf, version }: ProgressProps) {
  const { t, i18n } = useTranslation()
  // null until all the answers arrive
  const [loaded, setLoaded] = useState<{ goals: SavedGoals; weightKg: number | null; rows: ProgressRow[] } | null>(null)
  const [picking, setPicking] = useState(false)
  // The exercise whose goal is being set or changed
  const [aiming, setAiming] = useState<Exercise | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The older of two answers may arrive last, so only the newest read is used
  const newestRead = useRef(0)

  const load = useCallback(() => {
    const read = ++newestRead.current
    return Promise.all(["/goals", "/profile", "/progress"].map((path) => request(path).then((response) => response.json())))
      .then(([goals, profile, rows]) => {
        if (read !== newestRead.current) return
        setLoaded({ goals, weightKg: profile.weight_kg, rows })
        setError(null)
      })
  }, [request])

  useEffect(() => { load().catch(() => setError("goalsLoadError")) }, [load, version])

  // Saving and deleting both end by reading again, so the screen shows what the server keeps. Says whether it worked
  function send(path: string, method: string, body?: object): Promise<boolean> {
    setBusy(true)
    setError(null)
    return request(path, { method, ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) })
      .then(load)
      .then(() => true)
      .catch((caught: Error) => {
        // 422: a set that is heavier than this goal was saved in the meantime
        setError(caught.message === "422" ? "goalError" : "goalNotSaved")
        return false
      })
      .finally(() => setBusy(false))
  }

  if (loaded === null) {
    return (
      <section className="profile-form">
        {error ? <p role="alert" className="error">{t(error)}</p> : <p className="status">{t("loading")}</p>}
      </section>
    )
  }

  const { goals, weightKg, rows } = loaded

  if (aiming !== null) {
    return (
      <StrengthGoalForm key={aiming.id} request={request} exercise={aiming} name={nameOf(aiming)} busy={busy} error={error}
        current={goals.strength.find((goal) => goal.exercise_id === aiming.id)}
        onSave={(target_kg) => send(`/goals/strength/${aiming.id}`, "PUT", { target_kg }).then((saved) => { if (saved) setAiming(null) })}
        onClose={() => { setError(null); setAiming(null) }} />
    )
  }

  return (
    <section className="profile-form">
      <h2>{t("progressTitle")}</h2>
      {error && <p role="alert" className="error">{t(error)}</p>}

      <ExerciseList rows={rows} nameOf={(id) => {
        const exercise = exercises.find((item) => item.id === id)
        return exercise ? nameOf(exercise) : ""
      }} />

      <WeightCard weightKg={weightKg} goal={goals.weight} busy={busy} send={send} />

      {goals.strength.map((goal) => {
        const exercise = exercises.find((item) => item.id === goal.exercise_id)
        const name = exercise ? nameOf(exercise) : ""
        const best = goal.best_kg ?? 0
        return (
          <article className="goal-card" key={goal.exercise_id}>
            <div className="goal-top">
              <h3>{name}</h3>
              <b className="goal-numbers">{t("goalOf", { best, target: goal.target_kg })}</b>
            </div>
            <progress className="goal-bar" max={goal.target_kg} value={best} aria-label={name} />
            {goal.achieved_at ? (
              <p className="goal-reached">
                {t("goalReachedOn", { date: new Date(goal.achieved_at).toLocaleDateString(i18n.language, { day: "numeric", month: "long" }) })}
              </p>
            ) : (
              <p className="goal-start">{goal.best_kg === null ? t("goalNeverDone") : t("goalLeft", { kg: goal.target_kg - best })}</p>
            )}
            <div className="goal-actions">
              <button type="button" disabled={busy || exercise === undefined} aria-label={`${t("goalChange")}: ${name}`}
                onClick={() => { if (exercise) setAiming(exercise) }}>{t("goalChange")}</button>
              <button type="button" disabled={busy} aria-label={`${t("goalDelete")}: ${name}`}
                onClick={() => send(`/goals/strength/${goal.exercise_id}`, "DELETE")}>{t("setDelete")}</button>
            </div>
          </article>
        )
      })}

      <button type="button" className="goal-add" onClick={() => setPicking(true)}>{t("goalAdd")}</button>

      <Link className="goal-card all-workouts" to="/summary" state={{ backTo: "/progress" }}>
        <b>{t("summaryTitle")}</b>
        <span>{t("summaryHint")}</span>
      </Link>

      <Link className="goal-card all-workouts" to="/history">
        <b>{t("allWorkouts")}</b>
        <span>{t("allWorkoutsHint")}</span>
      </Link>

      {picking && (
        <ExercisePicker exercises={exercises} nameOf={nameOf} title={t("goalPickTitle")} addLabel={t("goalPickAction")}
          onSelect={(exercise) => { setAiming(exercise); setPicking(false) }}
          onClose={() => setPicking(false)} />
      )}
    </section>
  )
}

export default Progress
