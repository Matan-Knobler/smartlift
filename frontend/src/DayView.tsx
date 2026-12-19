import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { describeSet, describeTotals } from './describeSet'
import { CHECK, TROPHY } from './icons'
import NoteForm from './NoteForm'
import ReadinessTag from './ReadinessTag'
import Thumb from './Thumb'
import type { Exercise, TraineeSet, TraineeWorkout } from './types'
import './coach.css'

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
}

// The sets of one workout, each exercise with its sets, in the order the trainee did them
function groupByExercise(sets: TraineeSet[]) {
  const groups = new Map<number, TraineeSet[]>()
  for (const set of sets) {
    groups.set(set.exercise_id, [...(groups.get(set.exercise_id) ?? []), set])
  }
  return [...groups.entries()]
}

// The heaviest set, and for equal weights the one with more reps
function bestOf(sets: TraineeSet[]) {
  return sets.reduce((best, set) =>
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
function DayView({ path, backTo, notFoundMessage, dayStart, exercises, nameOf, request, onNote }: DayViewProps) {
  const { t, i18n } = useTranslation()
  const [loaded, setLoaded] = useState<{ workouts: TraineeWorkout[]; sets: Record<number, TraineeSet[]> } | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [failed, setFailed] = useState(false)
  // The exercise a note is being written on, and the ones already written on. Keys are "workout:exercise"
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [sent, setSent] = useState<string[]>([])

  const load = useCallback(() => {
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
        const details: { sets: TraineeSet[] }[] = await Promise.all(
          earliestFirst.map((workout) =>
            request(`${path}/${workout.id}`).then((response) => response.json())))
        setLoaded({
          workouts: earliestFirst,
          sets: Object.fromEntries(earliestFirst.map((workout, index) => [workout.id, details[index].sets])),
        })
      })
      .catch((caught: Error) => (caught.message === "404" ? setNotFound(true) : setFailed(true)))
  }, [request, path, dayStart])

  useEffect(load, [load])

  const back = <Link className="trainee-back" to={backTo}>{t("back")}</Link>

  if (notFound) {
    return (
      <section className="trainee-screen">
        {back}
        <h1>{notFoundMessage}</h1>
      </section>
    )
  }

  if (failed) {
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

  return (
    <section className="trainee-screen">
      {back}
      <h1>{title.format(new Date(dayStart))}</h1>
      {loaded.workouts.length === 0 && <p className="empty-state">{t("noWorkoutsYet")}</p>}
      {loaded.workouts.map((workout, index) => {
        const sets = loaded.sets[workout.id]
        // With more than one workout, each one folds and only the latest starts open
        const folds = loaded.workouts.length > 1
        const Box = folds ? "details" : "section"
        const Heading = folds ? "summary" : "header"
        return (
          <Box key={workout.id} className="day-workout" {...(folds && { open: index === loaded.workouts.length - 1 })}>
            <Heading>
              <h2>{clock.format(new Date(workout.started_at))}</h2>
              {workout.readiness !== null && <ReadinessTag value={workout.readiness} />}
              <small>
                {describeTotals(t, workout.set_count, workout.volume_kg)}
                {workout.ended_at === null && ` · ${t("workoutRunning")}`}
              </small>
            </Heading>
            {sets.length === 0 && <p className="empty-state">{t("workoutNoSets")}</p>}
            {groupByExercise(sets).map(([exerciseId, exerciseSets]) => {
              const exercise = exercises.find((item) => item.id === exerciseId)
              const best = bestOf(exerciseSets)
              const noteKey = `${workout.id}:${exerciseId}`
              return (
                <details key={exerciseId} className="exercise-line">
                  <summary>
                    {exercise && <Thumb exercise={exercise} />}
                    <span className="exercise-name">{exercise ? nameOf(exercise) : ""}</span>
                    <small>
                      {t("setsCount", { count: exerciseSets.length })} · {t("bestSet", { set: describeSet(t, best.weight_kg, best.reps) })}
                    </small>
                    {exerciseSets.some((set) => set.is_record) && <SetMark record />}
                  </summary>
                  <ul>
                    {exerciseSets.map((set) => (
                      <li key={set.id}>
                        <SetMark record={set.is_record} />
                        {describeSet(t, set.weight_kg, set.reps)}
                      </li>
                    ))}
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
