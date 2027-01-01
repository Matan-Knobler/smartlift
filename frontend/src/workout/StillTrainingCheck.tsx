import { useEffect, useRef, useState } from 'react'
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

  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    // Twice a minute is plenty: nobody notices if the question comes 30 seconds late
    const id = setInterval(() => setNow(Date.now()), 30 * 1000)
    return () => clearInterval(id)
  }, [])

  // Quiet since the later of the two: the last set, or the last "still going"
  const quietSince = Math.max(lastActivityAt, answeredAt ?? 0)
  const asking = now - quietSince >= ASK_AFTER_MINUTES * MINUTE_MS

  // The browser's own dialog: it takes the focus, and nothing behind it can be used until it is answered
  useEffect(() => {
    if (asking) dialog.current?.showModal()
  }, [asking])

  if (!asking) return null

  const minutes = Math.floor((now - lastActivityAt) / MINUTE_MS)

  return (
    // Closing it in any way but "finish" (the button, Escape, the phone's back) means "still going":
    // a workout is never ended by accident
    <dialog
      ref={dialog}
      className="prompt"
      aria-labelledby="still-training-title"
      onClose={() => {
        setAnsweredAt(Date.now())
        onContinue()
      }}
    >
      <h2 id="still-training-title" className="prompt-title">{t("stillTrainingTitle")}</h2>
      <p className="prompt-text">{t("stillTrainingText", { count: minutes })}</p>
      <div className="prompt-buttons">
        <button className="secondary-button" onClick={() => dialog.current?.close()}>
          {t("stillTrainingContinue")}
        </button>
        <button className="primary-button" onClick={onFinish}>
          {t("stillTrainingFinish")}
        </button>
      </div>
    </dialog>
  )
}

export default StillTrainingCheck
