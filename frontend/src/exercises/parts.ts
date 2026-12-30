// Chest and back are long lists, so inside them the picker can show one part at a time
import type { Exercise } from '../shared/types'

export type Part = {
  // Also the translation key, e.g. "part_upperChest" and "partHint_upperChest"
  key: string
  has: (exercise: Exercise) => boolean
}

// The library only says "chest", so these two are listed by their English names. Every other chest
// exercise is middle chest. The angle decides, not the name: push-ups with the hands raised
// ("Incline") work the lower chest, and with the feet raised they work the upper chest
const UPPER_CHEST = new Set([
  "Barbell Incline Bench Press - Medium Grip",
  "Hammer Grip Incline DB Bench Press",
  "Incline Cable Chest Press",
  "Incline Cable Flye",
  "Incline Dumbbell Bench With Palms Facing In",
  "Incline Dumbbell Flyes",
  "Incline Dumbbell Flyes - With A Twist",
  "Incline Dumbbell Press",
  "Leverage Incline Chest Press",
  "Smith Machine Incline Bench Press",
  "Low Cable Crossover",
  "Decline Push-Up",
  "Push-Ups With Feet Elevated",
  "Push-Ups With Feet On An Exercise Ball",
])

const LOWER_CHEST = new Set([
  "Decline Barbell Bench Press",
  "Decline Dumbbell Bench Press",
  "Decline Dumbbell Flyes",
  "Decline Smith Press",
  "Leverage Decline Chest Press",
  "Smith Machine Decline Press",
  "Wide-Grip Decline Barbell Bench Press",
  "Wide-Grip Decline Barbell Pullover",
  "Dips - Chest Version",
  "Incline Push-Up",
  "Incline Push-Up Medium",
  "Incline Push-Up Reverse Grip",
  "Incline Push-Up Wide",
])

// By area key. An area that isn't here has no parts
export const PARTS: Record<string, Part[]> = {
  chest: [
    { key: "upperChest", has: (exercise) => UPPER_CHEST.has(exercise.name) },
    { key: "middleChest", has: (exercise) => !UPPER_CHEST.has(exercise.name) && !LOWER_CHEST.has(exercise.name) },
    { key: "lowerChest", has: (exercise) => LOWER_CHEST.has(exercise.name) },
  ],
  back: [
    { key: "lats", has: (exercise) => exercise.primary_muscle === "lats" },
    { key: "midBack", has: (exercise) => ["middle back", "traps"].includes(exercise.primary_muscle) },
    { key: "lowBack", has: (exercise) => exercise.primary_muscle === "lower back" },
  ],
}
