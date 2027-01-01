// The shapes the server sends, shared by the screen and its parts

export type WorkoutSet = {
  id: number
  exercise_id: number
  weight_kg: number
  reps: number
  workout_id: number
  // When the server saved it (UTC)
  created_at: string
  // The server marks a set that beat every earlier set of the same exercise
  is_record: boolean
  // A warm-up counts for nothing: not for records, the volume or the plan
  warmup: boolean
  // Went for as many reps as possible. Not sent by the server from before it
  record_try?: boolean
  // The id the browser made for this tap, null for old sets
  client_id?: string | null
}

// The same values the server accepts. Nothing marked means a normal day
export type Readiness = "tired" | "sick"
// An injury is not here: it is marked by area, in the injury strip
export const READINESS_OPTIONS: Readiness[] = ["tired", "sick"]
// The one a coach should notice first comes first. A day with two marks shows the first one found here
export const READINESS_BY_SEVERITY: Readiness[] = ["sick", "tired"]

// Where it can hurt: the same values the server accepts
export type BodyArea = "neck" | "shoulder" | "elbow" | "wrist" | "upper_back" | "lower_back" | "hip" | "knee" | "ankle"
export const BODY_AREAS: BodyArea[] = ["neck", "shoulder", "elbow", "wrist", "upper_back", "lower_back", "hip", "knee", "ankle"]

// Something that still hurts. The server sends only open ones
export type Injury = {
  id: number
  area: BodyArea
  started_at: string
}

// GET /sets/ready: what can go up, after the trainee did all the reps
export type Ready = {
  weight_kg: number
  reps: number
  target_reps: number
  reason: "above" | "streak" | "effort" | "top"
  options: ("reps" | "weight")[]
}

// The most reps ever with the weight that is used now
export type RepRecord = { weight_kg: number; reps: number }

export type Workout = {
  id: number
  // Times as the server sends them: text in UTC, e.g. "2026-12-04T12:00:00Z"
  started_at: string
  // null while the workout is still going
  ended_at: string | null
  // null means a normal day
  readiness: Readiness | null
  // The day of a plan it follows. null when it follows none
  program_day_id: number | null
  // Positions of exercises in that day that were marked as done by hand
  marked_done: number[]
}

// The logged-in person, as the server describes them (never the password hash)
export type User = {
  id: number
  email: string
  role: string
  // A coach's code for trainees to enter. null for trainees, and until a coach makes one
  coach_code: string | null
}

// A request or a link between a coach and a trainee. The email is the other person's
export type CoachLink = {
  id: number
  trainee_id: number
  email: string
  created_at: string
  // null while the coach hasn't accepted yet. Until then the three below are empty
  accepted_at: string | null
  // null while the trainee does not share their goal and weight
  goals_shared_at: string | null
  last_workout_at: string | null
  // Where it hurts now, oldest first
  injuries: BodyArea[]
  // When each workout of the last seven days started
  recent_workouts: string[]
}

// One row in the coach's list of a trainee's workouts
export type TraineeWorkout = {
  id: number
  started_at: string
  // null while the workout is still going
  ended_at: string | null
  readiness: Readiness | null
  set_count: number
  // Weight times reps, over all the sets
  volume_kg: number
}

// A set as the coach sees it
export type TraineeSet = {
  id: number
  exercise_id: number
  weight_kg: number
  reps: number
  created_at: string
  is_record: boolean
  // A warm-up counts for nothing: not for records, the volume or the plan
  warmup: boolean
  // Went for as many reps as possible. Not sent by the server from before it
  record_try?: boolean
}

// An exercise of a workout that was done instead of the one in the plan
export type SwapDone = { exercise_id: number; instead_of: number }

// What to eat in a day. When needs isn't empty, everything else is
export type WeightGoalKind = "bulk" | "cut" | "maintain"

