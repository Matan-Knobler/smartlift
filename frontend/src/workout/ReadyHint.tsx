import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Ready, Workout } from '../shared/types'
import './ready.css'

type ReadyHintProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exerciseId: string
  // The server decides by the running workout: its plan day and how the day feels, so a change asks again
  workout: Workout
  // How many sets of it were already done today. The offer is for before the first one
  setsDone: number
  // Goes up when an injury or a plan changes, and after a set is deleted
  version: string
  // Fills the form. kind says which of the two buttons it was
  onPick: (kind: Ready["options"][number], weight: number, reps: number) => void
}

// What earned the offer, as a translation key
const WHY = { above: "readyAbove", streak: "readyTwice", effort: "readyEffort", top: "readyTop" }

// "Ready to progress": the server saw that all the reps were done, and offers one more rep or more weight.
// The weight never changes by itself, and no new weight is named: that is the trainee's choice
function ReadyHint({ request, exerciseId, workout, setsDone, version, onPick }: ReadyHintProps) {
  const { t } = useTranslation()
  const question = `${exerciseId}:${workout.id}:${workout.program_day_id}:${workout.readiness}`
  const [answer, setAnswer] = useState<{ question: string; ready: Ready | null } | null>(null)
  const [picked, setPicked] = useState<{ question: string; kind: string } | null>(null)
  const before = setsDone === 0

  useEffect(() => {
    if (!before) return
    // An answer about the exercise before must not reach the one that is shown now
    let current = true
    request(`/sets/ready?exercise_id=${exerciseId}`)
      .then((response) => response.json())
      .then((ready: Ready | null) => { if (current) setAnswer({ question, ready }) })
      // A hint only: if it fails, adding a set still works
      .catch(() => { if (current) setAnswer(null) })
    return () => { current = false }
  }, [request, exerciseId, question, before, version])

  const ready = before && answer?.question === question ? answer.ready : null
  if (!ready) return null

  const kind = picked?.question === question ? picked.kind : null
  // At the top of a range the sentence says what was reached, and the button goes back to the bottom
  const values = { weight: ready.weight_kg, reps: ready.reason === "top" ? ready.reps : ready.target_reps }
  const bodyweight = ready.weight_kg === 0

  return (
    <div className="ready" role="group" aria-label={t("readyTitle")}>
      <p className="ready-title">{t("readyTitle")}</p>
      <p className="ready-why">
        {t(bodyweight ? `${WHY[ready.reason]}Bodyweight` : WHY[ready.reason], values)}
      </p>
      <div className="ready-options">
        {ready.options.map((option) => (
          <button type="button" key={option} aria-pressed={kind === option}
            onClick={() => {
              setPicked({ question, kind: option })
              // One more rep than the weakest set, or the same reps with a weight the trainee raises
              onPick(option, ready.weight_kg, option === "reps" ? ready.reps + 1 : ready.target_reps)
            }}>
            {t(option === "reps" ? "readyMoreReps" : "readyMoreWeight")}
          </button>
        ))}
      </div>
      {kind === "weight" && <p className="ready-why" role="status">{t("readyRaise")}</p>}
    </div>
  )
}

export default ReadyHint
