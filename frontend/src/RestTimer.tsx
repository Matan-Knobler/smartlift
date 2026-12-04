import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDuration } from './time'

type RestTimerProps = {
  // When the rest is over, in milliseconds since 1970, like Date.now()
  endsAt: number
  // Adds seconds to the rest, or takes them away when negative
  onAdjust: (seconds: number) => void
  onClose: () => void
}

// Counts down the rest between sets. Like the workout timer, it works out what's left
// from a fixed end time on every tick, so it stays right even if the phone was busy
function RestTimer({ endsAt, onAdjust, onClose }: RestTimerProps) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    // Four times a second, so the number changes right on the second and not up to a second late
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])

  // Rounded up, so it shows 0:01 until the last second is really over
  const secondsLeft = Math.max(0, Math.ceil((endsAt - now) / 1000))
  const done = secondsLeft === 0

  // Vibrates once when the rest is over. Runs when done changes, not on every tick.
  // Android phones vibrate; iPhones ignore it, since Safari doesn't support vibration
  useEffect(() => {
    if (done) {
      navigator.vibrate?.([200, 100, 200])
    }
  }, [done])

  return (
    <div className={done ? "rest rest-done" : "rest"}>
      <div className="rest-text">
        <span className="rest-label">{done ? t("restDone") : t("restLabel")}</span>
        {/* role="timer": screen readers know this number counts, and don't read every change */}
        <span className="rest-time" dir="ltr" role="timer">
          {formatDuration(secondsLeft)}
        </span>
      </div>
      <div className="rest-buttons">
        <button className="rest-button" onClick={() => onAdjust(-15)} aria-label={t("restLess")}>
          −15
        </button>
        <button className="rest-button" onClick={() => onAdjust(15)} aria-label={t("restMore")}>
          +15
        </button>
        <button className="rest-button" onClick={onClose} aria-label={t("restClose")}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  )
}

export default RestTimer