// GET /nutrition/calorie-check. Rates are shares of body weight per week
export type CalorieCheck = {
  status: "off" | "waiting" | "on_track" | "proposal"
  days_left: number
  weighings_left: number
  food_days_left: number
  change_kcal: number
  new_kcal: number | null
  limit: "lowest" | "highest" | null
  since: string | null
  weights: [string, number][]
  rate: number | null
  wanted_rate: [number, number] | null
  eaten_kcal: number | null
  can_undo: boolean
  female: boolean
}

export type NutritionTargets = {
  needs: ("birth_year" | "height_cm" | "weight_kg")[]
  goal: WeightGoalKind | null
  // Why the goal isn't the one in the profile, or why kcal isn't what the goal gives
  reason: "minor" | "underweight" | "lowest" | null
  kcal: number | null
  burned_kcal: number | null
  protein_g: number | null
  carbs_g: number | null
  // Left empty in the profile, so something usual was used instead
  guessed: ("sex" | "activity")[]
}

// An exercise as the list shows it. The long fields (steps, secondary muscles) come with the details screen
export type Exercise = {
  id: number
  name: string
  // null until it's translated
  name_he: string | null
  // What people call it in the gym, in Hebrew letters. Empty for most exercises, and missing in a list the browser saved before this existed
  aliases_he?: string[]
  primary_muscle: string
  category: string
  // null for stretches and moves that need nothing
  equipment: string | null
  image_start: string | null
  image_end: string | null
}

// One exercise in a plan. weight_kg is null when the plan leaves the weight to the trainee
export type ProgramExercise = {
  exercise_id: number
  sets: number
  reps: number
  // The top of a rep range like 6-10, where reps is the bottom. Missing or null is a single number
  reps_max?: number | null
  weight_kg: number | null
  note: string | null
  // What the trainee does instead while an injury lasts. Missing in a plan that is being built
  swap_exercise_id?: number | null
}

// What one workout did instead of the exercise in this place of the day, from 0
export type PlaceSwap = { position: number; exercise_id: number }

export type ProgramDay = {
  // Both are missing in a plan that is being built
  id?: number
  // The last workout that followed this day. null when there was none. No swaps while the server is still the version before them
  last?: { workout_id: number; started_at: string; done: number; swaps?: PlaceSwap[] } | null
  name: string
  exercises: ProgramExercise[]
}

// A plan as the server sends it. by_coach is false for a plan the trainee built for themself
export type Program = {
  id: number
  name: string
  created_at: string
  by_coach: boolean
  days: ProgramDay[]
}

// An exercise that loads an injured area. With caution it may still be added, without it the server refuses
export type InjuryMark = {
  exercise_id: number
  areas: BodyArea[]
  caution: boolean
}

// An exercise that hurt an area that is still injured, for the coach
export type PainReport = {
  exercise_id: number
  area: BodyArea
  times: number
  last_at: string
}

// What to do instead. caution: still loads the area, only more gently
export type Alternative = {
  exercise_id: number
  caution: boolean
  other_muscle: boolean
}

// A ready made program. The keys are translated on the screen
export type ProgramTemplate = {
  key: string
  days: { key: string; exercises: { exercise_id: number; sets: number; reps: number }[] }[]
}

// What the editor sends: the same as a plan, without the fields the server fills in
export type ProgramBody = {
  name: string
  days: ProgramDay[]
}

// The same limits the server checks (schemas/), so the buttons can't build a plan it will refuse
export const PROGRAM_LIMITS = {
  planName: 30,
  dayName: 25,
  days: 7,
  exercisesPerDay: 10,
  sets: 8,
  reps: 150,
  weightKg: 600,
  note: 200,
} as const

// A note from a coach. Both targets are null for a general note
export type CoachNote = {
  id: number
  text: string
  created_at: string
  workout_id: number | null
  exercise_id: number | null
  // null until the trainee taps the note
  read_at: string | null
  workout_started_at: string | null
}

// The exercises of the last workout that load an injured area
export type FeelQuestion = { area: BodyArea; exercise_ids: number[] }
export type PendingFeel = { workout_id: number; questions: FeelQuestion[] }
export type FeelAnswer = { area: BodyArea; exercise_id: number; hurt: boolean }

