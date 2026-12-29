import type { Alternative, InjuryMark, ProgramBody } from '../shared/types'

// A swapped exercise: what was there, and what took its place. to is null when nothing safe was found
export type Swap = { from: number; to: number | null }

// The same plan with every blocked exercise replaced by its first alternative that the day doesn't have yet.
// Only for the same muscle: nobody chose it, so a row must not quietly turn into a curl
export async function swapBlocked(
  body: ProgramBody,
  marks: Map<number, InjuryMark>,
  loadAlternatives: (exerciseId: number) => Promise<Alternative[]>
) {
  const isBlocked = (id: number) => marks.get(id)?.caution === false
  const blocked = [...new Set(body.days.flatMap((day) => day.exercises.map((item) => item.exercise_id)).filter(isBlocked))]
  // Asked once per exercise, however many days have it
  const options = new Map(await Promise.all(blocked.map(async (id) => [id, await loadAlternatives(id)] as const)))
  const swaps: Swap[] = []
  const days = body.days.map((day) => {
    const used = new Set(day.exercises.map((item) => item.exercise_id))
    const exercises = day.exercises.flatMap((item) => {
      if (!isBlocked(item.exercise_id)) return [item]
      const found = options.get(item.exercise_id)?.find((option) => !option.other_muscle && !used.has(option.exercise_id))
      swaps.push({ from: item.exercise_id, to: found?.exercise_id ?? null })
      if (found === undefined) return []
      used.add(found.exercise_id)
      return [{ ...item, exercise_id: found.exercise_id }]
    })
    return { ...day, exercises }
  })
  // The server refuses a day with no exercises
  return { body: { ...body, days: days.filter((day) => day.exercises.length > 0) }, swaps }
}
