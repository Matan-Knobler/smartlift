import { expect, test, type Page } from '@playwright/test'

// The picker opens with what was done last, one tap away. Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`picker${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// A finished workout with one set of each, as another phone of the same user would send it
const train = (page: Page, ...names: string[]) => page.evaluate(async (names) => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  const library = await (await api('/exercises')).json()
  let workoutId = 0
  for (const name of names) {
    const exercise_id = library.find((exercise: { name: string }) => exercise.name === name).id
    const saved = await api('/sets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exercise_id, weight_kg: 20, reps: 10 }),
    })
    workoutId = (await saved.json()).workout_id
  }
  await api(`/workouts/${workoutId}/end`, { method: 'POST' })
}, names)

const recent = (page: Page) => page.locator('.recent-exercise')

test('the first workout ever has no recent exercises', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await expect(page.locator('.area-card').first()).toBeVisible()
  await expect(page.locator('.recent')).toHaveCount(0)
})

test('one tap on a recent exercise fills the form', async ({ page }) => {
  await signUp(page)
  await train(page, 'Barbell Squat', 'Hammer Curls')
  await page.reload()
  await page.locator('.workout-start').click()
  await expect(recent(page)).toHaveText([/כפיפת פטיש/, 'סקוואט עם מוט'])
  await recent(page).first().click()
  await expect(page.locator('.picker')).toHaveCount(0)
  await expect(page.locator('.exercise-choice')).toContainText('כפיפת פטיש')
  // With dumbbells the box says that the number is of one of them
  await expect(page.getByRole('spinbutton', { name: 'משקל של דאמבל אחד' })).toHaveValue('20')
  await expect(page.locator('.add-form')).toContainText('משקל של דאמבל אחד')
  await page.locator('.exercise-choice').click()
  await recent(page).nth(1).click()
  await expect(page.getByRole('spinbutton', { name: 'משקל', exact: true })).toHaveValue('20')
})

test('searching and choosing an area hide them, and going back shows them', async ({ page }) => {
  await signUp(page)
  await train(page, 'Barbell Squat')
  await page.reload()
  await page.locator('.workout-start').click()
  await expect(recent(page)).toHaveCount(1)
  await page.locator('.search-input').fill('בנץ')
  await expect(recent(page)).toHaveCount(0)
  await page.locator('.search-input').fill('')
  await expect(recent(page)).toHaveCount(1)
  await page.locator('.area-card').first().click()
  await expect(recent(page)).toHaveCount(0)
  await page.locator('.picker .nav-button').click()
  await expect(recent(page)).toHaveCount(1)
})

test('the areas stay in place when the exercises arrive late', async ({ page }) => {
  await signUp(page)
  await train(page, 'Barbell Squat')
  await page.route('**/exercises/recent', async (route) => {
    await new Promise((done) => setTimeout(done, 1500))
    await route.continue()
  })
  await page.reload()
  await page.locator('.workout-start').click()
  // By itself the list opens only when they are here, but a tap opens it at once
  await page.locator('.exercise-choice').click()
  const area = page.locator('.area-card').first()
  await expect(area).toBeVisible()
  await expect(recent(page)).toHaveCount(0)
  const before = await area.boundingBox()
  await expect(recent(page)).toHaveCount(1)
  expect(await area.boundingBox()).toEqual(before)
})

test('the picker works as always when they fail to load', async ({ page }) => {
  await signUp(page)
  await train(page, 'Barbell Squat')
  await page.route('**/exercises/recent', (route) => route.fulfill({ status: 500, body: '{}' }))
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.area-card').first().click()
  await expect(page.locator('.picker-option').first()).toBeVisible()
  await expect(page.locator('.error')).toHaveCount(0)
})
