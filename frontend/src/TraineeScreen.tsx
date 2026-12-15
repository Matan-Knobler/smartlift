import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { describeTotals } from './describeSet'
import AreaTag from './AreaTag'
import Email from './Email'
import ExerciseDetails from './ExerciseDetails'
import NoteForm from './NoteForm'
import NotesList from './NotesList'
import ProgramCard from './ProgramCard'
import ProgramEditor from './ProgramEditor'
import ReadinessTag from './ReadinessTag'
import { dayKey, thisWeek } from './time'
import { READINESS_BY_SEVERITY, type CoachLink, type CoachNote, type Exercise, type Program, type ProgramBody, type ProgramProgress, type TraineeWorkout } from './types'
import './coach.css'

// The coach sees this many days at first, and this many more each time they ask
const STEP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

type TraineeScreenProps = {
  traineeId: number
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  request: (path: string, options?: RequestInit) => Promise<Response>
}

type DayGroup = { key: string; date: Date; workouts: TraineeWorkout[] }
type WeekGroup = { start: Date; days: DayGroup[] }

// Workouts, newest first, into weeks (Sunday to Saturday, like the home screen) and days inside them
function groupByWeek(workouts: TraineeWorkout[]) {
  const weeks: WeekGroup[] = []
  for (const workout of workouts) {
    const started = new Date(workout.started_at)
    const start = thisWeek(started.getTime())[0]
    let week = weeks.at(-1)
    if (week === undefined || week.start.getTime() !== start.getTime()) {
      week = { start, days: [] }
      weeks.push(week)
    }
    const key = dayKey(started)
    let day = week.days.at(-1)
    if (day === undefined || day.key !== key) {
      day = { key, date: started, workouts: [] }
      week.days.push(day)
    }
    day.workouts.push(workout)
  }
  return weeks
}

