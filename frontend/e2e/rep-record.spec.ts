import { expect, test, type Page } from '@playwright/test'

// The last planned set as a try for a rep record. Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`record${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// A plan of 3 × 8 squats and then curls, one finished workout of it with 9 reps as the best, and a running one
// with two squat sets done. The page is open before the last set
async function beforeLastSet(page: Page) {
  await signUp(page)
  await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const send = async (path: string, body?: object, method = 'POST') => {
      const response = await api(path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
      return response.status === 204 ? null : response.json()
    }
    const library: { id: number; name: string }[] = await (await api('/exercises')).json()
    const [squat, curl] = ['Barbell Squat', 'Barbell Curl'].map((name) => library.find((one) => one.name === name)!.id)
    await send('/programs', { name: 'P', days: [{ name: 'A', exercises: [squat, curl].map((exercise_id) => ({ exercise_id, sets: 3, reps: 8 })) }] })
    const day = (await (await api('/programs/current')).json())[0].days[0].id
    for (const reps of [[8, 9, 8], [8, 8]]) {
      const workout = await send('/workouts')
      await send(`/workouts/${workout.id}/plan`, { program_day_id: day, marked_done: [] }, 'PUT')
      for (const count of reps) await send('/sets', { exercise_id: squat, weight_kg: 60, reps: count })
      if (reps.length === 3) await send(`/workouts/${workout.id}/end`)
    }
  })
  await page.reload()
  await expect(page.locator('.logged-set')).toHaveCount(2)
}

const offer = (page: Page) => page.getByRole('button', { name: 'הסט האחרון: לנסות שיא חזרות?' })
const reps = (page: Page) => page.getByRole('spinbutton', { name: 'חזרות' })
const tries = (page: Page): Promise<boolean[]> => page.evaluate(async () => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  return (await (await api('/sets')).json()).map((set: { record_try: boolean }) => set.record_try)
})

test('a try that beats the best is celebrated and shows in the history', async ({ page }) => {
  await beforeLastSet(page)
  await offer(page).click()
  await expect(page.locator('.rep-record')).toContainText('השיא שלך ב-60 ק״ג: 9 חזרות')
  // A squat with a bar
  await expect(page.locator('.rep-record')).toContainText('שמישהו ישמור')

  await reps(page).fill('11')
  await page.getByRole('button', { name: 'הוסף ניסיון שיא' }).click()
  await expect(page.locator('.record-toast')).toBeVisible()
  // The plan moves on, and there is one try in a workout
  await expect(page.locator('.exercise-choice')).toContainText('כפיפת')
  await expect(offer(page)).toHaveCount(0)
  expect(await tries(page)).toEqual([false, false, false, false, false, true])
  await page.goto('/history')
  await page.locator('a[href^="/history/"]').first().click()
  await page.locator('.day-workout[open] .exercise-line summary').first().click()
  await expect(page.locator('.day-workout[open] .day-set').last()).toContainText('ניסיון שיא')
})

test('passing it by adds an ordinary set', async ({ page }) => {
  await beforeLastSet(page)
  await expect(offer(page)).toBeVisible()
  await page.getByRole('button', { name: 'הוסף סט' }).click()
  await expect(page.locator('.exercise-choice')).toContainText('כפיפת')
  expect(await tries(page)).toEqual([false, false, false, false, false, false])
})

test('cancelling and another weight both make it an ordinary set again', async ({ page }) => {
  await beforeLastSet(page)
  const add = (name: string) => page.getByRole('button', { name, exact: true })
  await offer(page).click()
  await expect(add('הוסף ניסיון שיא')).toBeVisible()
  await page.locator('.rep-record button').click()
  await expect(add('הוסף סט')).toBeVisible()
  await offer(page).click()
  await page.getByRole('button', { name: 'יותר משקל' }).click()
  await expect(add('הוסף סט')).toBeVisible()
  await page.getByRole('button', { name: 'פחות משקל' }).click()
  await expect(add('הוסף ניסיון שיא')).toBeVisible()
})

test('nothing moves above it when it appears late', async ({ page }) => {
  await page.route('**/sets/rep-record*', async (route) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.continue()
  })
  await beforeLastSet(page)
  const add = page.getByRole('button', { name: 'הוסף סט' })
  const before = await add.boundingBox()
  await expect(offer(page)).toBeVisible()
  expect(await add.boundingBox()).toEqual(before)
})

test('a server from before it shows nothing, and sets still work', async ({ page }) => {
  await page.route('**/sets/rep-record*', (route) => route.fulfill({ status: 422, body: '{}' }))
  await beforeLastSet(page)
  const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/sets'))
  await page.getByRole('button', { name: 'הוסף סט' }).click()
  // The server from before it refuses fields it doesn't know
  expect((await sent).postDataJSON()).not.toHaveProperty('record_try')
  await expect(page.locator('.error')).toHaveCount(0)
})
