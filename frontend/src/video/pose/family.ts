// Which technique rules fit an exercise. null: none yet, and then the reps are only counted
import type { Exercise } from '../../shared/types'

export type Family = "squat" | "curl" | "press" | "hinge"

export function familyOf({ name, primary_muscle }: Pick<Exercise, "name" | "primary_muscle">): Family | null {
  const has = (words: RegExp) => words.test(name)
  // A box or a bench decides the depth, and on one leg it is another movement
  if (has(/squat/i)) return has(/box|bench|chair|split|pistol|jump|jerk|one.?leg|single|kneeling|get.?up|hack|lying/i) ? null : "squat"
  // Only with almost straight legs: in a regular deadlift the knees are meant to bend
  if (has(/romanian|stiff.?leg|good morning/i)) return has(/seated|one.?leg/i) ? null : "hinge"
  if (has(/curl/i)) return primary_muscle === "biceps" ? "curl" : null
  // Push presses are helped by the legs, and are another movement
  if (has(/press/i) && !has(/leg press|push press|clean|jerk|calf/i)) {
    return ["chest", "shoulders", "triceps"].includes(primary_muscle) ? "press" : null
  }
  return null
}

export const STRENGTH = ["strength", "powerlifting", "olympic weightlifting", "strongman"]
