import { useEffect, useState } from 'react'
import { formatDuration } from './time'

type WorkoutTimerProps = {
  // When the workout started, as the server sent it (UTC)
  startedAt: string
}

// Time since the workout started. Worked out from the saved start time on every tick,
// not by adding up ticks, so it is still right after the app is closed and opened again
function WorkoutTimer({ startedAt }: WorkoutTimerProps) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    // Stops the interval when the timer leaves the screen, so it doesn't keep running in the background
    return () => clearInterval(id)
  }, [])

  // Never below 0, in case the phone's clock is a little behind the server's
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000))

  // ltr, so 12:05 isn't flipped to 05:12 on the Hebrew screen
  return (
    <span className="workout-timer" dir="ltr">
      {formatDuration(seconds)}
    </span>
  )
}

export default WorkoutTimer
