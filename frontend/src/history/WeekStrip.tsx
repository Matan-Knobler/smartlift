import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { dayKey, thisWeek } from '../shared/time'

export type WorkoutDay = {
  started_at: string
  ended_at: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

// Minutes trained on each day of the week. A running workout counts up to now
function minutesPerDay(workouts: WorkoutDay[]) {
  const times = workouts.map((workout) => ({
    start: new Date(workout.started_at).getTime(),
    end: workout.ended_at ? new Date(workout.ended_at).getTime() : Date.now(),
  }))
  return thisWeek().map((day) => {
    const dayEnd = day.getTime() + DAY_MS
    return times
      .filter(({ start }) => start >= day.getTime() && start < dayEnd)
      .reduce((total, { start, end }) => total + Math.max(1, Math.round((end - start) / 60000)), 0)
  })
}

// The week at the top: a ring around each day with a workout, today filled in.
// A day with a workout links to that day's screen
export function WeekStrip({ workouts }: { workouts: WorkoutDay[] }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const minutes = minutesPerDay(workouts)
  const today = new Date().getDay()

  return (
    <ol className="week-strip">
      {thisWeek().map((day, index) => {
        const classes = ["week-day-number"]
        if (minutes[index] > 0) classes.push("trained")
        if (index === today) classes.push("today")
        return (
          <li key={index} className="week-day">
            <span className="week-day-letter">{t(`weekday_${index}`)}</span>
            {minutes[index] > 0 ? (
              <Link to={`/history/${dayKey(day)}`} state={{ backTo: pathname }} className={classes.join(" ")}>
                {day.getDate()}
              </Link>
            ) : (
              <span className={classes.join(" ")}>{day.getDate()}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

// "This week": how many days you trained, with a bar per day for its minutes
export function WeekSummary({ workouts }: { workouts: WorkoutDay[] }) {
  const { t } = useTranslation()
  const minutes = minutesPerDay(workouts)
  const days = minutes.filter((value) => value > 0).length
  // The longest day is a full bar; the rest are measured against it
  const longest = Math.max(...minutes, 1)

  return (
    <section className="week-summary">
      <span className="week-summary-label">{t("thisWeek")}</span>
      <span className="week-summary-number">
        {days} <small>{t("trainingDays", { count: days })}</small>
      </span>
      <div className="week-bars" aria-hidden="true">
        {minutes.map((value, index) => (
          <span key={index} style={{ height: `${Math.max(8, (value / longest) * 100)}%` }}
            className={value > 0 ? "week-bar trained" : "week-bar"} />
        ))}
      </div>
    </section>
  )
}
