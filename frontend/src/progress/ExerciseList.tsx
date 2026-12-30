import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { calendarDaysAgo } from '../shared/time'
import type { ProgressRow } from '../shared/types'
import { howLongAgo } from './chartScale'
import SmallLine from './SmallLine'

// The graph needs this many workouts, so before that an exercise is only in the full list
const MIN_WORKOUTS = 3
const SHOWN_AT_FIRST = 5

const AGO = { week: "chartWeeksAgo", month: "monthsAgo", year: "yearsAgo" }

const TRENDS = {
  up: { key: "trendUp", arrow: "↗" },
  same: { key: "trendSame", arrow: "→" },
  down: { key: "trendDown", arrow: "↘" },
}

// Kept while the app is open, so coming back from a graph finds the list as it was left
let left: { all: boolean; exerciseId: number } | null = null

type ExerciseListProps = {
  // From the server, the latest first
  rows: ProgressRow[]
  nameOf: (exerciseId: number) => string
}

// The exercises the user has done, each one a way into its graph
function ExerciseList({ rows, nameOf }: ExerciseListProps) {
  const { t, i18n } = useTranslation()
  const [all, setAll] = useState(() => left?.all ?? false)
  // Read once when the screen opens, so drawing it again gives the same words
  const [now] = useState(() => Date.now())
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (left === null) return
    card.current?.querySelector(`[data-exercise="${left.exerciseId}"]`)?.scrollIntoView({ block: "center", behavior: "instant" })
    left = null
  }, [])

  if (rows.length === 0) return null

  const ready = rows.filter((row) => row.workouts >= MIN_WORKOUTS).slice(0, SHOWN_AT_FIRST)
  const shown = all ? rows : ready
  const days = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" })

  // Weeks and up are our own words: some browsers write "2 weeks ago" in Hebrew with a stray "(2)"
  function when(moment: string) {
    const { value, unit } = howLongAgo(calendarDaysAgo(moment, now))
    return unit === "day" ? days.format(-value, unit) : t(AGO[unit], { count: value })
  }

  // Shorter than in the workout, without the word "reps", so that a row stays one line
  const setOf = ({ weight_kg, reps }: ProgressRow["last"]) =>
    weight_kg === 0 ? t("listReps", { count: reps }) : t("listSet", { weight: weight_kg, reps })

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
        {shown.map((row) => {
          const enough = row.workouts >= MIN_WORKOUTS
          const trend = enough && row.trend ? TRENDS[row.trend] : null
          return (
            <li key={row.exercise_id}>
              <Link to={`/progress/exercise/${row.exercise_id}`} data-exercise={row.exercise_id}
                onClick={() => { left = { all, exerciseId: row.exercise_id } }}>
                <span className="list-text">
                  <b>{nameOf(row.exercise_id)}</b>
                  <small>{t("listLast", { set: setOf(row.last), when: when(row.last_done) })}</small>
                </span>
                <span className="list-shape">
                  {enough
                    ? <SmallLine line={row.line} />
                    : <span className="list-soon">{t("listSoon", { count: row.workouts, needed: MIN_WORKOUTS })}</span>}
                  {trend && (
                    <em className={`list-${row.trend}`}>
                      <span aria-hidden="true">{trend.arrow} </span>{t(trend.key)}
                    </em>
                  )}
                </span>
                <svg className="list-go" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </Link>
            </li>
          )
        })}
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
