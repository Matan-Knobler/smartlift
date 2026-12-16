import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from './describeSet'
import type { WorkoutSet } from './types'

type LastTimeProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exerciseId: string
  // The running workout, or null. When it ends it becomes "last time", so the line is asked for again
  workoutId: number | null
  // What is in the form now, so the matching button looks chosen
  weight: string
  reps: string
  // Puts the tapped set's numbers in the form. Adding it still takes a tap on the add button
  onPick: (set: WorkoutSet) => void
}

// Sets with the same weight and reps become one entry with a count, in the order they were first done
function mergeSame(sets: WorkoutSet[]) {
  const merged = new Map<string, { set: WorkoutSet; count: number }>()
  for (const set of sets) {
    const key = `${set.weight_kg}x${set.reps}`
    const found = merged.get(key)
    if (found === undefined) {
      merged.set(key, { set, count: 1 })
    } else {
      found.count += 1
    }
  }
  return [...merged.values()]
}

// The sets of this exercise from the last finished workout. Nothing shows the first time
function LastTime({ request, exerciseId, workoutId, weight, reps, onPick }: LastTimeProps) {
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

  return (
    <div className="last-time">
      <span className="last-time-label">{t("lastTime")}</span>
      {/* One line that scrolls sideways, so many sets never push the form down */}
      <div className="last-time-sets">
        {mergeSame(answer.sets).map(({ set, count }) => (
          <button
            key={set.id}
            type="button"
            className="last-time-set"
            aria-pressed={weight !== "" && Number(weight) === set.weight_kg && Number(reps) === set.reps}
            aria-label={`${describeSet(t, set.weight_kg, set.reps)}, ${t("setsCount", { count })}`}
            onClick={() => onPick(set)}
          >
            {/* Both units are written, so weight and reps can't be mixed up */}
            <span>
              {set.weight_kg !== 0 && <><bdi>{set.weight_kg}</bdi> {t("kg")} · </>}
              <bdi>{set.reps}</bdi> {t("repsShort")}
            </span>
            {count > 1 && <small>({count})</small>}
          </button>
        ))}
      </div>
    </div>
  )
}

export default LastTime
