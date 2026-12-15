import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { Exercise, Program, ProgramBody } from './types'
import ExerciseDetails from './ExerciseDetails'
import ProgramCard from './ProgramCard'
import ProgramEditor from './ProgramEditor'
import './join.css'
import './programs.css'

type ProgramsProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
}

// The trainee's plans: their own, which they can edit, and the coach's, which they can only read
function Programs({ request, exercises, nameOf }: ProgramsProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [programs, setPrograms] = useState<Program[] | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  // The exercise whose details screen is open. null means none
  const [viewing, setViewing] = useState<Exercise | null>(null)

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])

  const load = useCallback(() => {
    return request("/programs/current")
      .then((response) => response.json())
      .then((list: Program[]) => setPrograms(list))
  }, [request])

  useEffect(() => {
    load().catch(() => setFailed(true))
  }, [load])

  // The same call replaces the old plan of this trainee: the server keeps the old one as history
  function save(body: ProgramBody) {
    return request("/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(() => load())
      .then(() => setEditing(false))
  }

  const toWorkouts = <Link className="join-skip" to="/">{t("toMyWorkouts")}</Link>

  if (failed) {
    return (
      <section className="programs">
        <h2 role="alert">{t("programLoadFailed")}</h2>
        <button className="primary-button" onClick={() => { setFailed(false); load().catch(() => setFailed(true)) }}>{t("retry")}</button>
        {toWorkouts}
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
        />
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
      {toWorkouts}
      {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
    </section>
  )
}

export default Programs
