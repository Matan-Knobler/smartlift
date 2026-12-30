import { expect, test, type Page } from '@playwright/test'

// The week card on the first screen and the summary screen. Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`summary${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// Exercise 1 is strength work. Two sets, the second one a record
const addSets = (page: Page) => page.evaluate(async () => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  for (const weight_kg of [50, 60]) {
    await api('/sets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exercise_id: 1, weight_kg, reps: 5 }),
    })
  }
  const workout = await (await api('/workouts/current')).json()
  await api(`/workouts/${workout.id}/end`, { method: 'POST' })
})

test('the week card opens the summary, and back returns to where it was opened from', async ({ page }) => {
  await signUp(page)
  await addSets(page)
  await page.reload()
  const card = page.locator('.week-card:visible')
  await expect(card).toContainText('2 סטים')
  await expect(card).toContainText('1 שיא')
  await card.click()

  await expect(page.getByRole('heading', { name: 'סיכום' })).toBeVisible()
  await expect(page.locator('.summary-records li')).toHaveCount(1)
  await page.getByText('סטים לכל אזור').click()
  await expect(page.locator('.summary-areas li > b')).toHaveText('2')
  await page.getByRole('button', { name: 'חודש' }).click()
  await expect(page.locator('.summary-card h2')).toContainText('החודש')

  await page.getByRole('link', { name: 'כל האימונים' }).click()
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/\/summary$/)
  await page.locator('.back-link').click()
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.goto('/progress')
  await page.getByRole('link', { name: /^סיכום/ }).click()
  await page.locator('.back-link').click()
  await expect(page).toHaveURL(/\/progress$/)
})

test('an empty week shows the week before, and says so', async ({ page }) => {
  await signUp(page)
  // This week is empty, last week has one workout
  await page.route(/\/summary\?/, (route) => {
    const before = route.request().url().includes('until=')
    route.fulfill({
      json: before ? { starts: [new Date(Date.now() - 7 * 86400000).toISOString()], exercises: [{ exercise_id: 1, sets: 3 }], records: [] }
        : { starts: [], exercises: [], records: [] },
    })
  })
  await page.goto('/summary')
  await expect(page.locator('.summary-card h2')).toContainText('שבוע שעבר')
})

test('a summary that fails to load can be tried again', async ({ page }) => {
  await signUp(page)
  await page.route(/\/summary\?/, (route) => route.abort())
  await page.goto('/summary')
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו')
  await page.unroute(/\/summary\?/)
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.getByText('עוד אין אימונים')).toBeVisible()
})
