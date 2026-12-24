import { expect, test, type Page } from '@playwright/test'

// The first screen has one thing to do: start. The add-set form belongs to a running workout and is empty in each new one
const API = 'http://localhost:8000'

test.use({ viewport: { width: 390, height: 664 } })

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`home${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// From the open exercise list to a saved set
async function firstSet(page: Page) {
  await page.locator('.search-input').fill('Barbell Squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('8')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
}

async function expectEmptyStart(page: Page) {
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  await page.locator('.picker .nav-button').click()
  await expect(page.locator('.exercise-choice')).toHaveText('בחר תרגיל')
}

test('without a program the start leads to the exercises, and Undo brings everything back', async ({ page }) => {
  await signUp(page)
  await expect(page.locator('.add-form')).toHaveCount(0)
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  await firstSet(page)

  // The way to the second exercise
  await page.getByRole('button', { name: 'הוסף תרגיל' }).click()
  await expect(page.locator('.picker')).toBeVisible()
  await page.locator('.picker .nav-button').click()

  await page.locator('.workout-end').click()
  await expect(page.locator('.add-form')).toHaveCount(0)
  await page.locator('.undo-button').click()
  await expect(page.locator('.exercise-choice')).toContainText('סקוואט')
  await expect(page.locator('.stepper-row input').nth(0)).toHaveValue('60')
  await expect(page.locator('.stepper-row input').nth(1)).toHaveValue('8')

  const ended = page.waitForResponse((response) => response.url().includes('/end'))
  await page.locator('.workout-end').click()
  await ended
  await expectEmptyStart(page)
})

test('a workout that the server already ended leaves nothing in the form', async ({ page }) => {
  await page.clock.install()
  await signUp(page)
  await page.locator('.workout-start').click()
  await firstSet(page)
  const workout = await (await page.request.get(`${API}/workouts/current`)).json()
  await page.request.post(`${API}/workouts/${workout.id}/end`)

  // Long after the last set the app asks, and only the answer finds out that it is over
  await page.clock.fastForward('02:00:00')
  await page.getByRole('button', { name: 'כן, ממשיך' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await expectEmptyStart(page)
})

test('a reload in the middle of a workout does not open the exercises', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  const programs = page.waitForResponse('**/programs/current')
  await page.reload()
  await programs
  await expect(page.locator('.exercise-choice')).toBeVisible()
  await expect(page.locator('.picker')).toHaveCount(0)
})

test('with a program the day comes first, and the exercises open only without it', async ({ page }) => {
  await signUp(page)
  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  await page.request.post(`${API}/programs`, {
    data: { name: 'P', days: [{ name: 'Day A', exercises: [{ exercise_id: first.id, sets: 2, reps: 8, weight_kg: 40 }] }] },
  })
  await page.locator('.workout-start').click()
  await expect(page.locator('.plan-day')).toBeVisible()
  await expect(page.locator('.picker')).toHaveCount(0)
  await page.getByRole('button', { name: 'בלי תוכנית' }).click()
  await expect(page.locator('.picker')).toBeVisible()
})
