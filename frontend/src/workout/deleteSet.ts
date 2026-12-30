import type { WorkoutSet } from '../shared/types'

// Deletes a set on the server. Resolves when the set is gone, and throws when it is still there
export async function deleteSet(
  set: WorkoutSet,
  request: (path: string, options?: RequestInit) => Promise<Response>,
  getJson: (path: string) => Promise<WorkoutSet[]>,
) {
  try {
    await request(`/sets/${set.id}`, { method: "DELETE" })
  } catch (caught) {
    // The answer can be lost after the server already deleted, so ask before saying it failed.
    // 404 is the same news: it was deleted by an earlier try
    const stillThere = (caught as Error).message !== "404" && await getJson(`/sets?exercise_id=${set.exercise_id}`)
      .then((left) => left.some((one) => one.id === set.id))
      // No answer to this either: better to show a set that may be gone than to hide one that is saved
      .catch(() => true)
    if (stillThere) throw caught
  }
}
