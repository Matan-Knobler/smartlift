import { expect, test, type Page } from '@playwright/test'

// After a workout: where was there strength left, and what the answer changes. Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`effort${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// A running workout with two sets of each, and the page open on it
async function training(page: Page, ...names: string[]) {
  await page.evaluate(async (names) => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const library = await (await api('/exercises')).json()
    for (const name of [...names, ...names]) {
      const exercise_id = library.find((exercise: { name: string }) => exercise.name === name).id
      await api('/sets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ exercise_id, weight_kg: 60, reps: 8 }) })
    }
  }, names)
  await page.reload()
  await expect(page.locator('.workout-end')).toBeVisible()
}

const card = (page: Page) => page.locator('.effort-card')

async function startSquat(page: Page) {
  await page.locator('.workout-start').click()
  await page.locator('.recent-exercise', { hasText: 'סקוואט' }).click()
}

test('marking an exercise brings the offer to the next workout', async ({ page }) => {
  await signUp(page)
  await training(page, 'Barbell Squat', 'Barbell Curl')
  await page.locator('.workout-end').click()
  // Not while the end can still be undone
  await expect(card(page)).toHaveCount(0)
  await expect(card(page)).toBeVisible({ timeout: 10000 })
  await expect(card(page).locator('.effort-options button')).toHaveCount(2)
  await card(page).getByRole('button', { name: 'סקוואט' }).click()
  await card(page).getByRole('button', { name: 'שמור' }).click()
  await expect(card(page)).toContainText('נשמר')
  await expect(card(page)).toHaveCount(0, { timeout: 8000 })
  await startSquat(page)
  await expect(page.locator('.ready')).toContainText('אמרת שנשאר לך כוח ב-60')
})

test('nothing left is one tap, and it is not asked again', async ({ page }) => {
  await signUp(page)
  await training(page, 'Barbell Squat')
  await page.locator('.workout-end').click()
  await card(page).getByRole('button', { name: 'לא נשאר' }).click({ timeout: 10000 })
  await expect(card(page)).toHaveCount(0)
  await startSquat(page)
  await expect(page.locator('.last-time')).toBeVisible()
  await expect(page.locator('.ready')).toHaveCount(0)
})

test('skipping sends nothing, and starting a workout works with the card open', async ({ page }) => {
  await signUp(page)
  await training(page, 'Barbell Squat')
  const answers: string[] = []
  page.on('request', (request) => { if (request.url().endsWith('/strength-left')) answers.push(request.url()) })
  await page.locator('.workout-end').click()
  await expect(card(page)).toBeVisible({ timeout: 10000 })
  await page.locator('.workout-start').click()
  await expect(card(page)).toHaveCount(0)
  await page.locator('.picker .nav-button').click()
  await page.locator('.workout-end').click()
  // Nothing was done in this one, and the question about the one before is old
  await expect(page.locator('.toast')).toHaveCount(0, { timeout: 10000 })
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  expect(answers).toEqual([])
})

test('a failed answer stays marked and can be sent again', async ({ page }) => {
  await signUp(page)
  await training(page, 'Barbell Squat')
  await page.locator('.workout-end').click()
  await card(page).getByRole('button', { name: 'סקוואט' }).click({ timeout: 10000 })
  await page.route('**/strength-left', (route) => route.abort())
  await card(page).getByRole('button', { name: 'שמור' }).click()
  await expect(card(page).getByRole('alert')).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'סקוואט' })).toHaveAttribute('aria-pressed', 'true')
  await page.unroute('**/strength-left')
  await card(page).getByRole('button', { name: 'שמור' }).click()
  await expect(card(page)).toContainText('נשמר')
})

test('a server from before the question shows nothing', async ({ page }) => {
  await signUp(page)
  await training(page, 'Barbell Squat')
  await page.route('**/effort-question', (route) => route.fulfill({ status: 404, body: '{}' }))
  const asked = page.waitForResponse('**/effort-question', { timeout: 10000 })
  await page.locator('.workout-end').click()
  await asked
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('.error')).toHaveCount(0)
})
