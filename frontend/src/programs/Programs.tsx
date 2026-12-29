import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CoachNote, Exercise, Program, ProgramBody } from '../shared/types'
import ExerciseDetails from '../exercises/ExerciseDetails'
import ExercisePicker, { type PickerInjuries } from '../exercises/ExercisePicker'
import NotesList from '../coach/NotesList'
import ProgramCard from './ProgramCard'
import ProgramEditor from './ProgramEditor'
import TemplatePicker from './TemplatePicker'
import { useBackStep } from '../shared/useBackStep'
import '../shared/join.css'
import './programs.css'

type ProgramsProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // A coach has no coach, so there are no notes to ask for
  hasCoachNotes: boolean
  // Marks what loads an injured area, when looking through the library
  injuries: PickerInjuries
}

// The user's plans: their own, which they can edit, and for a trainee also the coach's, which they can only read
function Programs({ request, exercises, nameOf, hasCoachNotes, injuries }: ProgramsProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [programs, setPrograms] = useState<Program[] | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  // Notes from the coach the trainee is linked to. A failure here must not hide the plans, so it stays empty
  const [notes, setNotes] = useState<CoachNote[]>([])
  // The exercise whose details screen is open. null means none
  const [viewing, setViewing] = useState<Exercise | null>(null)
  // The whole library, just to look, without starting a workout
  const [browsing, setBrowsing] = useState(false)
  // The editor, the ready made programs and the library close their own steps
  useBackStep(Number(viewing !== null), () => setViewing(null))

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])

  const load = useCallback(() => {
    return request("/programs/current")
      .then((response) => response.json())
      .then((list: Program[]) => setPrograms(list))
  }, [request])

  useEffect(() => {
    load().catch(() => setFailed(true))
    if (!hasCoachNotes) return
    request("/notes")
      .then((response) => response.json())
      .then((found: CoachNote[]) => setNotes(found))
      .catch(() => setNotes([]))
  }, [load, request, hasCoachNotes])

  // Shows as read at once the server agrees. On a failure it stays new, and another tap tries again
  function markRead(noteId: number) {
    request(`/notes/${noteId}/read`, { method: "POST" })
      .then(() => setNotes((list) => list.map((note) => note.id === noteId ? { ...note, read_at: new Date().toISOString() } : note)))
      .catch(() => {})
  }

  // The same call replaces the old plan of this trainee: the server keeps the old one as history
  function save(body: ProgramBody) {
    return request("/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(() => load())
      .then(() => { setEditing(false); setPicking(false) })
  }

  if (failed) {
    return (
      <section className="programs">
        <h2 role="alert">{t("programLoadFailed")}</h2>
        <button className="primary-button" onClick={() => { setFailed(false); load().catch(() => setFailed(true)) }}>{t("retry")}</button>
      </section>
    )
  }

  if (programs === undefined) {
    return <p className="status">{t("loading")}</p>
  }

  const own = programs.find((program) => !program.by_coach)
  const fromCoach = programs.find((program) => program.by_coach)

  if (editing) {
    return (
      <section className="programs">
        <h2>{own === undefined ? t("programBuild") : t("programEdit")}</h2>
        <ProgramEditor
          initial={own === undefined ? null : { name: own.name, days: own.days }}
          exercises={exercises}
          nameOf={nameOf}
          onSave={save}
          onClose={() => setEditing(false)}
          request={request}
          traineePath=""
        />
      </section>
    )
  }

  if (picking) {
    return (
      <section className="programs">
        <h2>{t("templatesTitle")}</h2>
        <TemplatePicker request={request} exercises={byId} nameOf={nameOf}
          replaces={own !== undefined} onSave={save} onClose={() => setPicking(false)} traineePath="" />
      </section>
    )
  }

  return (
    <section className="programs">
      <h2>{t("programsTitle")}</h2>
      {fromCoach !== undefined && (
        <>
          <ProgramCard program={fromCoach} exercises={byId} nameOf={nameOf} onOpen={setViewing} />
          <p className="program-hint">{t("programCoachReadOnly")}</p>
        </>
      )}
      {own === undefined ? (
        <>
          {fromCoach === undefined && <p>{t("programNone")}</p>}
          <button className="primary-button" onClick={() => setEditing(true)}>{t("programBuild")}</button>
        </>
      ) : (
        <>
          <ProgramCard program={own} exercises={byId} nameOf={nameOf} onOpen={setViewing} />
          <button className="primary-button" onClick={() => setEditing(true)}>{t("programEdit")}</button>
        </>
      )}
      <button className="secondary-button" onClick={() => setPicking(true)}>{t("templatesOpen")}</button>
      <button className="secondary-button" onClick={() => setBrowsing(true)}>{t("swapAll")}</button>
      {notes.length > 0 && (
        <>
          <h2>{t("notesFromCoach")}</h2>
          <NotesList notes={notes} onRead={markRead}
            exerciseName={(id) => { const found = byId.get(id); return found ? nameOf(found) : null }} />
        </>
      )}
      {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
      {browsing && <ExercisePicker exercises={exercises} nameOf={nameOf} injuries={injuries} onClose={() => setBrowsing(false)} />}
    </section>
  )
}

export default Programs