// What a coach sees of one trainee: a row for every day they trained, under the week it was in
function TraineeScreen({ traineeId, exercises, nameOf, request }: TraineeScreenProps) {
  const { t, i18n } = useTranslation()
  // undefined until the server answers. null means this trainee isn't linked to the coach (any more)
  const [link, setLink] = useState<CoachLink | null | undefined>(undefined)
  const [days, setDays] = useState(STEP_DAYS)
  // The list remembers how many days it was asked for, so "show more" can wait for its own answer
  const [loaded, setLoaded] = useState<{ days: number; workouts: TraineeWorkout[] } | null>(null)
  const [failed, setFailed] = useState(false)
  // The plan this coach sent to the trainee. undefined until the server answers, null when none was sent yet
  const [program, setProgram] = useState<Program | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  // Sets the trainee logged since this plan was saved. Empty until the server answers, so no check shows early
  const [done, setDone] = useState<Record<number, number> | undefined>(undefined)
  // The exercise whose details screen is open. null means none
  const [viewing, setViewing] = useState<Exercise | null>(null)
  // The notes this coach wrote to this trainee, newest first. undefined until the server answers
  const [notes, setNotes] = useState<CoachNote[] | undefined>(undefined)
  // Which note box is open: "general", the id of the workout it is about, or null for none
  const [noteFor, setNoteFor] = useState<"general" | number | null>(null)

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])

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

  const loadProgram = useCallback(() => {
    return request(`/trainees/${traineeId}/programs/current`)
      .then((response) => response.json())
      .then((found: Program | null) => setProgram(found))
      .then(() => request(`/trainees/${traineeId}/programs/current/progress`))
      .then((response) => response.json())
      .then((list: ProgramProgress[]) => setDone(list[0]?.done ?? {}))
  }, [request, traineeId])

  const loadNotes = useCallback(() => {
    return request(`/trainees/${traineeId}/notes`)
      .then((response) => response.json())
      .then((found: CoachNote[]) => setNotes(found))
  }, [request, traineeId])

  function saveNote(text: string, workoutId: number | null) {
    return request(`/trainees/${traineeId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, workout_id: workoutId }),
    }).then(() => loadNotes())
  }

  // The same call replaces the plan this coach sent before: the server keeps the old one as history
  function saveProgram(body: ProgramBody) {
    return request(`/trainees/${traineeId}/programs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(() => loadProgram())
      .then(() => setEditing(false))
  }

  useEffect(loadLink, [loadLink])
  useEffect(() => {
    loadProgram().catch((caught: Error) => {
      // 404 means the trainee isn't linked, and the link decides what shows
      if (caught.message !== "404") {
        setFailed(true)
      }
    })
  }, [loadProgram])
  useEffect(() => {
    loadNotes().catch((caught: Error) => {
      if (caught.message !== "404") {
        setFailed(true)
      }
    })
  }, [loadNotes])
  useEffect(loadWorkouts, [loadWorkouts])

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
        <button className="primary-button" onClick={() => { setFailed(false); loadLink(); loadWorkouts(); loadProgram().catch(() => setFailed(true)); loadNotes().catch(() => setFailed(true)) }}>{t("retry")}</button>
      </section>
    )
  }

  if (link === undefined || loaded === null) {
    return <p className="status">{t("loading")}</p>
  }

  const dayFormat = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "numeric" })
  const shortDate = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric" })
  // The day of a workout a note points to. Null when it is older than the days loaded
  const workoutDate = (workoutId: number) => {
    const found = loaded.workouts.find((workout) => workout.id === workoutId)
    return found === undefined ? null : shortDate.format(new Date(found.started_at))
  }

  return (
    <section className="trainee-screen">
      {back}
      <h1><Email address={link.email} /></h1>
      {link.injuries.length > 0 && (
        <p className="trainee-injuries">
          <span>{t("injuriesList")}</span>
          {link.injuries.map((area) => <AreaTag key={area} area={area} />)}
        </p>
      )}
      <section className="programs trainee-program">
        <h2>{t("coachProgramTitle")}</h2>
        {editing ? (
          <ProgramEditor
            initial={program ? { name: program.name, days: program.days } : null}
            exercises={exercises}
            nameOf={nameOf}
            onSave={saveProgram}
            onClose={() => setEditing(false)}
          />
        ) : program === undefined ? (
          <p className="status">{t("loading")}</p>
        ) : (
          <>
            {program === null
              ? <p>{t("coachProgramNone")}</p>
              : <ProgramCard program={program} exercises={byId} nameOf={nameOf} onOpen={setViewing} showTag={false} done={done} />}
            <button className="primary-button" onClick={() => setEditing(true)}>
              {program === null ? t("coachProgramBuild") : t("programEdit")}
            </button>
          </>
        )}
      </section>
      <section className="programs trainee-program trainee-notes">
        <h2>{t("notesTitle")}</h2>
        {noteFor === "general" ? (
          <NoteForm onSave={(text) => saveNote(text, null)} onClose={() => setNoteFor(null)} />
        ) : (
          <button className="secondary-button" onClick={() => setNoteFor("general")}>{t("noteGeneralAdd")}</button>
        )}
        {notes === undefined ? null : notes.length === 0
          ? <p className="status">{t("notesNone")}</p>
          : <NotesList notes={notes} workoutDate={workoutDate} />}
      </section>
      {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
      {loaded.workouts.length === 0 && <p className="status">{t("noWorkoutsYet")}</p>}
      {groupByWeek(loaded.workouts).map((week) => {
        const saturday = new Date(week.start)
        saturday.setDate(saturday.getDate() + 6)
        return (
          <section key={week.start.getTime()} className="workout-week">
            <h2>{shortDate.format(week.start)} – {shortDate.format(saturday)}</h2>
            <ul className="workout-list">
              {week.days.map((day) => {
                const sets = day.workouts.reduce((sum, workout) => sum + workout.set_count, 0)
                const kg = day.workouts.reduce((sum, workout) => sum + workout.volume_kg, 0)
                const readiness = READINESS_BY_SEVERITY.find((value) => day.workouts.some((workout) => workout.readiness === value))
                return (
                  <li key={day.key}>
                    <Link className="workout-row" to={`/trainee/${traineeId}/day/${day.key}`}>
                      <span>{dayFormat.format(day.date)}</span>
                      <small>
                        {describeTotals(t, sets, kg)}
                        {day.workouts.some((workout) => workout.ended_at === null) && ` · ${t("workoutRunning")}`}
                      </small>
                      {readiness !== undefined && <ReadinessTag value={readiness} />}
                    </Link>
                    {noteFor === day.workouts[0].id ? (
                      <NoteForm onSave={(text) => saveNote(text, day.workouts[0].id)} onClose={() => setNoteFor(null)} />
                    ) : (
                      <button className="link-button" onClick={() => setNoteFor(day.workouts[0].id)}>{t("noteAdd")}</button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      <p className="status">{t("workoutsRange", { count: loaded.days })}</p>
      <button className="primary-button" disabled={loaded.days !== days} onClick={() => setDays(days + STEP_DAYS)}>
        {t("showMoreDays", { days: STEP_DAYS })}
      </button>
    </section>
  )
}

export default TraineeScreen
