// The body areas the exercise picker groups exercises by, in one place,
// so the picker and the workout screen's title ("Legs day") always agree
import type { BodyPart } from './BodyIcon'
import type { Exercise } from './ExercisePicker'

export type Area = {
  // Also the translation key, e.g. "area_chest"
  key: string
  muscles?: string[]
  categories?: string[]
  // Muscle areas get a body picture. Stretching and cardio don't, so they show as smaller buttons
  figure?: { view: "front" | "back"; highlight: BodyPart[] }
  // The biggest area gets a full-width card
  wide?: boolean
}

// Not strength work, so these get their own areas instead of showing up under a muscle
const OWN_AREA_CATEGORIES = ["stretching", "cardio", "plyometrics"]

export const AREAS: Area[] = [
  {
    key: "legs",
    muscles: ["quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"],
    figure: { view: "front", highlight: ["legs", "hips"] },
    wide: true,
  },
  { key: "chest", muscles: ["chest"], figure: { view: "front", highlight: ["chest"] } },
  {
    key: "back",
    muscles: ["lats", "middle back", "lower back", "traps"],
    figure: { view: "back", highlight: ["back"] },
  },
  {
    key: "shoulders",
    muscles: ["shoulders", "neck"],
    figure: { view: "front", highlight: ["shoulders"] },
  },
  { key: "core", muscles: ["abdominals"], figure: { view: "front", highlight: ["abs"] } },
  {
    key: "frontArm",
    muscles: ["biceps", "forearms"],
    figure: { view: "front", highlight: ["biceps", "forearms"] },
  },
  { key: "rearArm", muscles: ["triceps"], figure: { view: "back", highlight: ["triceps"] } },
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

// The area an exercise belongs to, e.g. "legs" for a squat. null if none fits
export function areaOf(exercise: Exercise) {
  return AREAS.find((area) => inArea(exercise, area))?.key ?? null
}
