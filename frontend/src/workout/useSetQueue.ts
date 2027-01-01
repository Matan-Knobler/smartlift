import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch, newClientId } from '../shared/api'
import { readStored, writeStored } from '../shared/storage'
import type { WorkoutSet } from '../shared/types'

// What only the answer to a new set says: what it achieved
export type SavedSet = WorkoutSet & { goal_reached?: boolean; rep_record?: boolean }

export type NewSet = { exercise_id: number; weight_kg: number; reps: number; record_try?: true }

// Two taps with the same numbers closer than this are one finger slipping, not two sets
const DOUBLE_TAP_MS = 600

// What is known about a set that was tapped and not yet saved. Also kept in the phone's storage,
// so it isn't lost when the app is closed before it could be sent
export type UnsentSet = {
  // Negative, unlike real ids: minus the time of the tap
  temporaryId: number
  workoutId: number
  clientId: string
  set: NewSet
}

type Handlers = {
  // Throws for a refused request, and logs out an expired login
  check: (response: Response) => Response
  // late: it wasn't sent when it was done
  onSaved: (saved: SavedSet, sent: UnsentSet & { late: boolean }) => void
  // The server said no to this set, so sending it again won't help
  onRefused: (error: Error, temporaryId: number) => void
}

type Waiting = UnsentSet & { late: boolean; handlers: Handlers }

// A 4xx answer. No answer at all, or a fault on the server, may pass by itself
const isRefusal = (error: Error) => /^4\d\d$/.test(error.message)

// A list for each user, so on a shared phone one never sends the sets of another
const storageKey = (userId: number) => `unsentSets:${userId}`

function readUnsent(userId: number): UnsentSet[] {
  try {
    const stored: unknown = JSON.parse(readStored(storageKey(userId)) ?? "[]")
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

// Read and written back, not replaced with what this page knows: another tab may have sets of its own
function changeStored(userId: number | null, change: (stored: UnsentSet[]) => UnsentSet[]) {
  if (userId === null) return
  const changed = change(readUnsent(userId))
  writeStored(storageKey(userId), changed.length > 0 ? JSON.stringify(changed) : null)
}

export const forgetUnsentSets = (userId: number) => writeStored(storageKey(userId), null)

// A late set says which workout it belongs to and how old it is. One sent right away doesn't need to:
// the server puts it in the running workout, at the time it arrives
const postSet = ({ set, clientId, workoutId, temporaryId, late }: Waiting, keepalive = false) =>
  apiFetch("/sets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...set,
      client_id: clientId,
      ...(late && { workout_id: workoutId, seconds_ago: Math.max(0, Math.round((Date.now() + temporaryId) / 1000)) }),
    }),
    keepalive,
  })

