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

test('a typo in a finished workout can be deleted from its day, with time to undo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`typo${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const workout = await (await page.request.post(`${API}/workouts`)).json()
  const [exercise] = await (await page.request.get(`${API}/exercises`)).json()
  for (const weight_kg of [60, 600]) {
    await page.request.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg, reps: 8 } })
  }
  await page.request.post(`${API}/workouts/${workout.id}/end`)
  const saved = async () => (await (await page.request.get(`${API}/sets`)).json()).length

  await page.goto('/history')
  await page.locator('a.workout-row').click()
  await page.locator('.exercise-line summary').click()
  const rows = page.locator('.exercise-line li')
  const totals = page.locator('.day-workout > header small')
  await expect(totals).toContainText((660 * 8).toLocaleString('en-US'))

  // One tap only opens the button, and Undo brings the set back with nothing sent
  await rows.nth(1).locator('.day-set').click()
  await expect(rows).toHaveCount(2)
  await rows.nth(1).getByRole('button', { name: 'מחק' }).click()
  await expect(rows).toHaveCount(1)
  await expect(totals).toContainText('480')
  await page.locator('.undo-button').click()
  await expect(rows).toHaveCount(2)
  expect(await saved()).toBe(2)

  await rows.nth(1).locator('.day-set').click()
  await rows.nth(1).getByRole('button', { name: 'מחק' }).click()
  await expect.poll(saved, { timeout: 10_000 }).toBe(1)
  await expect(rows).toHaveCount(1)
  await expect(totals).toContainText('480')

  // A delete the server never got: the set comes back, and the day stays on the screen
  await page.route(/\/sets\/\d+$/, (route) => (route.request().method() === 'DELETE' ? route.abort() : route.continue()))
  await rows.first().locator('.day-set').click()
  await rows.first().getByRole('button', { name: 'מחק' }).click()
  await expect(rows).toHaveCount(0)
  await expect(rows).toHaveCount(1, { timeout: 10_000 })
  await expect(page.locator('.error')).toBeVisible()
  expect(await saved()).toBe(1)
  await page.unroute(/\/sets\/\d+$/)
  await page.locator('.exercise-line').evaluate((line) => { (line as HTMLDetailsElement).open = true })

  // The last set. The server deletes it and the answer is lost: it stays gone, with no error
  await page.route(/\/sets\/\d+$/, async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await rows.first().locator('.day-set').click()
  await rows.first().getByRole('button', { name: 'מחק' }).click()
  await expect(page.getByText('לא נשארו סטים ביום הזה')).toBeVisible()
  await expect.poll(saved, { timeout: 10_000 }).toBe(0)
  // Past the Undo time and the check with the server: still gone, and nothing says it failed
  await page.waitForTimeout(1_000)
  await expect(page.getByText('לא נשארו סטים ביום הזה')).toBeVisible()
  await expect(page.locator('.error')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.day-workout')).toHaveCount(0)
})
