import { expect, test, type Page } from '@playwright/test'

// The add button never waits for the server, so a slow or lost answer must not lose, repeat or misplace a set.
// Needs the server running, like workout.spec.ts

async function startSquat(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`quick${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await page.locator('.search-input').fill('squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
}

async function addSet(page: Page, weight: string, reps: string) {
  const fields = page.locator('.stepper-row input')
  await fields.nth(0).fill(weight)
  await fields.nth(1).fill(reps)
  await page.locator('.add-form .primary-button').click()
}

const saved = (page: Page) => page.evaluate(async () => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  const sets: { weight_kg: number; reps: number; workout_id: number }[] = await (await api('/sets')).json()
  return sets
})

// Holds every new set until release() is called
async function slowServer(page: Page) {
  let release!: () => void
  const open = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/sets', async (route) => {
    if (route.request().method() === 'POST') await open
    await route.continue()
  })
  return release
}

test('sets tapped while the server is slow are all saved, in order', async ({ page }) => {
  await startSquat(page)
  const release = await slowServer(page)
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await addSet(page, '65', '5')
  await expect(page.locator('.logged-set.pending')).toHaveCount(3)
  release()
  await expect(page.locator('.logged-set.pending')).toHaveCount(0)
  expect((await saved(page)).map((set) => set.weight_kg)).toEqual([60, 62.5, 65])
})

test('a double tap saves one set, and the same set again later saves two', async ({ page }) => {
  await startSquat(page)
  await addSet(page, '60', '5')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set')).toHaveCount(1)
  await page.waitForTimeout(700)
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(2)
  expect(await saved(page)).toHaveLength(2)
})

test('a lost answer and another tap save the set once', async ({ page }) => {
  await startSquat(page)
  let lose = true
  await page.route('**/sets', async (route) => {
    if (route.request().method() !== 'POST' || !lose) return route.continue()
    lose = false
    await route.fetch()
    await route.abort()
  })
  await addSet(page, '60', '5')
  await expect(page.locator('.logged-set')).toHaveCount(0)
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  expect(await saved(page)).toHaveLength(1)
})

test('a failure takes back every waiting set, and tapping them again saves each once', async ({ page }) => {
  await startSquat(page)
  let drop!: () => void
  const dropped = new Promise<void>((resolve) => { drop = resolve })
  let offline = true
  await page.route('**/sets', async (route) => {
    if (route.request().method() !== 'POST' || !offline) return route.continue()
    await dropped
    await route.abort()
  })
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  drop()
  await expect(page.locator('.logged-set')).toHaveCount(0)
  offline = false
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(2)
  expect((await saved(page)).map((set) => set.weight_kg)).toEqual([60, 62.5])
})

test('ending the workout waits for the sets still on their way', async ({ page }) => {
  await startSquat(page)
  const release = await slowServer(page)
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await page.locator('.workout-end').click()
  // Longer than the Undo countdown, after which the end is sent
  await page.waitForTimeout(6000)
  release()
  await expect.poll(async () => (await saved(page)).length).toBe(2)
  // Sent before the sets, the end would leave them in a new workout that is still running
  await expect.poll(() => page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    return (await api('/workouts/current')).json()
  })).toBeNull()
})

test('closing the page sends the sets that are still waiting', async ({ page }) => {
  await startSquat(page)
  // The first request never gets through, so without the send on closing both sets are lost
  let first = true
  await page.route('**/sets', (route) => {
    if (route.request().method() !== 'POST' || !first) return route.continue()
    first = false
  })
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await page.reload()
  await expect.poll(async () => (await saved(page)).length).toBe(2)
})

test('a busy server is tried again without the user seeing an error', async ({ page }) => {
  await startSquat(page)
  await page.context().clearCookies()
  let refusals = 2
  await page.route('**/login', (route) => refusals-- > 0
    ? route.fulfill({ status: 503, json: { detail: 'busy' }, headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' } })
    : route.continue())
  await page.goto('/?auth=login')
  await page.locator('input[type=email]').fill('nobody@example.com')
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  // The third try reaches the real server, which says the password is wrong
  await expect(page.locator('.login-form .error')).toContainText('סיסמה', { timeout: 15000 })
  expect(refusals).toBeLessThan(0)
})
