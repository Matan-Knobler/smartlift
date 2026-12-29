import { useCallback, useEffect, useRef } from 'react'
import { apiFetch, newClientId } from '../shared/api'
import type { WorkoutSet } from '../shared/types'

// What only the answer to a new set says: what it achieved
export type SavedSet = WorkoutSet & { goal_reached?: boolean; rep_record?: boolean }

export type NewSet = { exercise_id: number; weight_kg: number; reps: number; record_try?: true }

// Two taps with the same numbers closer than this are one finger slipping, not two sets
const DOUBLE_TAP_MS = 600

type Waiting = { key: string; clientId: string; temporaryId: number; body: string }

type Handlers = {
  // Throws for a refused request, and logs out an expired login
  check: (response: Response) => Response
  onSaved: (saved: SavedSet, temporaryId: number) => void
  // The set that failed, and every set tapped after it
  onFailed: (error: Error, temporaryIds: number[]) => void
}

const postSet = (body: string, keepalive = false) =>
  apiFetch("/sets", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive })

// Sends new sets to the server one at a time, in the order they were tapped, so the button never
// has to wait. The order matters: the server decides which set is a record by what came before it
export function useSetQueue() {
  // Tapped and not yet answered, oldest first
  const waiting = useRef<Waiting[]>([])
  // Done when everything tapped so far was answered
  const line = useRef<Promise<void>>(Promise.resolve())
  // The ids of sets that failed. A lost answer may hide a saved set, so tapping the same
  // numbers again reuses the id, and the server returns that set instead of saving another
  const failedIds = useRef(new Map<string, string[]>())
  const lastTap = useRef({ key: "", at: 0 })

  // Returns the temporary id for the row on the screen, or null for a double tap
  const add = useCallback((workoutId: number, set: NewSet, { check, onSaved, onFailed }: Handlers) => {
    const key = `${workoutId}|${set.exercise_id}|${set.weight_kg}|${set.reps}`
    const now = Date.now()
    if (key === lastTap.current.key && now - lastTap.current.at < DOUBLE_TAP_MS) return null
    lastTap.current = { key, at: now }
    const clientId = failedIds.current.get(key)?.shift() ?? newClientId()
    // Negative: not saved yet (real ids are positive)
    const item = { key, clientId, temporaryId: -now, body: JSON.stringify({ ...set, client_id: clientId }) }
    waiting.current.push(item)

    line.current = line.current.then(async () => {
      // Dropped by an earlier failure or by logging out
      if (!waiting.current.includes(item)) return
      try {
        const saved = await postSet(item.body).then(check).then((response) => response.json())
        if (!waiting.current.includes(item)) return
        waiting.current = waiting.current.filter((other) => other !== item)
        onSaved(saved, item.temporaryId)
      } catch (error) {
        if (!waiting.current.includes(item)) return
        const dropped = waiting.current.splice(0)
        for (const one of dropped) {
          failedIds.current.set(one.key, [...(failedIds.current.get(one.key) ?? []), one.clientId])
        }
        lastTap.current = { key: "", at: 0 }
        onFailed(error as Error, dropped.map((one) => one.temporaryId))
      }
    })
    return item.temporaryId
  }, [])

  // For whatever must come after the sets, like ending the workout
  const idle = useCallback(() => line.current, [])

  const clear = useCallback(() => {
    waiting.current = []
    failedIds.current.clear()
    line.current = Promise.resolve()
  }, [])

  // The page is closing: send what is left. keepalive lets the requests outlive the page,
  // and a set that was already on its way is not saved twice, thanks to its id
  useEffect(() => {
    const sendAll = () => waiting.current.forEach((item) => postSet(item.body, true).catch(() => {}))
    window.addEventListener("pagehide", sendAll)
    return () => window.removeEventListener("pagehide", sendAll)
  }, [])

  return { add, idle, clear }
}
