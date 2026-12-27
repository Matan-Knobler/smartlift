import { useEffect, useState } from 'react'

// The exercises done last, for the picker. Asked again when `question` changes; null asks nothing.
// null while the answer is on its way, so the picker can keep their place and nothing jumps under a finger
export function useRecentExercises(
  request: (path: string, options?: RequestInit) => Promise<Response>,
  question: string | null,
): number[] | null {
  const [answer, setAnswer] = useState<{ question: string; ids: number[] } | null>(null)

  useEffect(() => {
    if (question === null) return
    let current = true
    request("/exercises/recent")
      .then((response) => response.json())
      .then((ids: number[]) => { if (current) setAnswer({ question, ids }) })
      // A shortcut only: without it the picker works as always
      .catch(() => { if (current) setAnswer({ question, ids: [] }) })
    return () => { current = false }
  }, [request, question])

  return answer !== null && answer.question === question ? answer.ids : null
}
