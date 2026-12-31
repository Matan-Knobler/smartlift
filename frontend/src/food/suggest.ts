import { MEALS, type Meal, type Part } from './meals'
import { firstPortion, GRAM, total } from './portions'
import type { Food, FoodPortion, FoodUnitName } from '../shared/types'

// What is still missing today. kcal is null when there is no calorie target (under 18)
export type Gap = { protein: number; kcal: number | null }

// `produce` are the vegetables or fruit that can join, one at a time
export type Idea = { id: string; portions: FoodPortion[]; produce: FoodPortion[] }

const SMALLEST_SIZE = 0.5
const BIGGEST_SIZE = 1.25
// An idea that closes this much of the missing protein comes before one that doesn't
const GOOD_SHARE = 0.6
// With less than this missing, a whole meal is too much, so one food is offered
const SMALL_PROTEIN = 15
const SMALL_KCAL = 350
// With less than this there is nothing to complete
const LEAST_PROTEIN = 5
const LEAST_KCAL = 100
const EVENING = 16

// Not in the morning, when the whole day is still ahead
export function shouldSuggest({ protein, kcal }: Gap, halfEaten: boolean, hour: number) {
  return protein >= LEAST_PROTEIN && (kcal === null || kcal >= LEAST_KCAL) && (halfEaten || hour >= EVENING)
}

// How much one step of an amount is: nobody weighs 137 grams or cuts a third of a pita
export function stepOf(unit: FoodUnitName) {
  if (unit === "gram") return 10
  return unit === "cup" ? 0.5 : 1
}

function portionOf({ key, amount, unit }: Part, foods: Food[]): FoodPortion | null {
  const food = foods.find((one) => one.key === key)
  const found = food && [GRAM, ...food.units].find((one) => one.unit === unit)
  return found ? { ...firstPortion(food), amount, unit, unit_grams: found.grams } : null
}

// The meal in the size that fits what is missing, or null when even half of it has too many calories
function fit(parts: Part[], offered: Meal["produce"], foods: Food[], gap: Gap): Idea | null {
  const base = parts.map((one) => portionOf(one, foods)).filter((one) => one !== null)
  if (base.length < parts.length) return null

  // Big enough for the protein, within the limits. Going over in protein is fine, going over in calories is not
  const wanted = Math.min(BIGGEST_SIZE, Math.max(SMALLEST_SIZE, gap.protein / total(base, "protein_g")))
  const size = gap.kcal === null ? wanted : Math.min(wanted, gap.kcal / total(base, "kcal"))
  if (size < SMALLEST_SIZE) return null

  // Rounded down, so the calories stay inside what is left
  const portions = base.map((one) => {
    const step = stepOf(one.unit)
    return { ...one, amount: Math.floor((one.amount * size) / step + 1e-9) * step }
  })
  if (portions.some((one) => one.amount === 0)) return null

  // Only what still fits in the calories. They are not resized: nobody eats half a cucumber for the protein
  const left = gap.kcal === null ? Infinity : gap.kcal - total(portions, "kcal")
  const produce = offered
    .map((one) => portionOf(one, foods))
    .filter((one) => one !== null && total([one], "kcal") <= left) as FoodPortion[]
  return { id: parts.map((one) => one.key).join("+"), portions, produce }
}

// The best first, each main food once. `known` are foods the user already eats, and `turn` changes daily
export function suggest(gap: Gap, foods: Food[], known: Set<string>, turn: number): Idea[] {
  const single = gap.protein < SMALL_PROTEIN || (gap.kcal !== null && gap.kcal < SMALL_KCAL)
  const meals = MEALS.flatMap(({ main, sides, produce }) => (
    (single || sides.length === 0 ? [[main]] : sides.map((side) => [main, side])).map((parts) => ({ parts, produce }))
  ))
  const ideas = meals.map(({ parts, produce }) => fit(parts, produce, foods, gap)).filter((idea) => idea !== null)

  // Starting from another place each day, so equal ideas take turns
  const start = turn % Math.max(1, ideas.length)
  const turned = [...ideas.slice(start), ...ideas.slice(0, start)]

  const protein = (idea: Idea) => total(idea.portions, "protein_g")
  const good = (idea: Idea) => protein(idea) >= gap.protein * GOOD_SHARE
  const mine = (idea: Idea) => idea.portions.filter((one) => known.has(one.food_key ?? "")).length
  const sorted = turned.sort((a, b) => (
    Number(good(b)) - Number(good(a)) || (good(a) ? mine(b) - mine(a) : protein(b) - protein(a))
  ))
  return sorted.filter((idea, i) => sorted.findIndex((other) => other.portions[0].food_key === idea.portions[0].food_key) === i)
}
