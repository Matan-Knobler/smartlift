// Exercises people look for first, in the order they should show in a list nobody has searched.
// Names are the English ones of the library. A name that isn't in the library is simply never found
export const POPULAR_EXERCISES = [
  "Barbell Squat",
  "Front Barbell Squat",
  "Goblet Squat",
  "Leg Press",
  "Leg Extensions",
  "Lying Leg Curls",
  "Barbell Lunge",
  "Dumbbell Lunges",
  "Romanian Deadlift",
  "Barbell Deadlift",
  "Barbell Hip Thrust",
  "Standing Calf Raises",
  "Barbell Bench Press - Medium Grip",
  "Barbell Incline Bench Press - Medium Grip",
  "Dumbbell Bench Press",
  "Incline Dumbbell Press",
  "Dumbbell Flyes",
  "Cable Crossover",
  "Pushups",
  "Dips - Chest Version",
  "Wide-Grip Lat Pulldown",
  "Bent Over Barbell Row",
  "One-Arm Dumbbell Row",
  "Pullups",
  "Chin-Up",
  "Face Pull",
  "Standing Military Press",
  "Dumbbell Shoulder Press",
  "Side Lateral Raise",
  "Arnold Dumbbell Press",
  "Barbell Curl",
  "Hammer Curls",
  "Preacher Curl",
  "Dumbbell Alternate Bicep Curl",
  "Triceps Pushdown",
  "Cable Rope Overhead Triceps Extension",
  "EZ-Bar Skullcrusher",
  "Crunches",
  "Plank",
  "Hanging Leg Raise",
  "Cable Crunch",
  "Ab Roller",
  "Seated Cable Rows",
  "Butterfly",
  "Hyperextensions (Back Extensions)",
  "Machine Shoulder (Military) Press",
  "Close-Grip Barbell Bench Press",
]

// Place in the list above. Exercises that aren't on it go after all that are, so a big number is enough
const RANK = new Map(POPULAR_EXERCISES.map((name, index) => [name, index]))

export function popularRank(name: string): number {
  return RANK.get(name) ?? POPULAR_EXERCISES.length
}
