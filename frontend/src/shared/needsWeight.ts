import type { Exercise } from './types'

// Done with the body alone, or with something that has no weight in kg
const NO_WEIGHT = new Set(["body only", "bands", "foam roll", "exercise ball"])

// Whether an empty weight means it was forgotten. Everywhere else it means bodyweight, which is saved as 0.
// Anything unfamiliar needs a number: typing 0 is one tap, and a wrong 0 kg stays in the history
export function needsWeight(exercise: Exercise) {
  if (exercise.category === "stretching" || exercise.category === "cardio") return false
  return exercise.equipment !== null && !NO_WEIGHT.has(exercise.equipment)
}
