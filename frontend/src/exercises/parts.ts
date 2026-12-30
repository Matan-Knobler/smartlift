// Chest and back are long lists, so inside them the picker can show one part at a time
import type { Exercise } from '../shared/types'

export type Part = {
  // Also the translation key, e.g. "part_upperChest" and "partHint_upperChest"
  key: string
  has: (exercise: Exercise) => boolean
}

// The library only says "chest", so all three parts are listed by their English names. A new chest
// exercise must be added to one of them, and e2e/body-parts.spec.ts fails until it is. The angle decides, not the name: push-ups with the hands raised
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

const MIDDLE_CHEST = new Set([
  "Alternating Floor Press",
  "Around The Worlds",
  "Barbell Bench Press - Medium Grip",
  "Barbell Guillotine Bench Press",
  "Bench Press - With Bands",
  "Bent-Arm Dumbbell Pullover",
  "Bodyweight Flyes",
  "Butterfly",
  "Cable Chest Press",
  "Cable Crossover",
  "Cable Iron Cross",
  "Chain Press",
  "Clock Push-Up",
  "Cross Over - With Bands",
  "Dumbbell Bench Press",
  "Dumbbell Bench Press with Neutral Grip",
  "Dumbbell Flyes",
  "Extended Range One-Arm Kettlebell Floor Press",
  "Flat Bench Cable Flyes",
  "Forward Drag with Press",
  "Front Raise And Pullover",
  "Isometric Wipers",
  "Leg-Over Floor Press",
  "Leverage Chest Press",
  "Machine Bench Press",
  "Neck Press",
  "One Arm Dumbbell Bench Press",
  "One-Arm Flat Bench Dumbbell Flye",
  "One-Arm Kettlebell Floor Press",
  "Plyo Kettlebell Pushups",
  "Push Up to Side Plank",
  "Push-Up Wide",
  "Pushups",
  "Pushups (Close and Wide Hand Positions)",
  "Single-Arm Cable Crossover",
  "Single-Arm Push-Up",
  "Smith Machine Bench Press",
  "Standing Cable Chest Press",
  "Straight-Arm Dumbbell Pullover",
  "Suspended Push-Up",
  "Svend Press",
  "Wide-Grip Barbell Bench Press",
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
    { key: "middleChest", has: (exercise) => MIDDLE_CHEST.has(exercise.name) },
    { key: "lowerChest", has: (exercise) => LOWER_CHEST.has(exercise.name) },
  ],
  back: [
    { key: "lats", has: (exercise) => exercise.primary_muscle === "lats" },
    { key: "midBack", has: (exercise) => ["middle back", "traps"].includes(exercise.primary_muscle) },
    { key: "lowBack", has: (exercise) => exercise.primary_muscle === "lower back" },
  ],
}
