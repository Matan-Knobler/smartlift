import { expect, test, type Page } from '@playwright/test'

// "Ready to progress": the offer after all the reps were done, and what its buttons put in the form.
// Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`ready${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// Finished workouts of one squat exercise, saved through the server
const pastWorkouts = (page: Page, count: number, weight: number, reps: number) => page.evaluate(async ([count, weight, reps]) => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  const post = (path: string, body?: object) => api(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
  }).then((response: Response) => response.json())
  const exercises: { id: number; name: string }[] = await (await api('/exercises')).json()
  const squat = exercises.find((exercise) => exercise.name === 'Barbell Squat')!
  for (let i = 0; i < count; i++) {
    const workout = await post('/workouts')
    for (let set = 0; set < 3; set++) await post('/sets', { exercise_id: squat.id, weight_kg: weight, reps })
    await post(`/workouts/${workout.id}/end`)
  }
}, [count, weight, reps])

async function startSquat(page: Page) {
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.search-input').fill('barbell squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
}

test.use({ viewport: { width: 390, height: 664 } })

test('after two workouts with all the reps, more weight or one more rep is offered', async ({ page }) => {
  await signUp(page)
  await pastWorkouts(page, 2, 60, 8)
  await startSquat(page)
  const card = page.locator('.ready')
  await expect(card).toContainText('מוכן לעלות')
  await expect(card).toContainText('לפחות 8 חזרות')
  const fields = page.locator('.stepper-row input')
  await expect(fields.nth(0)).toHaveValue('60')
  await card.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/ready-offer.png' })

  await card.getByRole('button', { name: 'עוד חזרה' }).click()
  await expect(fields.nth(1)).toHaveValue('9')
  await expect(page.locator('.stepper.nudge')).toHaveCount(0)

  await card.getByRole('button', { name: 'עוד משקל' }).click()
  await expect(fields.nth(1)).toHaveValue('8')
  // The weight is not changed for the trainee, only the + is marked until they use it
  await expect(fields.nth(0)).toHaveValue('60')
  await expect(page.locator('.stepper.nudge')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/ready-weight.png' })
  await page.locator('.stepper.nudge .stepper-button').last().click()
  await expect(fields.nth(0)).toHaveValue('62.5')
  await expect(page.locator('.stepper.nudge')).toHaveCount(0)

  await page.locator('.add-form .primary-button').click()
  await expect(card).toHaveCount(0)
})

test('a tired day takes the offer away, and a normal day brings it back', async ({ page }) => {
  await signUp(page)
  await pastWorkouts(page, 2, 60, 8)
  await startSquat(page)
  await expect(page.locator('.ready')).toBeVisible()
  await page.locator('.readiness-button').click()
  await page.locator('.chip', { hasText: 'עייף' }).click()
  await expect(page.locator('.ready')).toHaveCount(0)
  await page.locator('.readiness-clear').click()
  await expect(page.locator('.ready')).toBeVisible()
})

test('one workout with all the reps offers nothing', async ({ page }) => {
  await signUp(page)
  await pastWorkouts(page, 1, 60, 8)
  await startSquat(page)
  await expect(page.locator('.last-time')).toBeVisible()
  await expect(page.locator('.ready')).toHaveCount(0)
})
