import { expect, test, type Page } from '@playwright/test'

// A rep range in a program: the editor starts with 6-10, the workout shows it and goes on from last time.
// Needs the server running, like workout.spec.ts

test.use({ viewport: { width: 390, height: 844 } })

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`range${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

async function add(page: Page, name: string) {
  await page.getByRole('button', { name: 'הוסף תרגיל' }).click()
  await page.locator('.search-input').fill(name)
  await page.locator('.picker-option').first().click()
}

test('an added exercise is one ready line, and the next one copies what was chosen', async ({ page }) => {
  await signUp(page)
  await page.goto('/programs')
  await page.getByRole('button', { name: 'בנה תוכנית' }).click()
  await page.getByRole('textbox', { name: 'שם התוכנית' }).fill('Range')
  await page.getByRole('textbox', { name: 'שם היום' }).fill('Day')
  await add(page, 'Barbell Squat')
  const rows = page.locator('.program-exercise-closed')
  await expect(rows.first()).toContainText('3 × 6–10')
  // Nothing was typed and it can already be saved
  await expect(page.getByRole('button', { name: 'שמור תוכנית' })).toBeEnabled()

  await rows.first().click()
  await page.locator('.rep-ranges button').first().click()
  await add(page, 'Pullups')
  await expect(rows.first()).toContainText('3 × 4–6')

  // "Other": a single number, then a range that goes down and can't be saved
  await rows.first().click()
  const open = page.locator('.program-exercise').last()
  await open.locator('.rep-ranges button').last().click()
  await open.getByRole('spinbutton', { name: 'עד (לא חובה)' }).fill('')
  await open.getByRole('spinbutton', { name: 'חזרות', exact: true }).fill('12')
  await open.getByRole('button', { name: 'סגור' }).click()
  await expect(rows.first()).toContainText('3 × 12')
  await rows.first().click()
  await open.getByRole('spinbutton', { name: 'עד (לא חובה)' }).fill('10')
  await expect(page.locator('.program-missing')).toContainText('המספר השני')
  await expect(page.getByRole('button', { name: 'שמור תוכנית' })).toBeDisabled()
  await page.screenshot({ path: 'test-results/rep-range-editor.png', fullPage: true })

  // At the narrowest phone nothing sticks out
  await page.setViewportSize({ width: 320, height: 700 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.screenshot({ path: 'test-results/rep-range-320.png', fullPage: true })
})

test('the workout shows the range, goes on from last time, and offers weight at the top', async ({ page }) => {
  await signUp(page)
  // Two exercises with a range, and a finished workout with 8 reps in the first and 10 in the second
  await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const send = (method: string, path: string, body?: object) => api(path, {
      method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    }).then((response: Response) => response.json())
    const all: { id: number; name: string }[] = await (await api('/exercises')).json()
    const ids = ['Barbell Squat', 'Barbell Deadlift'].map((name) => all.find((one) => one.name === name)!.id)
    const program = await send('POST', '/programs', {
      name: 'Range',
      days: [{ name: 'Day', exercises: ids.map((id) => ({ exercise_id: id, sets: 3, reps: 6, reps_max: 10, weight_kg: 60 })) }],
    })
    const workout = await send('POST', '/workouts')
    await send('PUT', `/workouts/${workout.id}/plan`, { program_day_id: program.days[0].id, marked_done: [] })
    for (const [index, reps] of [8, 10].entries()) {
      for (let set = 0; set < 3; set++) await send('POST', '/sets', { exercise_id: ids[index], weight_kg: 60, reps })
    }
    await send('POST', `/workouts/${workout.id}/end`)
  })
  await page.reload()
  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: /^Day/ }).click()
  const fields = page.locator('.stepper-row input')
  await expect(fields.nth(1)).toHaveValue('8')
  await expect(page.locator('.plan-item').first()).toContainText('6–10')

  await page.locator('.plan-item').nth(1).click()
  await expect(fields.nth(1)).toHaveValue('10')
  const card = page.locator('.ready')
  await expect(card).toContainText('ראש הטווח')
  await page.screenshot({ path: 'test-results/rep-range-workout.png', fullPage: true })
  await card.getByRole('button', { name: 'עוד משקל' }).click()
  await expect(fields.nth(1)).toHaveValue('6')
})
