import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

// After this long without a new set, the app asks whether the workout is still going
const ASK_AFTER_MINUTES = 20
const MINUTE_MS = 60 * 1000

type StillTrainingCheckProps = {
  // The last set's time, or the workout's start if it has no sets, in milliseconds like Date.now()
  lastActivityAt: number
  // "I'm done": the workout ended at its last set
  onFinish: () => void
  // "Yes, still going": the server is told too, so it doesn't end the workout by itself
  onContinue: () => void
}

// Asks "Still training?" after 20 quiet minutes. Shows nothing the rest of the time.
// A new set moves lastActivityAt forward, which starts the 20 minutes over by itself
function StillTrainingCheck({ lastActivityAt, onFinish, onContinue }: StillTrainingCheckProps) {
  const { t } = useTranslation()
  const [now, setNow] = useState(() => Date.now())
  // When "Yes, still going" was pressed. The next question comes 20 minutes after that
  const [answeredAt, setAnsweredAt] = useState<number | null>(null)

  useEffect(() => {
    // Twice a minute is plenty: nobody notices if the question comes 30 seconds late
    const id = setInterval(() => setNow(Date.now()), 30 * 1000)
    return () => clearInterval(id)
  }, [])

  // Quiet since the later of the two: the last set, or the last "still going"
  const quietSince = Math.max(lastActivityAt, answeredAt ?? 0)
  if (now - quietSince < ASK_AFTER_MINUTES * MINUTE_MS) {
    return null
  }

  const minutes = Math.floor((now - lastActivityAt) / MINUTE_MS)

  return (
    // The dark layer behind the card covers the screen, so the question is answered first
    <div className="prompt-backdrop">
      <div className="prompt" role="dialog" aria-modal="true" aria-labelledby="still-training-title">
        <h2 id="still-training-title" className="prompt-title">{t("stillTrainingTitle")}</h2>
        <p className="prompt-text">{t("stillTrainingText", { count: minutes })}</p>
        <div className="prompt-buttons">
          <button className="secondary-button" onClick={() => {
            setAnsweredAt(Date.now())
            onContinue()
          }}>
            {t("stillTrainingContinue")}
          </button>
          <button className="primary-button" onClick={onFinish}>
            {t("stillTrainingFinish")}
          </button>
        </div>
      </div>
    </div>
  )
}

export default StillTrainingCheck
