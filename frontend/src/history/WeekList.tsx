import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { describeTotals } from '../shared/describeSet'
import ReadinessTag from '../workout/ReadinessTag'
import { dayKey, thisWeek } from '../shared/time'
import { READINESS_BY_SEVERITY, type TraineeWorkout } from '../shared/types'
import '../coach/coach.css'

export type DayGroup = { key: string; date: Date; workouts: TraineeWorkout[] }
type WeekGroup = { start: Date; days: DayGroup[] }

type WeekListProps = {
  // Newest first, as the server sends them
  workouts: TraineeWorkout[]
  // The address a day opens. Without it the rows are not links
  dayLink?: (key: string) => string
  // Extra content under a day, such as the coach's note button
  renderBelow?: (day: DayGroup) => ReactNode
}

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

// A row for every day with a workout, under the week it was in
function WeekList({ workouts, dayLink, renderBelow }: WeekListProps) {
  const { t, i18n } = useTranslation()
  const dayFormat = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "numeric" })
  const shortDate = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric" })

  return groupByWeek(workouts).map((week) => {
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
            const content = (
              <>
                <span>{dayFormat.format(day.date)}</span>
                <small>
                  {describeTotals(t, sets, kg)}
                  {day.workouts.some((workout) => workout.ended_at === null) && ` · ${t("workoutRunning")}`}
                </small>
                {readiness !== undefined && <ReadinessTag value={readiness} />}
              </>
            )
            return (
              <li key={day.key}>
                {dayLink
                  ? <Link className="workout-row" to={dayLink(day.key)}>{content}</Link>
                  : <div className="workout-row is-static">{content}</div>}
                {renderBelow?.(day)}
              </li>
            )
          })}
        </ul>
      </section>
    )
  })
}

export default WeekList
