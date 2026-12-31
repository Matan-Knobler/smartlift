import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { MEALS } from '../src/food/meals'
import { total } from '../src/food/portions'
import { shouldSuggest, suggest } from '../src/food/suggest'
import type { Food } from '../src/shared/types'

// The calculations of the meal ideas, on the real list of foods. No browser is opened

const foods: Food[] = JSON.parse(readFileSync(new URL('../../backend/data/foods.json', import.meta.url), 'utf8'))
const NOTHING = new Set<string>()
const mains = (ideas: ReturnType<typeof suggest>) => ideas.map((idea) => idea.portions[0].food_key)

test('every food and unit in the meals is in the list, and no meat comes with dairy', () => {
  for (const { main, sides, produce } of MEALS) {
    for (const part of [main, ...sides, ...produce]) {
      const food = foods.find((one) => one.key === part.key)
      expect(food, part.key).toBeDefined()
      if (part.unit !== "gram") expect(food!.units.map((one) => one.unit), part.key).toContain(part.unit)
    }
    if (foods.find((one) => one.key === main.key)!.group === "meat") {
      expect(sides.map((side) => foods.find((one) => one.key === side.key)!.group)).not.toContain("egg_dairy")
    }
  }
})

test('no idea goes over the calories that are left, and each main food comes once', () => {
  for (let protein = 5; protein <= 120; protein += 5) {
    for (const kcal of [100, 200, 350, 550, 900, 1500]) {
      for (let turn = 1; turn <= 31; turn += 6) {
        const ideas = suggest({ protein, kcal }, foods, NOTHING, turn)
        for (const { portions, produce } of ideas) {
          expect(total(portions, "kcal")).toBeLessThanOrEqual(kcal)
          for (const one of produce) expect(total([...portions, one], "kcal")).toBeLessThanOrEqual(kcal)
        }
        expect(new Set(mains(ideas)).size).toBe(ideas.length)
      }
    }
  }
})

test('one food when little is missing, a meal when much is', () => {
  for (const idea of suggest({ protein: 10, kcal: 600 }, foods, NOTHING, 1)) expect(idea.portions).toHaveLength(1)
  // The yogurt has no side, only fruit
  for (const idea of suggest({ protein: 40, kcal: 600 }, foods, NOTHING, 1)) {
    expect(idea.portions).toHaveLength(idea.portions[0].food_key === "moh-9707" ? 1 : 2)
  }
})

test('what the user eats comes first, but not before what helps much more', () => {
  const tuna = new Set(["tuna-in-water-drained"])
  expect(mains(suggest({ protein: 40, kcal: 600 }, foods, tuna, 3))[0]).toBe("tuna-in-water-drained")
  // The yogurt is eaten often, but it has far less than 60% of 60 grams
  const banana = mains(suggest({ protein: 60, kcal: 900 }, foods, new Set(["moh-9707"]), 3))
  expect(banana[0]).not.toBe("moh-9707")
})

test('nothing in the morning, at the target, or with no calories left', () => {
  expect(shouldSuggest({ protein: 80, kcal: 1500 }, false, 9)).toBe(false)
  expect(shouldSuggest({ protein: 80, kcal: 1500 }, false, 16)).toBe(true)
  expect(shouldSuggest({ protein: 40, kcal: 500 }, true, 9)).toBe(true)
  expect(shouldSuggest({ protein: 3, kcal: 500 }, true, 20)).toBe(false)
  expect(shouldSuggest({ protein: 40, kcal: 50 }, true, 20)).toBe(false)
  expect(shouldSuggest({ protein: 40, kcal: null }, false, 20)).toBe(true)
})
