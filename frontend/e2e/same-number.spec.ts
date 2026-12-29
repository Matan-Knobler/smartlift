import { expect, test } from '@playwright/test'

// A workout and an exercise are numbered separately, so a workout sometimes has the number of the exercise being done.
// Needs the server running, like workout.spec.ts
test('a workout with the same number as the exercise shows each set once', async ({ page }) => {
  const sameKey: string[] = []
  page.on('console', (message) => { if (message.text().includes('same key')) sameKey.push(message.text()) })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`same${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

  // The browser is told that the running workout has the number of the squat
  const squat = await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const exercises: { id: number; name: string }[] = await (await api('/exercises')).json()
    return exercises.find((exercise) => exercise.name === 'Barbell Squat')!.id
  })
  const renumber = (body: string) => body.replace(/"workout_id":\d+/g, `"workout_id":${squat}`)
  await page.route('**/workouts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), id: squat } })
  })
  await page.route(/\/sets(\?|$)/, async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: renumber(await response.text()) })
  })

  await page.locator('.workout-start').click()
  await page.locator('.search-input').fill('barbell squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
  const fields = page.locator('.stepper-row input')
  for (const [index, weight] of ['20', '30', '40'].entries()) {
    await fields.nth(0).fill(weight)
    await fields.nth(1).fill('5')
    await page.locator('.add-form .primary-button').click()
    await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(index + 1)
  }
  expect(sameKey).toEqual([])
})
