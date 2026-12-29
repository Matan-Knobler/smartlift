import type { TFunction } from 'i18next'
import type { Exercise } from './types'

export const usesDumbbells = (exercise: Exercise | undefined) => exercise?.equipment === "dumbbell"

// With dumbbells "20 kg" could mean one or both, so the box says which. "One dumbbell" and not "each hand",
// because it is also right when both hands hold a single one
export function weightLabel(t: TFunction, exercise: Exercise | undefined) {
  return t(usesDumbbells(exercise) ? "weightLabelDumbbell" : "weightLabel")
}