// Sends new sets to the server one at a time, in the order they were tapped, so the button never
// has to wait. The order matters: the server decides which set is a record by what came before it.
// A set that couldn't be sent stays in the queue. Its client_id goes with it every time, so a set
// that was saved with only the answer lost is not saved twice
export function useSetQueue() {
  // Tapped and not yet saved, oldest first
  const waiting = useRef<Waiting[]>([])
  // Done when every attempt asked for so far is over
  const line = useRef<Promise<void>>(Promise.resolve())
  // Why the last attempt stopped, and how many attempts have stopped that way
  const failure = useRef<{ error: Error; count: number }>({ error: new Error(), count: 0 })
  // Goes up on logout, so a late answer never touches the next user's sets
  const session = useRef(0)
  // Whose stored sets are in the queue
  const owner = useRef<number | null>(null)
  const lastTap = useRef({ key: "", at: 0 })
  // For the screen: what is still waiting since an attempt failed, and whether it is being sent now
  const [unsent, setUnsent] = useState<UnsentSet[]>([])
  const [sending, setSending] = useState(false)

  // Takes a set out of the queue, out of the storage and off the screen
  const drop = useCallback((temporaryId: number) => {
    waiting.current = waiting.current.filter((item) => item.temporaryId !== temporaryId)
    changeStored(owner.current, (stored) => stored.filter((item) => item.temporaryId !== temporaryId))
    setUnsent((current) => current.filter((item) => item.temporaryId !== temporaryId))
  }, [])

  // Sends what is waiting, until the queue is empty or the server can't be reached
  const send = useCallback(() => {
    const mine = session.current
    const failuresBefore = failure.current.count
    line.current = line.current.then(async () => {
      // An attempt that failed while this one waited its turn speaks for this one too
      if (session.current !== mine || failure.current.count !== failuresBefore) return
      setSending(true)
      while (waiting.current.length > 0) {
        const item = waiting.current[0]
        try {
          const saved = await postSet(item).then(item.handlers.check).then((response) => response.json())
          // Logged out, or deleted by the user while it was on its way
          if (session.current !== mine) return
          if (!waiting.current.includes(item)) continue
          drop(item.temporaryId)
          item.handlers.onSaved(saved, item)
        } catch (error) {
          if (session.current !== mine) return
          if (!waiting.current.includes(item)) continue
          if (isRefusal(error as Error)) {
            drop(item.temporaryId)
            item.handlers.onRefused(error as Error, item.temporaryId)
            continue
          }
          failure.current = { error: error as Error, count: failure.current.count + 1 }
          for (const one of waiting.current) one.late = true
          setUnsent([...waiting.current])
          break
        }
      }
      setSending(false)
    })
  }, [drop])

  // Returns the temporary id for the row on the screen, or null for a double tap
  const add = useCallback((workoutId: number, set: NewSet, handlers: Handlers) => {
    const key = `${workoutId}|${set.exercise_id}|${set.weight_kg}|${set.reps}`
    const now = Date.now()
    if (key === lastTap.current.key && now - lastTap.current.at < DOUBLE_TAP_MS) return null
    lastTap.current = { key, at: now }
    const item = { temporaryId: -now, workoutId, clientId: newClientId(), set }
    // Behind sets that couldn't be sent, it will be late too
    const late = waiting.current[0]?.late ?? false
    waiting.current.push({ ...item, late, handlers })
    changeStored(owner.current, (stored) => [...stored, item])
    // While others are already on the screen as unsent, this one joins them
    setUnsent((current) => (current.length > 0 ? [...current, item] : current))
    send()
    return item.temporaryId
  }, [send])

  // Once after logging in: sends what an earlier visit on this phone couldn't
  const restore = useCallback((userId: number, handlers: Handlers) => {
    if (owner.current === userId) return
    owner.current = userId
    const stored = readUnsent(userId)
    if (stored.length === 0) return
    waiting.current.unshift(...stored.map((item) => ({ ...item, late: true, handlers })))
    send()
  }, [send])

  // For whatever must come after the sets, like ending the workout. Tries once more, and fails
  // if some set still can't be sent, so nothing is ended or logged out over an unsaved set
  const idle = useCallback(() => {
    if (waiting.current.length > 0) send()
    return line.current.then(() => {
      if (waiting.current.length > 0) throw failure.current.error
    })
  }, [send])

  // Logged out. The storage stays: after an expired login the same user logs in again and the sets are sent
  const clear = useCallback(() => {
    session.current++
    owner.current = null
    waiting.current = []
    line.current = Promise.resolve()
    setUnsent([])
    setSending(false)
  }, [])

  // The page is closing: send what is left. keepalive lets the requests outlive the page,
  // and a set that was already on its way is not saved twice, thanks to its id
  useEffect(() => {
    const sendAll = () => waiting.current.forEach((item) => postSet(item, true).catch(() => {}))
    window.addEventListener("pagehide", sendAll)
    return () => window.removeEventListener("pagehide", sendAll)
  }, [])

  return { add, restore, idle, clear, unsent, sending, retry: send, discard: drop }
}
