import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProgressRow } from '../shared/types'
import { MIN_WORKOUTS } from './chartScale'
import ExerciseRow from './ExerciseRow'

// Before MIN_WORKOUTS an exercise is only in the full list
const SHOWN_AT_FIRST = 5

// Kept while the app is open, so coming back from a graph finds the list as it was left
let left: { all: boolean; exerciseId: number } | null = null

type ExerciseListProps = {
  // From the server, the latest first
  rows: ProgressRow[]
  nameOf: (exerciseId: number) => string
}

// The exercises the user has done, each one a way into its graph
function ExerciseList({ rows, nameOf }: ExerciseListProps) {
  const { t } = useTranslation()
  const [all, setAll] = useState(() => left?.all ?? false)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (left === null) return
    card.current?.querySelector(`[data-exercise="${left.exerciseId}"]`)?.scrollIntoView({ block: "center", behavior: "instant" })
    left = null
  }, [])

  if (rows.length === 0) return null

  const ready = rows.filter((row) => row.workouts >= MIN_WORKOUTS).slice(0, SHOWN_AT_FIRST)
  const shown = all ? rows : ready

  function toggle() {
    setAll(!all)
    // The list gets much shorter, so the screen goes back to its top
    if (all) card.current?.scrollIntoView({ block: "start", behavior: "instant" })
  }

  return (
    <div className="goal-card exercise-list" ref={card}>
      <h3>{t("listTitle")}</h3>
      {shown.length === 0 && <p className="goal-start">{t("graphTooEarly")}</p>}
      <ul>
        {shown.map((row) => (
          <ExerciseRow key={row.exercise_id} row={row} name={nameOf(row.exercise_id)} to={`/progress/exercise/${row.exercise_id}`}
            onClick={() => { left = { all, exerciseId: row.exercise_id } }} />
        ))}
      </ul>
      {(rows.length > ready.length) && (
        <button type="button" className="list-more" aria-expanded={all} onClick={toggle}>
          {all ? t("listLess") : t("listAll", { count: rows.length })}
        </button>
      )}
    </div>
  )
}

export default ExerciseList
