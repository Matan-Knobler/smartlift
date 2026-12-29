import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { describeSet, describeTotals } from '../shared/describeSet'
import { groupByExercise, withoutWarmups } from '../shared/groupByExercise'
import { CHECK, TROPHY } from '../shared/icons'
import NoteForm from '../coach/NoteForm'
import ReadinessTag from '../workout/ReadinessTag'
import Thumb from '../exercises/Thumb'
import type { Exercise, SwapDone, TraineeSet, TraineeWorkout, WorkoutSet } from '../shared/types'
import '../coach/coach.css'
import '../workout/swap.css'

type DayViewProps = {
  // Where the day's workouts come from. One workout's sets are under the same address, at /{id}
  path: string
  // Where the back button leads: the list the day was opened from
  backTo: string
  // What to say when the server answers that there is nothing here for this user
  notFoundMessage: string
  // Local midnight at the start of the day, in milliseconds. A number, so a new render never looks like a new day
  dayStart: number
  exercises: Exercise[]
  // An exercise's name in the current language
  nameOf: (exercise: Exercise) => string
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Sends a note about one exercise of one workout. Only a coach's view has it
  onNote?: (text: string, clientId: string, workoutId: number, exerciseId: number) => Promise<unknown>
  // Fixes a mistake in an old workout. Only the trainee's own view has these four: a coach can't change it
  onEdit?: (set: WorkoutSet) => void
  onDelete?: (set: WorkoutSet) => void
  // Sets that are waiting for Undo or already deleted, so they leave the screen at once
  hiddenIds?: number[]
  // Goes up after each delete or correction on the server. The day is then read again, because records can move to other sets
  version?: number
}

// One workout: its sets, and which exercises were done instead of planned ones. No swaps while the server is still the version before them
type WorkoutDetail = { sets: TraineeSet[]; swaps?: SwapDone[] }

// The heaviest set, and for equal weights the one with more reps
function bestOf(sets: TraineeSet[]) {
  // Only warm-ups in this exercise: then the best of them
  const counted = withoutWarmups(sets)
  return (counted.length > 0 ? counted : sets).reduce((best, set) =>
    set.weight_kg > best.weight_kg || (set.weight_kg === best.weight_kg && set.reps > best.reps) ? set : best)
}

function SetMark({ record }: { record: boolean }) {
  return (
    <span className={record ? "set-check record" : "set-check"} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
        strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={record ? TROPHY : CHECK} />
      </svg>
    </span>
  )
}

