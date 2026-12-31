import type { FoodUnitName } from '../shared/types'

export type Part = { key: string; amount: number; unit: FoodUnitName }

const part = (key: string, amount: number, unit: FoodUnitName = "gram"): Part => ({ key, amount, unit })

const rice = part("white-rice-cooked", 1, "cup")
const bread = part("whole-wheat-bread", 2, "slice")
const pita = part("pita-bread", 1, "unit")
const potatoes = part("potato-baked", 2, "unit")

const broccoli = part("broccoli", 1, "cup")
const greenBeans = part("green-beans", 1, "cup")
const cucumber = part("cucumber", 1, "unit")
const tomato = part("tomato", 1, "unit")
const pepper = part("red-bell-pepper", 1, "unit")
const carrot = part("carrot", 1, "unit")
const banana = part("banana", 1, "unit")
const strawberries = part("strawberries", 1, "cup")
const apple = part("apple", 1, "unit")

export type Meal = { main: Part; sides: Part[]; produce: Part[] }

// What can be suggested: each main food once, with the sides that go with it and the vegetables or fruit to choose
// between. All ready to eat, and no meat with dairy. The keys are from backend/data/foods.json
export const MEALS: Meal[] = [
  { main: part("chicken-breast-roasted", 120), sides: [rice, pita, potatoes], produce: [broccoli, cucumber, tomato] },
  { main: part("tilapia-cooked", 150), sides: [rice, potatoes], produce: [greenBeans, broccoli, tomato] },
  { main: part("tuna-in-water-drained", 100), sides: [bread, pita], produce: [tomato, cucumber, pepper] },
  { main: part("hard-boiled-egg", 3, "unit"), sides: [bread, pita], produce: [tomato, cucumber, pepper] },
  { main: part("cottage-cheese-5", 1, "tub"), sides: [bread, part("rice-cakes", 40)], produce: [cucumber, tomato, pepper] },
  { main: part("moh-10141", 150), sides: [rice], produce: [broccoli, pepper, carrot] }, // firm tofu
  { main: part("moh-9707", 1, "tub"), sides: [], produce: [strawberries, banana, apple] }, // protein yogurt
]
