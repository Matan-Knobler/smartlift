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
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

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
  // The orange tile says the record is from today, not "yesterday" (the clock was once read before the set)
  await expect(page.locator('.record-tile-meta').first()).toContainText('היום')
  // The notice hides by itself after a few seconds
  await expect(page.locator('.record-toast')).toBeHidden({ timeout: 7000 })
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

// The laptop screen is one page: with the rest timer showing it must not scroll (it once overflowed by 19px).
// 660px is the shortest window it promises this for: the content needs about 510px plus the header and the menu.
// A shorter window scrolls on purpose, so the form is always whole
test('laptop screen does not scroll while the rest timer shows', async ({ page }) => {
  await page.setViewportSize({ width: 1152, height: 660 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`fit${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

  await page.locator('.workout-start').click()
  await chooseExercise(page, 'squat')
  await addSet(page, '60', '5')
  await expect(page.locator('.rest')).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

// A reload (or a phone discarding the tab) must not lose the running rest
test('rest timer survives a reload', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`rest${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

  await page.locator('.workout-start').click()
  await chooseExercise(page, 'squat')
  await addSet(page, '60', '5')
  await expect(page.locator('.rest')).toBeVisible()
  // Saved: a reload that cuts the request off counts as a set that failed, and that ends the rest
  await expect(page.locator('.set-row')).toHaveCount(1)
  await expect(page.locator('.set-row.pending')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.rest')).toBeVisible()
})

// Optimistic UI: with the server slow, a new set shows (dimmed) and the rest starts before the answer.
// If the server fails, the set goes away again
test('a new set shows before the server answers, and goes away if saving fails', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`opt${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

  await page.locator('.workout-start').click()
  await chooseExercise(page, 'squat')
  await addSet(page, '60', '5')
  await expect(page.locator('.set-row')).toHaveCount(1)
  await expect(page.locator('.set-row.pending')).toHaveCount(0)

  // Slow answer: held for 2 seconds, then a failure
  await page.route('**/sets', async (route) => {
    if (route.request().method() !== 'POST') {
      return route.continue()
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.fulfill({ status: 500, body: '{}' })
  })
  await addSet(page, '60', '5')
  await expect(page.locator('.set-row')).toHaveCount(2)
  await expect(page.locator('.set-row.pending')).toHaveCount(1)
  await expect(page.locator('.rest')).toBeVisible()

  await expect(page.locator('.set-row')).toHaveCount(1)
  await expect(page.locator('.error')).toBeVisible()

  // The first set of another exercise is on top at once too, not folded below the previous one
  await chooseExercise(page, 'bench press')
  await addSet(page, '40', '10')
  await expect(page.locator('.set-group .set-row.pending')).toHaveCount(1)
})

test('a tap on a saved set makes it a warm-up, and it stops counting', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`warm${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await chooseExercise(page, 'squat')
  await addSet(page, '40', '5')
  await expect(page.locator('.set-row')).toHaveCount(1)
  await addSet(page, '60', '5')
  await expect(page.locator('.set-row')).toHaveCount(2)
  await expect(page.locator('.set-check.record')).toHaveCount(1)

  // The heavier set becomes a warm-up: no record any more, and the best weight is the other set's
  const heavier = page.locator('.set-row').nth(1)
  await heavier.locator('.set-values').click()
  await expect(heavier).toHaveClass(/warmup/)
  await expect(heavier).toContainText('חימום')
  await expect(page.locator('.stat-number').nth(1)).toHaveText('1')
  await expect(page.locator('.set-check.record')).toHaveCount(0)
  await expect(page.locator('.record-tag')).toContainText('40')
  // It is saved, and a second tap takes it back
  await page.reload()
  await expect(heavier).toHaveClass(/warmup/)
  await heavier.locator('.set-values').click()
  await expect(heavier).not.toHaveClass(/warmup/)
  await expect(page.locator('.set-check.record')).toHaveCount(1)
})
