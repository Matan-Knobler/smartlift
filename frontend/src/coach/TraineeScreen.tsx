import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import AreaTag from './AreaTag'
import Email from './Email'
import ExerciseDetails from '../exercises/ExerciseDetails'
import { useLeaveGuard } from '../shared/leaveGuard'
import NoteForm from './NoteForm'
import NotesList from './NotesList'
import ProgramCard from '../programs/ProgramCard'
import ProgramEditor from '../programs/ProgramEditor'
import TemplatePicker from '../programs/TemplatePicker'
import TraineeProgress from './TraineeProgress'
import { useBackStep } from '../shared/useBackStep'
import WeekList from '../history/WeekList'
import { type CoachLink, type CoachNote, type Exercise, type PainReport, type Program, type ProgramBody, type SavedGoals, type TraineeProgressRow, type TraineeWorkout } from '../shared/types'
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

// What a coach sees of one trainee: a row for every day they trained, under the week it was in
function TraineeScreen({ traineeId, exercises, nameOf, request }: TraineeScreenProps) {
  const { t } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()
  // undefined until the server answers. null means this trainee isn't linked to the coach (any more)
  const [link, setLink] = useState<CoachLink | null | undefined>(undefined)
  const [days, setDays] = useState(STEP_DAYS)
  // The list remembers how many days it was asked for, so "show more" can wait for its own answer
  const [loaded, setLoaded] = useState<{ days: number; workouts: TraineeWorkout[] } | null>(null)
  const [failed, setFailed] = useState(false)
  // The plan this coach sent to the trainee. undefined until the server answers, null when none was sent yet
  const [program, setProgram] = useState<Program | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  // The exercise whose details screen is open. null means none
  const [viewing, setViewing] = useState<Exercise | null>(null)
  useBackStep(Number(viewing !== null), () => setViewing(null))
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
  }, [request, traineeId])

  // An extra for the coach: without it the rest of the screen works as always
  const [pain, setPain] = useState<PainReport[]>([])
  useEffect(() => {
    request(`/trainees/${traineeId}/pain`)
      .then((response) => response.json())
      .then(setPain)
      .catch(() => {})
  }, [request, traineeId])

  // Also an extra
  const [progress, setProgress] = useState<TraineeProgressRow[]>([])
  useEffect(() => {
    request(`/trainees/${traineeId}/progress`)
      .then((response) => response.json())
      .then(setProgress)
      .catch(() => {})
  }, [request, traineeId])
  // Without an exercise the library doesn't know there is no name to show
  const progressRows = progress.filter((row) => byId.has(row.exercise_id))

  // Asked only while the trainee shares them
  const [goals, setGoals] = useState<SavedGoals | null>(null)
  const goalsShared = link?.goals_shared_at != null
  useEffect(() => {
    if (!goalsShared) return
    request(`/trainees/${traineeId}/goals`)
      .then((response) => response.json())
      .then(setGoals)
      .catch(() => {})
  }, [request, traineeId, goalsShared])

  const loadNotes = useCallback(() => {
    return request(`/trainees/${traineeId}/notes`)
      .then((response) => response.json())
      .then((found: CoachNote[]) => setNotes(found))
  }, [request, traineeId])

  function saveNote(text: string, clientId: string, workoutId: number | null) {
    return request(`/trainees/${traineeId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, workout_id: workoutId, client_id: clientId }),
    }).then(() => loadNotes())
  }

  function deleteNote(noteId: number) {
    return request(`/trainees/${traineeId}/notes/${noteId}`, { method: "DELETE" }).then(() => loadNotes())
  }

  // The same call replaces the plan this coach sent before: the server keeps the old one as history
  function saveProgram(body: ProgramBody) {
    return request(`/trainees/${traineeId}/programs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(() => loadProgram())
      .then(() => { setEditing(false); setPicking(false) })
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

  const back = <Link className="trainee-back" to="/" onClick={askBeforeLeaving("/")}>{t("back")}</Link>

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
      {pain.length > 0 && (
        <section className="trainee-pain">
          <h2>{t("painTitle")}</h2>
          <ul>
            {pain.map((report) => {
              const exercise = exercises.find((item) => item.id === report.exercise_id)
              return exercise && (
                <li key={`${report.exercise_id}:${report.area}`}>
                  <b>{nameOf(exercise)}</b>
                  <small>{t("painLine", { area: t(`injuryArea_${report.area}`), count: report.times })}</small>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {progressRows.length > 0 && (
        <TraineeProgress traineeId={traineeId} rows={progressRows} nameOf={(id) => nameOf(byId.get(id)!)} />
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
            request={request}
            traineePath={`/trainees/${traineeId}`}
          />
        ) : picking ? (
          <TemplatePicker request={request} exercises={byId} nameOf={nameOf}
            replaces={program !== null && program !== undefined} onSave={saveProgram} onClose={() => setPicking(false)} traineePath={`/trainees/${traineeId}`} />
        ) : program === undefined ? (
          <p className="status">{t("loading")}</p>
        ) : (
          <>
            {program === null
              ? <p>{t("coachProgramNone")}</p>
              : <ProgramCard program={program} exercises={byId} nameOf={nameOf} onOpen={setViewing} showTag={false} />}
            <button className="primary-button" onClick={() => setEditing(true)}>
              {program === null ? t("coachProgramBuild") : t("programEdit")}
            </button>
            <button className="secondary-button" onClick={() => setPicking(true)}>{t("templatesOpen")}</button>
          </>
        )}
      </section>
      {goalsShared && goals !== null && (
        <section className="programs trainee-program">
          <h2>{t("traineeGoals")}</h2>
          {goals.weight === null && goals.strength.length === 0 && <p>{t("traineeGoalsNone")}</p>}
          <ul className="trainee-goals">
            {goals.weight && (
              <li>
                <span>{t("goalBodyWeight")}</span> <b>{goals.weight.target_kg} {t("kg")}</b>
                {goals.weight.achieved_at && <small>{t("goalReachedShort")}</small>}
              </li>
            )}
            {goals.strength.map((goal) => {
              const exercise = byId.get(goal.exercise_id)
              return (
                <li key={goal.exercise_id}>
                  <span>{exercise ? nameOf(exercise) : ""}</span> <b>{goal.target_kg} {t("kg")}</b>
                  {goal.achieved_at !== null && <small>{t("goalReachedShort")}</small>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
      <section className="programs trainee-program trainee-notes">
        <h2>{t("notesTitle")}</h2>
        {noteFor === "general" ? (
          <NoteForm onSave={(text, clientId) => saveNote(text, clientId, null)} onClose={() => setNoteFor(null)} />
        ) : (
          <button className="secondary-button" onClick={() => setNoteFor("general")}>{t("noteGeneralAdd")}</button>
        )}
        {notes === undefined ? null : notes.length === 0
          ? <p className="status">{t("notesNone")}</p>
          : <NotesList notes={notes} onDelete={deleteNote}
              exerciseName={(id) => { const found = byId.get(id); return found ? nameOf(found) : null }} />}
      </section>
      {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
      {loaded.workouts.length === 0 && <p className="status">{t("noWorkoutsYet")}</p>}
      <WeekList
        workouts={loaded.workouts}
        dayLink={(key) => `/trainee/${traineeId}/day/${key}`}
        renderBelow={(day) => noteFor === day.workouts[0].id ? (
          <NoteForm onSave={(text, clientId) => saveNote(text, clientId, day.workouts[0].id)} onClose={() => setNoteFor(null)} />
        ) : (
          <button className="link-button" onClick={() => setNoteFor(day.workouts[0].id)}>{t("noteAdd")}</button>
        )}
      />
      <p className="status">{t("workoutsRange", { count: loaded.days })}</p>
      <button className="primary-button" disabled={loaded.days !== days} onClick={() => setDays(days + STEP_DAYS)}>
        {t("showMoreDays", { days: STEP_DAYS })}
      </button>
    </section>
  )
}

export default TraineeScreen
