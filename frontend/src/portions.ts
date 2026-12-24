import type { Food, FoodPortion, FoodUnit, FoodUnitName } from './types'

type Eaten = "kcal" | "protein_g" | "carbs_g"

// The values are for 100 grams, so this is what the eaten amount really has
export function eaten(portion: FoodPortion, field: Eaten) {
  return (portion[field] * portion.amount * portion.unit_grams) / 100
}

export function total(portions: FoodPortion[], field: Eaten) {
  return portions.reduce((sum, portion) => sum + eaten(portion, field), 0)
}

// The same limit as the server (food.py), in grams
export const MOST_GRAMS = 5000

export const GRAM: FoodUnit = { unit: "gram", grams: 1 }

// The units to choose from. An entry whose food is not in the list keeps the unit it was saved with
export function unitsOf(portion: FoodPortion, food: Food | undefined): FoodUnit[] {
  const units = [GRAM, ...(food?.units ?? [])]
  return units.some(({ unit }) => unit === portion.unit) ? units : [...units, { unit: portion.unit, grams: portion.unit_grams }]
}

// About the same weight in another unit: 1 cup of 160 grams becomes 160 grams, and back
export function convert(amount: number, from: FoodUnit, to: FoodUnit) {
  const grams = amount * from.grams
  return to.unit === "gram" ? Math.round(grams) : Math.max(0.5, Math.round((grams / to.grams) * 2) / 2)
}

// What the amount screen starts from: one of what is counted, a spoon of oil or honey and not 100 grams of it
export function firstPortion(food: Food): FoodPortion {
  const spooned = food.group === "nuts_oils" || food.group === "other" || food.fat_g > 50
  const order: FoodUnitName[] = spooned ? ["unit", "slice", "tbsp", "cup"] : ["unit", "slice", "tub"]
  const start = order
    .map((name) => food.units.find(({ unit }) => unit === name))
    // Nobody eats one almond, or a cup of them
    .find((unit) => unit !== undefined && unit.grams >= 5 && !(food.group === "nuts_oils" && unit.unit === "cup"))
  return {
    ...food,
    name: food.name_he,
    food_key: food.key,
    user_food_id: null,
    amount: start ? 1 : spooned ? 30 : 100,
    unit: start?.unit ?? "gram",
    unit_grams: start?.grams ?? 1,
  }
}