export type WeightGoal = {
  start_kg: number | null
  target_kg: number
  // When it was first reached: by a set, or by the average weight of a week
  achieved_at: string | null
}
// best_kg: the heaviest set so far. null if the exercise was never done
export type StrengthGoal = WeightGoal & { exercise_id: number; best_kg: number | null }
export type SavedGoals = { weight: WeightGoal | null; strength: StrengthGoal[] }

// A set on the progress graph. height is where it is drawn, not a number of kg
export type ProgressSet = { weight_kg: number; reps: number; height: number }
// The best set of one workout, and what the line shows at that moment
export type ProgressPoint = ProgressSet & { when: string; easy_day: boolean; record: { weight_kg: number; reps: number } | null; line: ProgressSet }
export type ProgressInjury = { area: BodyArea; started_at: string; resolved_at: string | null }
export type ExerciseProgress = { kind: "weight" | "reps"; points: ProgressPoint[]; injuries: ProgressInjury[] }


// One exercise in the progress list. "line" is the small line: its last 3 months
export type ProgressRow = {
  exercise_id: number
  kind: "weight" | "reps"
  workouts: number
  last_done: string
  last: ProgressSet
  trend: "up" | "same" | "down" | null
  line: { when: string; height: number }[]
}
// The coach's row also says which injured areas the exercise loads
export type TraineeProgressRow = ProgressRow & { hurting_areas: BodyArea[] }

export type FoodUnitName = "gram" | "unit" | "slice" | "tub" | "cup" | "tbsp" | "tsp"
export type FoodUnit = { unit: FoodUnitName; grams: number }

// What is in 100 grams. null means that the source doesn't say, which is not the same as 0
export type FoodValues = {
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  saturated_fat_g: number | null
  sugars_g: number | null
  fiber_g: number | null
  sodium_mg: number | null
}

// A food from the list that comes with the app
export type Food = FoodValues & {
  key: string
  name_he: string
  name_en: string
  group: string
  aliases_he: string[]
  // Besides grams, which always work
  units: FoodUnit[]
  // What is often eaten with it, until the user has a habit of their own
  goes_with?: { key: string; amount: number; unit: FoodUnitName }[]
  // The name of the picture file, or null for a product that the user typed in
  picture: string | null
  // Only on a product that the user typed in
  own_id?: number
  // Only on a product that was saved after a scan
  barcode?: string | null
}

export type UserFood = FoodValues & { id: number; name: string; unit_grams: number | null; barcode: string | null }

// What Open Food Facts says about a barcode. null: it doesn't say
export type BarcodeProduct = { name: string; unit_grams: number | null } & { [field in keyof FoodValues]: number | null }

// Something that was eaten: a food, how much of it, and on which day
export type FoodPortion = FoodValues & {
  name: string
  food_key: string | null
  user_food_id: number | null
  amount: number
  unit: FoodUnitName
  unit_grams: number
}

export type FoodEntry = FoodPortion & {
  id: number
  day: string
  client_id: string | null
}

// What the user usually adds after a food they eat often
export type FoodHabit = { food_key: string | null; user_food_id: number | null; goes_with: FoodEntry[] }

// An entry that the server hasn't confirmed yet
export type UnsentFood = FoodPortion & {
  day: string
  client_id: string
  state: "saving" | "failed"
}

// One week or month of training, as GET /summary sends it
export type Summary = {
  // When each workout started. The browser counts the days from these
  starts: string[]
  exercises: { exercise_id: number; sets: number }[]
  // The best record of each exercise that had one, newest first
  records: { exercise_id: number; weight_kg: number; reps: number }[]
}

// The video analysis around one set: the working sets of the exercise in that workout, and what was
// found the last time the exercise was filmed. reps is null for a set that wasn't filmed
export type AnalysisContext = {
  sets: { set_id: number; reps: string[][] | null; checked: boolean }[]
  previous: string[]
}
