import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDuration } from '../shared/time'

// How long a workout usually takes. The ring is full at this point.
// Later this can be the user's own average
const USUAL_WORKOUT_MINUTES = 60
const RADIUS = 54
// The ring's length: the progress is drawn as this much line, the rest as a gap
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

type WorkoutTimerProps = {
  // When the workout started, as the server sent it (UTC)
  startedAt: string
}

// The workout's time inside a ring that fills up over a usual workout, so a glance shows
// roughly how much is left. Worked out from the saved start time on every tick,
// not by adding up ticks, so it is still right after the app is closed and opened again
function WorkoutTimer({ startedAt }: WorkoutTimerProps) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    // Stops the interval when the timer leaves the screen, so it doesn't keep running in the background
    return () => clearInterval(id)
  }, [])

  // Never below 0, in case the phone's clock is a little behind the server's
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000))
  // 0 to 1. Stays full once a workout runs longer than usual
  const share = Math.min(1, seconds / (USUAL_WORKOUT_MINUTES * 60))

  return (
    <div className="workout-ring">
      <svg viewBox="0 0 128 128" aria-hidden="true">
        <circle className="ring-track" cx="64" cy="64" r={RADIUS} />
        <circle
          className="ring-progress"
          cx="64"
          cy="64"
          r={RADIUS}
          strokeDasharray={`${share * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
        />
      </svg>
      <div className="workout-ring-center">
        {/* ltr, so 12:05 isn't flipped to 05:12 on the Hebrew screen. Past an hour the time has hours too (1:01:29), so it gets smaller to stay inside the ring */}
        <span className={seconds >= 3600 ? "workout-timer long" : "workout-timer"} dir="ltr">{formatDuration(seconds)}</span>
        <span className="workout-ring-label">{t("ringLabel")}</span>
      </div>
    </div>
  )
}

export default WorkoutTimer
