import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch } from '../shared/api'
import type { WorkoutSet } from '../shared/types'

// How long Undo is offered, after deleting a set or ending a workout
export const UNDO_MS = 5000

// Deleting a set with Undo: which set is waiting, which sets are hidden, and a delete that failed.
// The server call itself is the caller's (see deleteSet.ts), given to start() as `commit`
export function useSetDelete(pathname: string) {
  // The set waiting to be deleted. Kept for a few seconds so the delete can be undone
  const [pending, setPending] = useState<WorkoutSet | null>(null)
  // For the day screen, which reads its own data: the sets sent to be deleted
  const [deletedIds, setDeletedIds] = useState<number[]>([])
  // Sets that must not show or fill anything: deleted, or waiting for Undo. The server may still have them
  const hiddenIds = useMemo(() => pending ? [...deletedIds, pending.id] : deletedIds, [deletedIds, pending])
  // A delete that failed, and the page it failed on: the message is gone on the next screen
  const [problem, setProblem] = useState<{ key: string; path: string } | null>(null)
  // A ref, not state: the timer id is never shown, so changing it shouldn't redraw the screen
  const timer = useRef<number | null>(null)
  const shownPath = useRef("")

  if (problem !== null && problem.path !== pathname) setProblem(null)
  useEffect(() => { shownPath.current = pathname }, [pathname])

  // Stops the Undo countdown without deleting anything
  const cancelTimer = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }, [])
  const clearPending = useCallback(() => setPending(null), [])

  function start(set: WorkoutSet, commit: (set: WorkoutSet) => void) {
    // Only one delete waits at a time, so a new delete finishes the previous one right away
    if (timer.current !== null && pending !== null) {
      cancelTimer()
      commit(pending)
    }
    setPending(set)
    // Wait before deleting for real, so there is time to undo.
    // The id is saved so undo can cancel the timer
    timer.current = setTimeout(() => {
      commit(set)
      setPending(null)
      timer.current = null
    }, UNDO_MS)
  }

  function undo() {
    cancelTimer()
    setPending(null)
  }

  // Closing the tab or locking the phone inside the 5 seconds would lose the delete (the timer dies with
  // the page), and the set would come back. keepalive lets the browser finish the request after the page is gone
  useEffect(() => {
    if (pending === null) {
      return
    }
    const sendDelete = () => {
      apiFetch(`/sets/${pending.id}`, { method: "DELETE", keepalive: true }).catch(() => {})
    }
    window.addEventListener("pagehide", sendDelete)
    return () => window.removeEventListener("pagehide", sendDelete)
  }, [pending])

  const hide = useCallback((id: number) => setDeletedIds((ids) => [...ids, id]), [])
  const unhide = useCallback((id: number) => setDeletedIds((ids) => ids.filter((one) => one !== id)), [])

  const fail = useCallback((key: string) => setProblem({ key, path: shownPath.current }), [])
  const clearProblem = useCallback(() => setProblem(null), [])
  const backOnline = useCallback(() => setProblem((current) => current && { ...current, key: "backOnline" }), [])

  // For logout. The hidden ids stay, as they always did
  const reset = useCallback(() => {
    cancelTimer()
    setPending(null)
    setProblem(null)
  }, [cancelTimer])

  return {
    pending, hiddenIds, problemKey: problem?.path === pathname ? problem.key : null,
    start, undo, cancelTimer, clearPending, hide, unhide, fail, clearProblem, backOnline, reset,
  }
}
