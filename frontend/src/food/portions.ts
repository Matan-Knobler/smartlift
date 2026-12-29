import type { Food, FoodHabit, FoodPortion, FoodUnit, FoodUnitName, UserFood } from '../shared/types'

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

// A product that the user typed in, in the shape of the foods in the list, so the search and the screens treat them alike
export function ownFood({ id, name, unit_grams, ...values }: UserFood): Food {
  return {
    ...values, key: `mine-${id}`, own_id: id, name_he: name, name_en: name, group: "mine", aliases_he: [], picture: null,
    units: unit_grams === null ? [] : [{ unit: "unit", grams: unit_grams }],
  }
}

// A first tap with more than this is a whole package or a family loaf, not what someone ate
const MOST_FIRST_KCAL = 600
// A bigger tub, like cottage cheese, is for the whole family
const MOST_FIRST_TUB = 200

// The same food, whatever the amount
export function foodKey({ food_key, user_food_id }: Pick<FoodPortion, "food_key" | "user_food_id">) {
  return food_key ?? `mine-${user_food_id}`
}

// What to offer after a food was added. The user's own habit, once there is one, and until then the fixed list
export function eatenWith(portion: FoodPortion, foods: Food[], habits: FoodHabit[]): FoodPortion[] {
  const habit = habits.find((one) => foodKey(one) === foodKey(portion))
  if (habit) return habit.goes_with
  const food = foods.find(({ key }) => key === portion.food_key)
  // A list that the browser kept from before this feature has no goes_with
  return (food?.goes_with ?? []).flatMap(({ key, amount, unit }) => {
    const offered = foods.find((other) => other.key === key)
    const found = offered && [GRAM, ...offered.units].find((one) => one.unit === unit)
    return found ? [{ ...firstPortion(offered), amount, unit, unit_grams: found.grams }] : []
  })
}

// What the amount screen starts from: one of what is counted, a spoon of oil or honey and not 100 grams of it
export function firstPortion(food: Food): FoodPortion {
  const spooned = food.group === "nuts_oils" || food.group === "other" || food.fat_g > 50 || /^(שמנת|רסק עגבניות)/.test(food.name_he)
  const spice = food.group === "spices"
  const order: FoodUnitName[] = spice ? ["tsp"] : spooned ? ["unit", "slice", "tbsp", "cup"] : ["unit", "slice", "tub"]
  const start = order
    .map((name) => food.units.find(({ unit }) => unit === name))
    // Nobody eats one almond, or a cup of them
    .find((unit) => unit !== undefined && (unit.grams >= 5 || spice || food.own_id !== undefined) && !(food.group === "nuts_oils" && unit.unit === "cup")
      && !(unit.unit === "tub" && unit.grams > MOST_FIRST_TUB)
      // What the user typed in is theirs to say
      && (food.own_id !== undefined || (food.kcal * unit.grams) / 100 <= MOST_FIRST_KCAL))
  // Without a unit, 100 grams. Of a powder, or something dense like chips or halva, that is too much to start from
  const small = spooned || food.kcal >= 400 || /(^|\s)אבק[הת]/.test(food.name_he)
  return {
    ...food,
    name: food.name_he,
    food_key: food.own_id === undefined ? food.key : null,
    user_food_id: food.own_id ?? null,
    amount: start ? 1 : small ? 30 : 100,
    unit: start?.unit ?? "gram",
    unit_grams: start?.grams ?? 1,
  }
}