// One day, the same for a trainee looking back and for their coach: each workout of it on its own, earliest first, each exercise folded to one line
function DayView({ path, backTo, notFoundMessage, dayStart, exercises, nameOf, request, onNote, onEdit, onDelete, hiddenIds = [], version = 0 }: DayViewProps) {
  const { t, i18n } = useTranslation()
  const [loaded, setLoaded] = useState<{ workouts: TraineeWorkout[]; details: Record<number, WorkoutDetail> } | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [failed, setFailed] = useState(false)
  // The exercise a note is being written on, and the ones already written on. Keys are "workout:exercise"
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [sent, setSent] = useState<string[]>([])
  // The set whose delete button is showing. A tap only opens it, so a finger that slipped deletes nothing
  const [openSet, setOpenSet] = useState<number | null>(null)

  // Two quick deletes start two reads, and the older answer may arrive last. Only the newest read is used
  const newestRead = useRef(0)

  const load = useCallback(() => {
    const read = ++newestRead.current
    const start = new Date(dayStart)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const range = `since=${encodeURIComponent(start.toISOString())}&until=${encodeURIComponent(end.toISOString())}`
    request(`${path}?${range}`)
      .then((response) => response.json())
      .then(async (workouts: TraineeWorkout[]) => {
        // The server sends the newest first, and a day reads from the morning on
        const earliestFirst = [...workouts].reverse()
        // All at once: the day is one screen, so there is no reason to wait for one workout before asking for the next
        const details: WorkoutDetail[] = await Promise.all(
          earliestFirst.map((workout) =>
            request(`${path}/${workout.id}`).then((response) => response.json())))
        if (read !== newestRead.current) return
        setLoaded({
          workouts: earliestFirst,
          details: Object.fromEntries(earliestFirst.map((workout, index) => [workout.id, details[index]])),
        })
      })
      .catch((caught: Error) => (caught.message === "404" ? setNotFound(true) : setFailed(true)))
  }, [request, path, dayStart])

  useEffect(load, [load, version])

  const back = <Link className="trainee-back" to={backTo}>{t("back")}</Link>

  if (notFound) {
    return (
      <section className="trainee-screen">
        {back}
        <h1>{notFoundMessage}</h1>
      </section>
    )
  }

  // A failed read after a delete keeps the day on the screen
  if (failed && loaded === null) {
    return (
      <section className="trainee-screen">
        {back}
        <p className="error" role="alert">{t("workoutLoadError")}</p>
        <button className="primary-button" onClick={() => { setFailed(false); load() }}>{t("retry")}</button>
      </section>
    )
  }

  if (loaded === null) {
    return <p className="status">{t("loading")}</p>
  }

  const title = new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" })
  const clock = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" })

  const visible = (workout: TraineeWorkout) =>
    loaded.details[workout.id].sets.filter((set) => !hiddenIds.includes(set.id))
  // A workout with no sets left and no mark of how it felt is not shown, the same rule as the server's
  const workouts = loaded.workouts.filter((workout) => workout.readiness !== null || visible(workout).length > 0)

  return (
    <section className="trainee-screen">
      {back}
      <h1>{title.format(new Date(dayStart))}</h1>
      {workouts.length === 0 && <p className="status">{t(onDelete ? "dayEmpty" : "noWorkoutsYet")}</p>}
      {workouts.map((workout, index) => {
        const { swaps = [] } = loaded.details[workout.id]
        const sets = visible(workout)
        // Added up here and not taken from the list, so a deleted set leaves the totals at once
        const counted = withoutWarmups(sets)
        const volume = counted.reduce((total, set) => total + set.weight_kg * set.reps, 0)
        // With more than one workout, each one folds and only the latest starts open
        const folds = workouts.length > 1
        const Box = folds ? "details" : "section"
        const Heading = folds ? "summary" : "header"
        return (
          <Box key={workout.id} className="day-workout" {...(folds && { open: index === workouts.length - 1 })}>
            <Heading>
              <h2>{clock.format(new Date(workout.started_at))}</h2>
              {workout.readiness !== null && <ReadinessTag value={workout.readiness} />}
              <small>
                {describeTotals(t, counted.length, volume)}
                {workout.ended_at === null && ` · ${t("workoutRunning")}`}
              </small>
            </Heading>
            {sets.length === 0 && <p className="status">{t("workoutNoSets")}</p>}
            {groupByExercise(sets).map(([exerciseId, exerciseSets]) => {
              const exercise = exercises.find((item) => item.id === exerciseId)
              const insteadOf = swaps.filter((swap) => swap.exercise_id === exerciseId)
                .map((swap) => exercises.find((item) => item.id === swap.instead_of)).filter((item) => item !== undefined)
              const best = bestOf(exerciseSets)
              const noteKey = `${workout.id}:${exerciseId}`
              return (
                <details key={exerciseId} className="exercise-line">
                  <summary>
                    {exercise && <Thumb exercise={exercise} />}
                    <span className="exercise-name">
                      {exercise ? nameOf(exercise) : ""}
                      {insteadOf.length > 0 && (
                        <small className="swap-instead">{t("swapInstead", { name: insteadOf.map(nameOf).join(", ") })}</small>
                      )}
                    </span>
                    <small>
                      {t("setsCount", { count: withoutWarmups(exerciseSets).length })} · {t("bestSet", { set: describeSet(t, best.weight_kg, best.reps) })}
                    </small>
                    {exerciseSets.some((set) => set.is_record) && <SetMark record />}
                  </summary>
                  <ul>
                    {exerciseSets.map((set) => {
                      const line = (
                        <>
                          <SetMark record={set.is_record} />
                          {describeSet(t, set.weight_kg, set.reps)}
                          {set.warmup && <small> {t("warmup")}</small>}
                          {set.record_try && <small> {t("recordTry")}</small>}
                        </>
                      )
                      if (!onDelete) return <li key={set.id}>{line}</li>
                      return (
                        <li key={set.id}>
                          <button type="button" className="day-set" aria-expanded={openSet === set.id}
                            onClick={() => setOpenSet(openSet === set.id ? null : set.id)}>
                            {line}
                            <span className="day-set-more" aria-hidden="true">⋯</span>
                          </button>
                          {openSet === set.id && (
                            <div className="day-set-actions">
                              {onEdit && (
                                <button type="button" onClick={() => { setOpenSet(null); onEdit({ ...set, workout_id: workout.id }) }}>
                                  {t("setEdit")}
                                </button>
                              )}
                              <button type="button" className="day-set-delete"
                                onClick={() => { setOpenSet(null); onDelete({ ...set, workout_id: workout.id }) }}>
                                {t("setDelete")}
                              </button>
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {onNote && (noteFor === noteKey ? (
                    <NoteForm
                      onSave={(text, clientId) => onNote(text, clientId, workout.id, exerciseId).then(() => setSent((keys) => [...keys, noteKey]))}
                      onClose={() => setNoteFor(null)}
                    />
                  ) : (
                    <div className="exercise-note">
                      {sent.includes(noteKey) && <span role="status">{t("noteSent")}</span>}
                      <button type="button" className="link-button" onClick={() => setNoteFor(noteKey)}>{t("noteExerciseAdd")}</button>
                    </div>
                  ))}
                </details>
              )
            })}
          </Box>
        )
      })}
    </section>
  )
}

export default DayView
