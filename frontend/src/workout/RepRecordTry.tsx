import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Exercise, RepRecord } from '../shared/types'
import './rep-record.css'

type RepRecordTryProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercise: Exercise
  // How many sets of it were done today, so one more set asks again
  setsDone: number
  // Goes up when a set is corrected or deleted, or the day's plan changes
  version: string
  trying: boolean
  // With the weight to do it with, or null when it was called off
  onTry: (weightKg: number | null) => void
}

// A bench press or a squat with a bar: a rep that fails leaves the bar on the trainee
const canPinDown = (exercise: Exercise) =>
  exercise.equipment === "barbell" && ["chest", "quadriceps"].includes(exercise.primary_muscle)

// Before the last planned set: the same weight, and as many reps as possible. One quiet line under the add button,
// so nothing moves under a finger when it appears. The server decides when it is the moment
function RepRecordTry({ request, exercise, setsDone, version, trying, onTry }: RepRecordTryProps) {
  const { t } = useTranslation()
  const question = `${exercise.id}:${setsDone}:${version}`
  const [answer, setAnswer] = useState<{ question: string; best: RepRecord | null } | null>(null)

  useEffect(() => {
    // An answer about the set before must not reach this one
    let current = true
    request(`/sets/rep-record?exercise_id=${exercise.id}`)
      .then((response) => response.json())
      .then((best: RepRecord | null) => { if (current) setAnswer({ question, best }) })
      // Only an offer: without it adding a set works as always
      .catch(() => {})
    return () => { current = false }
  }, [request, exercise.id, question])

  const best = answer?.question === question ? answer.best : null
  if (best === null) return null
  if (!trying) {
    return (
      <button type="button" className="rep-record-offer" onClick={() => onTry(best.weight_kg)}>{t("repRecordOffer")}</button>
    )
  }
  return (
    <div className="rep-record" role="status">
      <p>
        <b>{t(best.weight_kg === 0 ? "repRecordBestBodyweight" : "repRecordBest", { count: best.reps, weight: best.weight_kg })}</b>
        {" "}{t("repRecordHow")}
        {canPinDown(exercise) && ` ${t("repRecordSpotter")}`}
      </p>
      <button type="button" onClick={() => onTry(null)}>{t("cancel")}</button>
    </div>
  )
}

export default RepRecordTry
