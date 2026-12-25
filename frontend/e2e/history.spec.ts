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
  // The focus does not get lost with the button that was tapped
  await expect(page.locator('.undo-button')).toBeFocused()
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

test('deletes stay right when the set is already gone, a read fails, or answers arrive out of order', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`races${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const workout = await (await page.request.post(`${API}/workouts`)).json()
  const [exercise] = await (await page.request.get(`${API}/exercises`)).json()
  const ids: number[] = []
  for (const weight_kg of [50, 100, 90, 70, 40, 30]) {
    const made = await page.request.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg, reps: 8 } })
    ids.push((await made.json()).id)
  }
  await page.request.post(`${API}/workouts/${workout.id}/end`)

  await page.goto('/history')
  await page.locator('a.workout-row').click()
  await page.locator('.exercise-line summary').click()
  const rows = page.locator('.exercise-line li')
  await expect(rows).toHaveCount(6)
  const remove = async (weight: number) => {
    const row = rows.filter({ hasText: new RegExp(`(^|\\D)${weight}(\\D|$)`) })
    await row.locator('.day-set').click()
    await row.getByRole('button', { name: 'מחק' }).click()
  }

  // The first read after a delete is held back until the second one is on the screen
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  let reads = 0
  await page.route(/\/workouts\/history\/\d+$/, async (route) => {
    const answer = await route.fetch()
    if (++reads === 1) await held
    await route.fulfill({ response: answer })
  })
  await remove(100)
  await remove(90)
  await expect.poll(() => reads, { timeout: 15_000 }).toBe(2)
  const record = rows.filter({ hasText: '70' }).locator('.set-check.record')
  await expect(record).toHaveCount(1)
  release()
  await page.waitForTimeout(1_000)
  // The old answer says the record is still on the deleted 90
  await expect(record).toHaveCount(1)
  await page.unroute(/\/workouts\/history\/\d+$/)

  // Deleted somewhere else meanwhile: the server answers 404, which is not a failure
  await page.request.delete(`${API}/sets/${ids[4]}`)
  const answered = page.waitForResponse((response) => response.url().endsWith(`/sets/${ids[4]}`) && response.status() === 404)
  await remove(40)
  await answered
  await page.waitForTimeout(1_000)
  await expect(rows).toHaveCount(3)
  await expect(page.locator('.error')).toHaveCount(0)

  // The delete works and the read after it fails: not reported as a failed delete
  await page.route(/\/sets\?exercise_id=/, (route) => route.abort())
  const deleted = page.waitForResponse((response) => response.url().endsWith(`/sets/${ids[5]}`) && response.status() === 204)
  await remove(30)
  await deleted
  await page.waitForTimeout(1_000)
  await expect(rows).toHaveCount(2)
  await expect(page.getByText('לא הצלחנו למחוק את הסט.')).toHaveCount(0)
})

test('leaving the day before the delete is sent still ends with the right list, and a failure is not lost', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`leave${Date.now()}@example.com`)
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

  await page.goto('/history')
  const row = page.locator('a.workout-row')
  await row.click()
  await page.locator('.exercise-line summary').click()
  const remove = async (index: number) => {
    await page.locator('.exercise-line li').nth(index).locator('.day-set').click()
    await page.locator('.day-set-delete').click()
  }

  // Back to the list at once: it is read while the server still has the typo, and again after the delete
  await remove(1)
  await page.locator('.trainee-back').click()
  await expect(row).toContainText((660 * 8).toLocaleString('en-US'))
  await expect(row).toContainText('480', { timeout: 10_000 })
  await expect(row).not.toContainText((660 * 8).toLocaleString('en-US'))

  // A delete that fails after the user left the day still says so
  await row.click()
  await page.locator('.exercise-line summary').click()
  await page.route(/\/sets\/\d+$/, (route) => (route.request().method() === 'DELETE' ? route.abort() : route.continue()))
  await remove(0)
  await page.locator('.trainee-back').click()
  await expect(page.locator('.error')).toBeVisible({ timeout: 10_000 })
  // And the message does not follow to the next screen
  await row.click()
  await expect(page.locator('.day-workout')).toBeVisible()
  await expect(page.locator('.error')).toHaveCount(0)
})
