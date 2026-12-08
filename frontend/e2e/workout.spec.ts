import { expect, test, type Page } from '@playwright/test'

// A whole workout through the real screen, like a user would do it.
// Needs the server running. It signs up a new user each time, so runs never collide

async function chooseExercise(page: Page, search: string) {
  await page.locator('.exercise-choice').click()
  await page.locator('.search-input').fill(search)
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
}

async function addSet(page: Page, weight: string, reps: string) {
  const fields = page.locator('.stepper-row input')
  await fields.nth(0).fill(weight)
  await fields.nth(1).fill(reps)
  await page.locator('.add-form .primary-button').click()
}

test('sign up, train, undo a delete, mark the day, end the workout', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`e2e${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('password123')
  await page.locator('button[type=submit]').click()

  await page.locator('.workout-start').click()
  await chooseExercise(page, 'squat')
  await addSet(page, '60', '5')
  await expect(page.locator('.set-row')).toHaveCount(1)
  // A rest timer starts after each set
  await expect(page.locator('.rest')).toBeVisible()
  // The second set is heavier, so it is a record
  await addSet(page, '62.5', '5')
  await expect(page.locator('.record-toast')).toBeVisible()
  await expect(page.locator('.set-row')).toHaveCount(2)

  // A second exercise folds the first into one line, and tapping the line opens it again
  await chooseExercise(page, 'bench press')
  await addSet(page, '40', '10')
  await expect(page.locator('.set-group-folded')).toHaveCount(1)
  await page.locator('.set-group-folded').click()
  await expect(page.locator('.set-group')).toHaveCount(2)

  // Delete waits for Undo, and Undo puts the set back
  await page.locator('.delete-button').first().click()
  await expect(page.locator('.toast')).toBeVisible()
  await page.locator('.undo-button').click()
  await expect(page.locator('.set-row')).toHaveCount(3)

  await page.locator('.readiness-button').click()
  await page.locator('.chip').nth(1).click()
  await expect(page.locator('.readiness-saved')).toBeVisible()
  await page.locator('.readiness-clear').click()
  await expect(page.locator('.readiness-button')).toBeVisible()

  await page.locator('.workout-end').click()
  await expect(page.locator('.workout-start')).toBeVisible()
  expect(errors).toEqual([])
})
