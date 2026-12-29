import { useTranslation } from 'react-i18next'
import WorkoutTimer from './WorkoutTimer'
import type { Workout } from '../shared/types'

type WorkoutBarProps = {
  // null when nothing is running, so the Start button shows
  workout: Workout | null
  busy: boolean
  // Everything lifted in this workout: weight × reps, added up
  volume: number
  setsDone: number
  onStart: () => void
  onEnd: () => void
}

// Start button, or the running workout's clock, totals and End button
function WorkoutBar({ workout, busy, volume, setsDone, onStart, onEnd }: WorkoutBarProps) {
  const { t } = useTranslation()

  if (workout === null) {
    return (
      <div className="workout-bar">
        <button className="workout-start" onClick={onStart} disabled={busy}>{t("startWorkout")}</button>
      </div>
    )
  }
  return (
    <div className="workout-bar">
      <WorkoutTimer startedAt={workout.started_at} />
      <div className="workout-stats">
        <div>
          <span className="stat-number">{Math.round(volume).toLocaleString()}</span> {t("kg")}
          <span className="stat-label">{t("volume")}</span>
        </div>
        <div>
          <span className="stat-number">{setsDone}</span>
          <span className="stat-label">{t("setsDone", { count: setsDone })}</span>
        </div>
        <button className="workout-end" onClick={onEnd} disabled={busy}>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" />
          </svg>
          {t("endWorkout")}
        </button>
      </div>
    </div>
  )
}

export default WorkoutBar
