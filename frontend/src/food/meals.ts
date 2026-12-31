import type { FoodUnitName } from '../shared/types'

export type Part = { key: string; amount: number; unit: FoodUnitName }

const part = (key: string, amount: number, unit: FoodUnitName = "gram"): Part => ({ key, amount, unit })

const rice = part("white-rice-cooked", 1, "cup")
const bread = part("whole-wheat-bread", 2, "slice")
const pita = part("pita-bread", 1, "unit")
const potatoes = part("potato-baked", 2, "unit")

// What can be suggested: each main food once, with the sides that go with it. All ready to eat, and no meat with dairy.
// The keys are from backend/data/foods.json
export const MEALS: { main: Part; sides: Part[] }[] = [
  { main: part("chicken-breast-roasted", 120), sides: [rice, pita, potatoes] },
  { main: part("tilapia-cooked", 150), sides: [rice, potatoes] },
  { main: part("tuna-in-water-drained", 100), sides: [bread, pita] },
  { main: part("hard-boiled-egg", 3, "unit"), sides: [bread, pita] },
  { main: part("cottage-cheese-5", 1, "tub"), sides: [bread, part("rice-cakes", 40)] },
  { main: part("moh-10141", 150), sides: [rice] }, // firm tofu
  { main: part("moh-9707", 1, "tub"), sides: [part("banana", 1, "unit")] }, // protein yogurt
]
