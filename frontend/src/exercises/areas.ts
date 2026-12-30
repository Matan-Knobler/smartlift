// The body areas the exercise picker groups exercises by
import type { Exercise } from '../shared/types'

export type Area = {
  // Also the translation key, e.g. "area_chest"
  key: string
  muscles?: string[]
  categories?: string[]
  // Muscle areas get a photo card. Stretching and cardio don't, so they show as smaller buttons
  hasCard?: boolean
  // The biggest area gets a full-width card
  wide?: boolean
}

// Not strength work, so these get their own areas instead of showing up under a muscle
const OWN_AREA_CATEGORIES = ["stretching", "cardio", "plyometrics"]

export const AREAS: Area[] = [
  {
    key: "legs",
    muscles: ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"],
    hasCard: true,
    wide: true,
  },
  { key: "chest", muscles: ["chest"], hasCard: true },
  {
    key: "back",
    muscles: ["lats", "middle back", "lower back", "traps"],
    hasCard: true,
  },
  {
    key: "shoulders",
    muscles: ["shoulders", "neck"],
    hasCard: true,
  },
  { key: "core", muscles: ["abdominals"], hasCard: true },
  {
    key: "frontArm",
    muscles: ["biceps", "forearms"],
    hasCard: true,
  },
  { key: "rearArm", muscles: ["triceps"], hasCard: true },
  { key: "stretching", categories: ["stretching"] },
  { key: "cardio", categories: ["cardio", "plyometrics"] },
]

export function inArea(exercise: Exercise, area: Area) {
  if (area.categories) {
    return area.categories.includes(exercise.category)
  }
  // A back stretch belongs under stretching, not under back
  return (
    area.muscles!.includes(exercise.primary_muscle) &&
    !OWN_AREA_CATEGORIES.includes(exercise.category)
  )
}
