import { expect, test, type Page } from '@playwright/test'

// The site opens with only the sets it shows, so what is not in that short list must still turn up when needed.
// Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`recent${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// As another phone of the same user would send it
const send = (page: Page, path: string, body?: object) => page.evaluate(async ([path, body]) => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  const response = await api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  return response.json()
}, [path, body] as const)

const addSets = async (page: Page, exerciseId: number, ...weights: number[]) => {
  let last = { workout_id: 0 }
  for (const weight_kg of weights) last = await send(page, '/sets', { exercise_id: exerciseId, weight_kg, reps: 5 })
  return last.workout_id
}

test('the site opens without the whole history', async ({ page }) => {
  await signUp(page)
  await send(page, `/workouts/${await addSets(page, 1, 50, 55, 40, 40, 40)}/end`)
  const answer = page.waitForResponse((response) => response.url().endsWith('/sets?recent=true'))
  await page.reload()
  // The record and the last set
  expect((await (await answer).json()).map((set: { weight_kg: number }) => set.weight_kg)).toEqual([55, 40])
  await expect(page.locator('.record-tile-number').first()).toContainText('55')
})

test('deleting the last record shows the one before it, from an older workout', async ({ page }) => {
  await signUp(page)
  await send(page, `/workouts/${await addSets(page, 1, 50, 55)}/end`)
  await addSets(page, 2, 80, 90)
  await page.reload()
  await page.locator('.plan-item.done').click()
  await expect(page.locator('.logged-set')).toHaveCount(2)
  await page.locator('.logged-set', { hasText: '90' }).click()
  await page.getByRole('button', { name: 'מחק', exact: true }).click()
  await expect(page.locator('.logged-set')).toHaveCount(1)
  // Undo is offered for 5 seconds, and only then the set is deleted
  await expect(page.locator('.toast')).toBeHidden({ timeout: 10000 })
  await page.locator('.workout-end').click()
  await expect(page.locator('.record-tile-number').first()).toContainText('55')
})

test('a workout started on another phone opens with its sets', async ({ page }) => {
  await signUp(page)
  await addSets(page, 1, 50, 55)
  await page.locator('.workout-start').click()
  await expect(page.locator('.plan-item.done')).toContainText('שני סטים')
})
