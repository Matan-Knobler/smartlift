import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { describeSet } from './describeSet'
import Email from './Email'
import { CHECK, TROPHY } from './icons'
import type { CoachLink, Exercise, TraineeSet, TraineeWorkout } from './types'
import './coach.css'

// The coach sees this many days at first, and this many more each time they ask
const STEP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

type TraineeScreenProps = {
  traineeId: number
  exercises: Exercise[]
  // An exercise's name in the current language
  nameOf: (exercise: Exercise) => string
  request: (path: string, options?: RequestInit) => Promise<Response>
}

// The sets of one workout, each exercise with its sets, in the order the trainee did them
function groupByExercise(sets: TraineeSet[]) {
  const groups = new Map<number, TraineeSet[]>()
  for (const set of sets) {
    groups.set(set.exercise_id, [...(groups.get(set.exercise_id) ?? []), set])
  }
  return [...groups.entries()]
}

// What a coach sees of one trainee: their workouts, newest first, and the sets of the one that is open
function TraineeScreen({ traineeId, exercises, nameOf, request }: TraineeScreenProps) {
  const { t, i18n } = useTranslation()
  // undefined until the server answers. null means this trainee isn't linked to the coach (any more)
  const [link, setLink] = useState<CoachLink | null | undefined>(undefined)
  const [days, setDays] = useState(STEP_DAYS)
  // The list remembers how many days it was asked for, so "show more" can wait for its own answer
  const [loaded, setLoaded] = useState<{ days: number; workouts: TraineeWorkout[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  // The sets of workouts already opened, so opening one again asks nothing
  const [setsOf, setSetsOf] = useState<Record<number, TraineeSet[]>>({})
  const [detailFailed, setDetailFailed] = useState(false)

  const loadLink = useCallback(() => {
    request("/coach-links")
      .then((response) => response.json())
      .then((links: CoachLink[]) =>
        setLink(links.find((item) => item.trainee_id === traineeId && item.accepted_at !== null) ?? null))
      .catch(() => setFailed(true))
  }, [request, traineeId])

  // Asked together with the link. If the trainee isn't linked, the server answers 404 and the link decides what shows
  const loadWorkouts = useCallback(() => {
    const since = new Date(Date.now() - days * DAY_MS).toISOString()
    request(`/trainees/${traineeId}/workouts?since=${encodeURIComponent(since)}`)
      .then((response) => response.json())
      .then((workouts: TraineeWorkout[]) => setLoaded({ days, workouts }))
      .catch((caught: Error) => {
        if (caught.message !== "404") {
          setFailed(true)
        }
      })
  }, [request, traineeId, days])

  useEffect(loadLink, [loadLink])
  useEffect(loadWorkouts, [loadWorkouts])

  function toggle(workoutId: number) {
    setDetailFailed(false)
    if (openId === workoutId) {
      setOpenId(null)
      return
    }
    setOpenId(workoutId)
    if (setsOf[workoutId] !== undefined) {
      return
    }
    request(`/trainees/${traineeId}/workouts/${workoutId}`)
      .then((response) => response.json())
      .then((detail: { sets: TraineeSet[] }) => setSetsOf((before) => ({ ...before, [workoutId]: detail.sets })))
      .catch(() => setDetailFailed(true))
  }

  const back = <Link className="trainee-back" to="/">{t("back")}</Link>

  if (link === null) {
    return (
      <section className="trainee-screen">
        {back}
        <h1>{t("traineeNotLinked")}</h1>
      </section>
    )
  }

  if (failed) {
    return (
      <section className="trainee-screen">
        {back}
        <p className="error" role="alert">{t("traineeLoadError")}</p>
        <button className="primary-button" onClick={() => { setFailed(false); loadLink(); loadWorkouts() }}>{t("retry")}</button>
      </section>
    )
  }

  if (link === undefined || loaded === null) {
    return <p className="status">{t("loading")}</p>
  }

  const day = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "numeric" })

  return (
    <section className="trainee-screen">
      {back}
      <h1><Email address={link.email} /></h1>
      {loaded.workouts.length === 0 && <p className="status">{t("noWorkoutsYet")}</p>}
      <ul className="workout-list">
        {loaded.workouts.map((workout) => (
          <li key={workout.id}>
            <button className="workout-row" aria-expanded={openId === workout.id} onClick={() => toggle(workout.id)}>
              <span>{day.format(new Date(workout.started_at))}</span>
              <small>
                {t("setsCount", { count: workout.set_count })} · {Math.round(workout.volume_kg).toLocaleString()} {t("kg")}
                {workout.readiness !== null && ` · ${t(`readiness_${workout.readiness}`)}`}
                {workout.ended_at === null && ` · ${t("workoutRunning")}`}
              </small>
            </button>
            {openId === workout.id && (
              <div className="workout-sets">
                {detailFailed && <p className="error" role="alert">{t("workoutLoadError")}</p>}
                {setsOf[workout.id] === undefined && !detailFailed && <p className="status">{t("loading")}</p>}
                {setsOf[workout.id]?.length === 0 && <p className="status">{t("workoutNoSets")}</p>}
                {groupByExercise(setsOf[workout.id] ?? []).map(([exerciseId, sets]) => {
                  const exercise = exercises.find((item) => item.id === exerciseId)
                  return (
                    <section key={exerciseId}>
                      <h2>{exercise ? nameOf(exercise) : ""}</h2>
                      <ul>
                        {sets.map((set) => (
                          <li key={set.id}>
                            <span className={set.is_record ? "set-check record" : "set-check"} aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
                                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                                <path d={set.is_record ? TROPHY : CHECK} />
                              </svg>
                            </span>
                            {describeSet(t, set.weight_kg, set.reps)}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="status">{t("workoutsRange", { count: loaded.days })}</p>
      <button className="primary-button" disabled={loaded.days !== days} onClick={() => setDays(days + STEP_DAYS)}>
        {t("showMoreDays", { days: STEP_DAYS })}
      </button>
    </section>
  )
}

export default TraineeScreen
