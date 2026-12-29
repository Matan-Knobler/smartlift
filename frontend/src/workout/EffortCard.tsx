import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './effort.css'

type EffortCardProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // The workout that just ended
  workoutId: number
  nameOf: (exerciseId: number) => string
  // Answered or skipped: this workout is not asked about again
  onDone: () => void
}

// How long "saved" shows before the card goes away
const SAVED_MS = 4000

// After a workout: where was there strength left? On the page and not in a window, so it can be ignored.
// The server asks only about exercises where the answer changes what is offered next time, so often nothing shows
function EffortCard({ request, workoutId, nameOf, onDone }: EffortCardProps) {
  const { t } = useTranslation()
  const [exerciseIds, setExerciseIds] = useState<number[]>([])
  const [left, setLeft] = useState<number[]>([])
  const [step, setStep] = useState<"asking" | "saving" | "saved">("asking")
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    request(`/workouts/${workoutId}/effort-question`)
      .then((response) => response.json())
      .then((ids: number[]) => { if (current) setExerciseIds(ids) })
      // A failure only means no question this time
      .catch(() => {})
    return () => { current = false }
  }, [request, workoutId])

  useEffect(() => {
    if (step !== "saved") return
    const timer = setTimeout(onDone, SAVED_MS)
    return () => clearTimeout(timer)
  }, [step, onDone])

  function save() {
    setStep("saving")
    setFailed(false)
    request(`/workouts/${workoutId}/strength-left`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exercise_ids: left }),
    })
      // With nothing marked there is nothing to tell
      .then(() => (left.length === 0 ? onDone() : setStep("saved")))
      .catch(() => {
        setFailed(true)
        setStep("asking")
      })
  }

  if (exerciseIds.length === 0) return null
  if (step === "saved") return <p className="effort-card effort-saved" role="status">{t("effortSaved")}</p>

  return (
    <section className="effort-card" aria-labelledby="effort-title">
      <h2 id="effort-title">{t("effortTitle")}</h2>
      <p>{t("effortHint")}</p>
      <div className="effort-options">
        {exerciseIds.map((id) => (
          <button key={id} type="button" aria-pressed={left.includes(id)}
            onClick={() => setLeft((ids) => (ids.includes(id) ? ids.filter((one) => one !== id) : [...ids, id]))}>
            <bdi>{nameOf(id)}</bdi>
          </button>
        ))}
      </div>
      {failed && <p className="error" role="alert">{t("effortError")}</p>}
      <div className="effort-actions">
        <button type="button" onClick={onDone}>{t("feelSkip")}</button>
        {/* One button that says what it will save, so "nothing left" is a single tap */}
        <button type="button" className="effort-save" disabled={step === "saving"} onClick={save}>
          {t(left.length === 0 ? "effortNone" : "feelSave")}
        </button>
      </div>
    </section>
  )
}

export default EffortCard
