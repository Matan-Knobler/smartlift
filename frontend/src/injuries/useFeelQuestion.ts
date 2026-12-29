import { useEffect, useState } from 'react'
import type { FeelAnswer, PendingFeel } from '../shared/types'

// The last workout the user closed the question about. Only this browser needs to know
const SKIPPED_KEY = "smartlift.skippedFeel"

function wasSkipped(workoutId: number) {
  try {
    return localStorage.getItem(SKIPPED_KEY) === String(workoutId)
  } catch {
    return false
  }
}

// "Did it hurt?" about the last workout. areas lists the open injuries, so someone who
// marks one right after training is asked at once, and someone with none costs no request
export function useFeelQuestion(
  request: (path: string, options?: RequestInit) => Promise<Response>,
  workoutRunning: boolean,
  areas: string,
) {
  const [pending, setPending] = useState<PendingFeel | null>(null)

  // A failure only means no question this time, so it says nothing
  useEffect(() => {
    if (workoutRunning || areas === "") return
    let stale = false
    request("/feel-questions/pending")
      .then((response) => response.json())
      .then((found: PendingFeel | null) => {
        if (!stale) setPending(found !== null && wasSkipped(found.workout_id) ? null : found)
      })
      .catch(() => {})
    return () => { stale = true }
  }, [request, workoutRunning, areas])

  function answer(workoutId: number, answers: FeelAnswer[]) {
    return request(`/workouts/${workoutId}/feel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    })
      .then(() => setPending(null))
      .catch((caught: Error) => {
        // 409: already answered, say on another phone. Nothing left to ask
        if (caught.message !== "409") throw caught
        setPending(null)
      })
  }

  function skip(workoutId: number) {
    try {
      localStorage.setItem(SKIPPED_KEY, String(workoutId))
    } catch {
      // Without storage the question comes back after a reload, which is harmless
    }
    setPending(null)
  }

  return { pending: workoutRunning ? null : pending, answer, skip }
}
