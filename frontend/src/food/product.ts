import type { FoodValues } from '../shared/types'

// What the package says, for 100 grams or for one serving of so many grams, as what 100 grams have
export function per100(values: FoodValues, grams: number): FoodValues {
  const convert = (value: number) => Math.round((value * 100 * 100) / grams) / 100
  const optional = (value: number | null) => (value === null ? null : convert(value))
  return {
    kcal: convert(values.kcal),
    protein_g: convert(values.protein_g),
    carbs_g: convert(values.carbs_g),
    fat_g: convert(values.fat_g),
    saturated_fat_g: optional(values.saturated_fat_g),
    sugars_g: optional(values.sugars_g),
    fiber_g: optional(values.fiber_g),
    sodium_mg: optional(values.sodium_mg),
  }
}

// The energy that protein, carbs, fat and fiber add up to
export function expectedKcal({ protein_g, carbs_g, fat_g, fiber_g }: FoodValues) {
  return 4 * protein_g + 4 * carbs_g + 9 * fat_g + 2 * (fiber_g ?? 0)
}

// Probably a typing mistake. Real products are a little off too, because of rounding, sweeteners or alcohol
export function kcalLooksWrong(values: FoodValues) {
  const expected = expectedKcal(values)
  const gap = Math.abs(values.kcal - expected)
  return gap > 40 && gap > 0.25 * Math.max(values.kcal, expected)
}

// What can't be true for 100 grams of anything. The same limits as on the server (schemas/food.py, UserFoodIn)
export function impossible(values: FoodValues): string | null {
  const { kcal, protein_g, carbs_g, fat_g, saturated_fat_g, sugars_g, fiber_g, sodium_mg } = values
  if (protein_g + carbs_g + fat_g > 102 || (fiber_g ?? 0) > 100) return "productTooHeavy"
  if (kcal > 900) return "productTooMuchKcal"
  if (sugars_g !== null && sugars_g > carbs_g + 1) return "productSugars"
  if (saturated_fat_g !== null && saturated_fat_g > fat_g + 1) return "productSaturated"
  if ((sodium_mg ?? 0) > 40000) return "productSodium"
  return null
}

// "3,5" and "3.5" are the same number. null is an empty field, NaN is not a number
export function numberFrom(text: string) {
  const typed = text.trim().replace(",", ".")
  if (typed === "") return null
  return /^\d*\.?\d*$/.test(typed) && typed !== "." ? Number(typed) : NaN
}
