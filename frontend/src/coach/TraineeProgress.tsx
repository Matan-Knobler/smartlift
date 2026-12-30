import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MIN_WORKOUTS } from '../progress/chartScale'
import ExerciseRow from '../progress/ExerciseRow'
import type { TraineeProgressRow } from '../shared/types'

const SHOWN_AT_FIRST = 3

// Kept while the app is open, so coming back from a graph finds the card as it was left
let left: { traineeId: number; all: boolean; exerciseId: number } | null = null

type TraineeProgressProps = {
  traineeId: number
  // From the server, the latest first. Not empty
  rows: TraineeProgressRow[]
  nameOf: (exerciseId: number) => string
}

const hurts = (row: TraineeProgressRow) => row.hurting_areas.length > 0
const isDown = (row: TraineeProgressRow) => row.workouts >= MIN_WORKOUTS && row.trend === "down"
// What the coach should look at comes first: hurt and down, then hurt, then down
const rank = (row: TraineeProgressRow) => (hurts(row) ? 0 : 2) + (isDown(row) ? 0 : 1)

// The trainee's exercises in one card. Closed, it answers "is there anything to check?"
function TraineeProgress({ traineeId, rows, nameOf }: TraineeProgressProps) {
  const { t } = useTranslation()
  const [back] = useState(() => (left?.traineeId === traineeId ? left : null))
  const [open, setOpen] = useState(back !== null)
  const [all, setAll] = useState(back?.all ?? false)
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (back !== null) {
      card.current?.querySelector(`[data-exercise="${back.exerciseId}"]`)?.scrollIntoView({ block: "center", behavior: "instant" })
    }
    left = null
  }, [back])

  // The sort keeps the server's order, the latest first, inside each rank
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b))
  const toCheck = sorted.filter((row) => hurts(row) || isDown(row))
  const counts = (["up", "same"] as const).flatMap((trend) => {
    const count = rows.filter((row) => row.workouts >= MIN_WORKOUTS && row.trend === trend && !hurts(row)).length
    return count === 0 ? [] : [t(trend === "up" ? "coachUpCount" : "coachSameCount", { count })]
  })
  const first = toCheck[0]

  function toggleAll() {
    setAll(!all)
    // The list gets much shorter, so the screen goes back to the top of the card
    if (all) card.current?.scrollIntoView({ block: "start", behavior: "instant" })
  }

  return (
    <div className="goal-card exercise-list trainee-progress" ref={card}>
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="list-text">
            <b>{t("coachProgressTitle")}</b>
            {first && (
              <span className="trainee-check">
                {t(hurts(first) ? "coachCheckInjury" : "coachCheckDown", { name: nameOf(first.exercise_id) })}
                {toCheck.length > 1 && ` ${t("coachCheckMore", { count: toCheck.length - 1 })}`}
              </span>
            )}
            {counts.length > 0
              ? <small>{counts.join(" · ")}</small>
              : !first && <small>{t("coachExerciseCount", { count: rows.length })}</small>}
          </span>
          <svg className="list-go" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
      </h2>
      {open && (
        <>
          <ul>
            {(all ? sorted : sorted.slice(0, SHOWN_AT_FIRST)).map((row) => (
              <ExerciseRow key={row.exercise_id} row={row} name={nameOf(row.exercise_id)}
                to={`/trainee/${traineeId}/exercise/${row.exercise_id}`}
                onClick={() => { left = { traineeId, all, exerciseId: row.exercise_id } }}
                warning={hurts(row)
                  ? t("activeInjury", { area: row.hurting_areas.map((area) => t(`injuryArea_${area}`)).join(", ") })
                  : undefined} />
            ))}
          </ul>
          {sorted.length > SHOWN_AT_FIRST && (
            <button type="button" className="list-more" aria-expanded={all} onClick={toggleAll}>
              {all ? t("listLess") : t("listAll", { count: sorted.length })}
            </button>
          )}
        </>
      )}
    </div>
  )
}

export default TraineeProgress
