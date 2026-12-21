import { useCallback, useEffect, useState } from 'react'
import type { Alternative, InjuryMark } from './types'

// What the open injuries mean for building a plan.
// traineePath says whose injuries: "" for the user's own, "/trainees/7" when a coach builds the plan
export function useInjuries(request: (path: string) => Promise<Response>, traineePath: string) {
  const [marks, setMarks] = useState<Map<number, InjuryMark>>(new Map())

  // Also returns the fresh list, for whoever can't wait for the next render
  const loadMarks = useCallback(
    () =>
      request(`${traineePath}/programs/injury-marks`)
        .then((response) => response.json())
        .then((list: InjuryMark[]) => {
          const found = new Map(list.map((mark) => [mark.exercise_id, mark]))
          setMarks(found)
          return found
        }),
    [request, traineePath]
  )
  const loadAlternatives = useCallback(
    (exerciseId: number): Promise<Alternative[]> =>
      request(`${traineePath}/exercises/${exerciseId}/alternatives`).then((response) => response.json()),
    [request, traineePath]
  )
  // A failure here shows no marks. The server still refuses, and saving asks for them again
  useEffect(() => {
    loadMarks().catch(() => {})
  }, [loadMarks])

  return { marks, loadMarks, loadAlternatives }
}
