import { expect, test } from '@playwright/test'

// Training is sent straight to the server here, the screens under test are the history and one day of it
const API = 'http://localhost:8000'

test('a trainee opens a past day from the history and sees its sets', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`history${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.request.post(`${API}/workouts`)
  const [exercise] = await (await page.request.get(`${API}/exercises`)).json()
  await page.request.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg: 60, reps: 8 } })

  await page.goto('/history')
  await page.locator('a.workout-row').click()
  await page.locator('.exercise-line summary').click()
  await expect(page.locator('.exercise-line li')).toHaveCount(1)
  await expect(page.locator('.exercise-line li')).toContainText('60')

  // Back leads to the history, not to the workout screen
  await page.locator('.trainee-back').click()
  await expect(page).toHaveURL(/\/history$/)
})
