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
  await page.locator('.start-answer').last().click()
  await page.locator('.search-input').fill('squat')
  await page.locator('.picker-option').first().click()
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

// Refuses to answer new sets until back() is called
async function noConnection(page: Page) {
  let offline = true
  await page.route('**/sets', (route) =>
    route.request().method() === 'POST' && offline ? route.abort() : route.continue())
  return () => { offline = false }
}

test('a lost answer keeps the set, and sending it again saves it once', async ({ page }) => {
  await startSquat(page)
  let lose = true
  await page.route('**/sets', async (route) => {
    if (route.request().method() !== 'POST' || !lose) return route.continue()
    lose = false
    await route.fetch()
    await route.abort()
  })
  await addSet(page, '60', '5')
  await expect(page.locator('.unsent-sets li')).toHaveCount(1)
  await expect(page.locator('.logged-set.pending')).toHaveCount(1)
  await page.locator('.unsent-sets').getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.locator('.unsent-sets')).toHaveCount(0)
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  expect(await saved(page)).toHaveLength(1)
})

test('sets that could not be sent stay, and go in order when the connection is back', async ({ page }) => {
  await startSquat(page)
  const back = await noConnection(page)
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await expect(page.locator('.unsent-sets li')).toHaveCount(2)
  await expect(page.locator('.logged-set.pending')).toHaveCount(2)
  // The rest goes on: the set was done, only the sending failed
  await expect(page.locator('.rest')).toBeVisible()
  back()
  // What the browser says when the network returns
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(2)
  await expect(page.locator('.unsent-sets')).toHaveCount(0)
  expect((await saved(page)).map((set) => set.weight_kg)).toEqual([60, 62.5])
})

test('a set that could not be sent is still there after the app is closed, and goes to its workout', async ({ page }) => {
  await startSquat(page)
  const back = await noConnection(page)
  await addSet(page, '60', '5')
  await expect(page.locator('.unsent-sets li')).toHaveCount(1)
  // The workout ends meanwhile, as one left on the phone does
  const workoutId = await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const { id } = await (await api('/workouts/current')).json()
    await api(`/workouts/${id}/end`, { method: 'POST' })
    return id
  })
  await page.reload()
  await expect(page.locator('.unsent-sets li')).toHaveCount(1)
  back()
  await page.locator('.unsent-sets').getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.locator('.unsent-sets')).toHaveCount(0)
  expect((await saved(page)).map((set) => set.workout_id)).toEqual([workoutId])
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('unsentSets')))).toEqual([])
})

test('a set that could not be sent can be deleted', async ({ page }) => {
  await startSquat(page)
  await noConnection(page)
  await addSet(page, '60', '5')
  await page.locator('.unsent-delete').click()
  await expect(page.locator('.unsent-sets')).toHaveCount(0)
  await expect(page.locator('.logged-set')).toHaveCount(0)
  expect(await saved(page)).toHaveLength(0)
})

test('the workout does not end over a set that could not be sent', async ({ page }) => {
  await startSquat(page)
  const back = await noConnection(page)
  await addSet(page, '60', '5')
  await expect(page.locator('.unsent-sets li')).toHaveCount(1)
  const ends: string[] = []
  page.on('request', (request) => { if (request.url().includes('/end')) ends.push(request.url()) })
  await page.locator('.workout-end').click()
  // Longer than the Undo countdown
  await page.waitForTimeout(6500)
  expect(ends).toHaveLength(0)
  await expect(page.locator('.workout-end')).toBeEnabled()
  back()
  await page.locator('.workout-end').click()
  await expect.poll(() => ends.length, { timeout: 10000 }).toBe(1)
  expect(await saved(page)).toHaveLength(1)
})

test('a set the server refuses is taken off the screen, and the next one is still sent', async ({ page }) => {
  await startSquat(page)
  let refuse = true
  await page.route('**/sets', (route) => {
    if (route.request().method() !== 'POST' || !refuse) return route.continue()
    refuse = false
    return route.fulfill({ status: 422, json: {}, headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' } })
  })
  await addSet(page, '60', '5')
  await addSet(page, '62.5', '5')
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  await expect(page.locator('.unsent-sets')).toHaveCount(0)
  expect((await saved(page)).map((set) => set.weight_kg)).toEqual([62.5])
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
