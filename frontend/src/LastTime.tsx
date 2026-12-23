import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { WorkoutSet } from './types'

type LastTimeProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exerciseId: string
  // The running workout, or null. When it ends it becomes "last time", so the line is asked for again
  workoutId: number | null
  // How many sets of it were already done today, so a tap brings the matching set
  setsDone: number
  // Puts a set's numbers in the form. Adding it still takes a tap on the add button
  onPick: (set: WorkoutSet) => void
}

// "77.5 kg × 8, 8, 7": sets in a row with the same weight share it
function byWeight(sets: WorkoutSet[]) {
  const groups: { weight: number; reps: number[] }[] = []
  for (const set of sets) {
    const last = groups.at(-1)
    if (last?.weight === set.weight_kg) last.reps.push(set.reps)
    else groups.push({ weight: set.weight_kg, reps: [set.reps] })
  }
  return groups
}

// The sets of this exercise from the last finished workout, in one line. Nothing shows the first time.
// A tap fills in the same set: the second one after one set was done, and the last one from there on
function LastTime({ request, exerciseId, workoutId, setsDone, onPick }: LastTimeProps) {
  const { t } = useTranslation()
  // Remembers which question the sets answer, so another exercise's sets never show
  const question = `${exerciseId}:${workoutId}`
  const [answer, setAnswer] = useState<{ question: string; sets: WorkoutSet[] } | null>(null)

  useEffect(() => {
    request(`/sets/last?exercise_id=${exerciseId}`)
      .then((response) => response.json())
      .then((sets: WorkoutSet[]) => setAnswer({ question, sets }))
      // A hint only: if it fails, adding a set still works
      .catch(() => setAnswer(null))
  }, [request, exerciseId, question])

  if (answer === null || answer.question !== question || answer.sets.length === 0) {
    return null
  }
  const { sets } = answer

  return (
    <button type="button" className="last-time" onClick={() => onPick(sets[Math.min(setsDone, sets.length - 1)])}>
      <span>{t("lastTime")}</span>
      <b>
        {byWeight(sets).map(({ weight, reps }, index) => (
          <span key={index}>
            {weight === 0 ? t("bodyweight") : <><bdi>{weight}</bdi> {t("kg")}</>} × {reps.join(", ")}
          </span>
        ))}
      </b>
    </button>
  )
}

export default LastTime
