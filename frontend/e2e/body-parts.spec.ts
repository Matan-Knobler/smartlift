import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { AREAS, inArea } from '../src/exercises/areas'
import { PARTS } from '../src/exercises/parts'
import type { Exercise } from '../src/shared/types'

// Inside chest and back the picker can show one part of the area.
// Needs the server running. It signs up a new user each time, so runs never collide

// An exercise that is in no part would be missing from its tab, and nothing on screen would say so
test('every chest and back exercise in the library is in exactly one part', () => {
  const library: { name: string; primaryMuscles: string[]; category: string }[] = JSON.parse(
    readFileSync(new URL('../../backend/data/exercises.json', import.meta.url), 'utf8'),
  )
  // Only the three fields the area and part rules read
  const exercises = library.map((entry) => ({
    name: entry.name,
    primary_muscle: entry.primaryMuscles[0],
    category: entry.category,
  })) as Exercise[]

  for (const [key, parts] of Object.entries(PARTS)) {
    const area = AREAS.find((area) => area.key === key)!
    const wrong = exercises
      .filter((exercise) => inArea(exercise, area))
      .filter((exercise) => parts.filter((part) => part.has(exercise)).length !== 1)
    expect(wrong.map((exercise) => exercise.name), key).toEqual([])
  }
})

test('the chest and the back can be narrowed to one part', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`parts${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.area-card', { hasText: 'חזה' }).click()

  const tabs = page.locator('.part-tab')
  const rows = page.locator('.picker-option')
  await expect(tabs).toHaveText(['הכל', 'עליון', 'אמצעי', 'תחתון'])
  const all = await rows.count()

  // The three parts together are the whole area, and every listed name was found in the library
  await tabs.nth(1).click()
  await expect(rows).toHaveCount(14)
  await expect(page.locator('.part-hint')).toContainText('מתחת לעצם הבריח')
  await tabs.nth(3).click()
  await expect(rows).toHaveCount(13)
  await tabs.nth(2).click()
  await expect(rows).toHaveCount(all - 27)

  // Equipment narrows inside the part, and stays when the next part has it too
  await tabs.nth(1).click()
  const dumbbell = page.locator('.picker-chips .chip', { hasText: 'דאמבלים' })
  await dumbbell.click()
  await tabs.nth(3).click()
  await expect(dumbbell).toHaveClass(/chip-active/)

  // A search looks in the whole area: dips are lower chest, found while "upper" is chosen
  await page.locator('.picker-chips .chip').first().click()
  await tabs.nth(1).click()
  await page.locator('.search-input').fill('מקבילים')
  await expect(rows.first()).toBeVisible()
  await expect(tabs).toHaveCount(0)
  await page.locator('.search-input').fill('')

  // Nothing is pushed sideways on the smallest phone
  expect(await page.evaluate(() => document.querySelector('.picker-content')!.scrollWidth - document.querySelector('.picker-content')!.clientWidth)).toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'חזור' }).click()
  await page.locator('.area-card', { hasText: 'גב' }).click()
  await expect(tabs).toHaveText(['הכל', 'גב רחב', 'עליון וטרפז', 'תחתון'])
  await expect(tabs.first()).toHaveAttribute('aria-pressed', 'true')

  // Other areas have no parts
  await page.getByRole('button', { name: 'חזור' }).click()
  await page.locator('.area-card', { hasText: 'כתפיים' }).click()
  await expect(rows.first()).toBeVisible()
  await expect(tabs).toHaveCount(0)
})
