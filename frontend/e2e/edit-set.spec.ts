import { expect, test, type Page } from '@playwright/test'

// Correcting the numbers of a saved set, during a workout and in the history. Needs the server running, like workout.spec.ts

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`edit${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

const send = (page: Page, path: string, body?: object) => page.evaluate(async ([path, body]) => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  const response = await api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  return response.json()
}, [path, body] as const)

const sets = (page: Page): Promise<[number, number][]> => page.evaluate(async () => {
  const api = (await import('/src/shared/api.ts' as string)).apiFetch
  return (await (await api('/sets')).json()).map((set: { weight_kg: number; reps: number }) => [set.weight_kg, set.reps])
})

const dialog = (page: Page) => page.getByRole('dialog', { name: 'תיקון סט' })
const weight = (page: Page) => dialog(page).getByRole('spinbutton', { name: 'משקל', exact: true })
const save = (page: Page) => dialog(page).getByRole('button', { name: 'שמור' })

// A running workout with these sets of the first exercise, open in the form
async function training(page: Page, ...weights: number[]) {
  await signUp(page)
  for (const weight_kg of weights) await send(page, '/sets', { exercise_id: 1, weight_kg, reps: 5 })
  await page.reload()
  await page.locator('.plan-item.done').click()
  await expect(page.locator('.logged-set')).toHaveCount(weights.length)
}

const openEdit = async (page: Page, text: string) => {
  await page.locator('.logged-set', { hasText: text }).click()
  await page.getByRole('button', { name: 'תקן' }).click()
  await expect(dialog(page)).toBeVisible()
}

test('a typo is corrected during the workout, and the record moves', async ({ page }) => {
  await training(page, 50, 500, 60)
  await expect(page.locator('.logged-set', { hasText: '500' }).locator('.record')).toHaveCount(1)
  await openEdit(page, '500')
  await expect(weight(page)).toHaveValue('500')
  // Nothing to save until a number changes
  await expect(save(page)).toBeDisabled()
  await weight(page).fill('55')
  await dialog(page).getByRole('button', { name: 'יותר חזרות' }).click()
  await save(page).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.logged-set', { hasText: '55 × 6' })).toHaveCount(1)
  await expect(page.locator('.logged-set', { hasText: '60' }).locator('.record')).toHaveCount(1)
  await expect(page.locator('.toast')).toHaveCount(0)
  expect(await sets(page)).toEqual([[50, 5], [55, 6], [60, 5]])
})

test('a finished workout is corrected from the history', async ({ page }) => {
  await signUp(page)
  const { workout_id } = await send(page, '/sets', { exercise_id: 1, weight_kg: 600, reps: 5 })
  await send(page, `/workouts/${workout_id}/end`)
  await page.goto('/history')
  await page.locator('a[href^="/history/"]').first().click()
  await page.locator('.exercise-line summary').click()
  await page.locator('.day-set').click()
  await page.getByRole('button', { name: 'תקן' }).click()
  await weight(page).fill('60')
  await save(page).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.day-set')).toContainText('60 ק״ג')
  // The total of the workout is counted again
  await expect(page.locator('.day-workout header')).toContainText('300')
})

test('a failure keeps the numbers, and trying again saves them', async ({ page }) => {
  await training(page, 50)
  await openEdit(page, '50')
  await page.route('**/sets/*', (route) => route.request().method() === 'PATCH' ? route.abort() : route.continue())
  await weight(page).fill('52.5')
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toBeVisible()
  await expect(weight(page)).toHaveValue('52.5')
  await page.unroute('**/sets/*')
  await save(page).click()
  await expect(page.locator('.logged-set', { hasText: '52.5' })).toHaveCount(1)
  expect(await sets(page)).toEqual([[52.5, 5]])
})

test('a wrong number is explained, and closing changes nothing', async ({ page }) => {
  await signUp(page)
  // Done with a barbell, so an empty weight means it was forgotten
  const squat = await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    return (await (await api('/exercises')).json()).find((exercise: { name: string }) => exercise.name === 'Barbell Squat').id
  })
  await send(page, '/sets', { exercise_id: squat, weight_kg: 50, reps: 5 })
  await page.reload()
  await page.locator('.plan-item.done').click()
  await openEdit(page, '50')
  await weight(page).fill('700')
  await expect(dialog(page).locator('.form-hint')).toContainText('600')
  await expect(save(page)).toBeDisabled()
  await weight(page).fill('')
  await expect(save(page)).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  expect(await sets(page)).toEqual([[50, 5]])
})

test('a double tap on save sends one correction', async ({ page }) => {
  await training(page, 50)
  await openEdit(page, '50')
  let sent = 0
  await page.route('**/sets/*', async (route) => {
    if (route.request().method() === 'PATCH') sent++
    await new Promise((done) => setTimeout(done, 300))
    await route.continue()
  })
  await weight(page).fill('55')
  await save(page).dblclick()
  await expect(page.locator('.logged-set', { hasText: '55' })).toHaveCount(1)
  expect(sent).toBe(1)
})

test('when the login ended meanwhile, the window does not cover the login form', async ({ page }) => {
  await training(page, 50)
  await openEdit(page, '50')
  await page.route('**/sets/*', (route) => route.request().method() === 'PATCH' ? route.fulfill({ status: 401, body: '{}' }) : route.continue())
  await weight(page).fill('55')
  await save(page).click()
  await expect(page.locator('input[type=password]')).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
})
