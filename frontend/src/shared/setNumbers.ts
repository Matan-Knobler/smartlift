import { needsWeight } from './needsWeight'
import type { Exercise } from './types'

// The most the server accepts for one set (schemas.py). The steppers stop here, and typing past it shows a hint
export const MAX_WEIGHT_KG = 600
export const MAX_REPS = 100

// What is still missing in the typed weight and reps, as a translation key. null when they can be sent.
// The same limits as the server, so a typed 700 is explained here and not as a vague error
export function missingInSet(weight: string, reps: string, exercise: Exercise | undefined) {
  const count = Number(reps)
  if (!Number.isInteger(count) || count < 1 || count > MAX_REPS) return "hintReps"
  // A barbell with no weight typed: once it was saved as 0 kg with one tap.
  // Weight may stay empty only in an exercise that is done without one
  if (weight === "" && exercise !== undefined && needsWeight(exercise)) return "hintWeightMissing"
  if (!(Number(weight) >= 0 && Number(weight) <= MAX_WEIGHT_KG)) return "hintWeight"
  return null
}
