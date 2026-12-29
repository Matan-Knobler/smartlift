import { useCallback, useEffect, useState } from 'react'
import type { Alternative, InjuryMark } from '../shared/types'

const NO_MARKS: Map<number, InjuryMark> = new Map()

// What the open injuries mean for building a plan and for the running workout.
// traineePath says whose injuries: "" for the user's own, "/trainees/7" when a coach builds the plan,
// null when nobody is logged in
export function useInjuries(request: (path: string) => Promise<Response>, traineePath: string | null) {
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
    if (traineePath !== null) loadMarks().catch(() => {})
  }, [traineePath, loadMarks])

  // After logging out, the marks of the last user mean nothing
  return { marks: traineePath === null ? NO_MARKS : marks, loadMarks, loadAlternatives }
}
