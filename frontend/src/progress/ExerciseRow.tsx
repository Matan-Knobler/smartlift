import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { calendarDaysAgo } from '../shared/time'
import type { ProgressRow } from '../shared/types'
import { howLongAgo, MIN_WORKOUTS } from './chartScale'
import SmallLine from './SmallLine'
import './progress.css'

const AGO = { week: "chartWeeksAgo", month: "monthsAgo", year: "yearsAgo" }

const TRENDS = {
  up: { key: "trendUp", arrow: "↗" },
  same: { key: "trendSame", arrow: "→" },
  down: { key: "trendDown", arrow: "↘" },
}

type ExerciseRowProps = {
  row: ProgressRow
  name: string
  to: string
  onClick: () => void
  // Said under the name, and the whole row is tinted
  warning?: string
}

// One exercise in a progress list, of the trainee or of their coach. A tap opens its graph
function ExerciseRow({ row, name, to, onClick, warning }: ExerciseRowProps) {
  const { t, i18n } = useTranslation()
  // Read once when the row appears, so drawing it again gives the same words
  const [now] = useState(() => Date.now())

  // Weeks and up are our own words: some browsers write "2 weeks ago" in Hebrew with a stray "(2)"
  function when(moment: string) {
    const { value, unit } = howLongAgo(calendarDaysAgo(moment, now))
    return unit === "day"
      ? new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(-value, unit)
      : t(AGO[unit], { count: value })
  }

  // Shorter than in the workout, without the word "reps", so that a row stays one line
  const { weight_kg, reps } = row.last
  const set = weight_kg === 0 ? t("listReps", { count: reps }) : t("listSet", { weight: weight_kg, reps })
  const enough = row.workouts >= MIN_WORKOUTS
  const trend = enough && row.trend ? TRENDS[row.trend] : null

  return (
    <li className={warning ? "list-warned" : undefined}>
      <Link to={to} data-exercise={row.exercise_id} onClick={onClick}>
        <span className="list-text">
          <b>{name}</b>
          <small>{t("listLast", { set, when: when(row.last_done) })}</small>
          {warning && <small className="list-warning">{warning}</small>}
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
}

export default ExerciseRow
