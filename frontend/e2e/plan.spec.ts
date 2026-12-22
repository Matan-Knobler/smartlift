import { expect, test } from '@playwright/test'

// The program is sent straight to the server here, the screen under test is the workout that follows it
const API = 'http://localhost:8000'

test('a workout follows the program: choose a day, the form fills, and it moves to the next exercise', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`plan${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const [first, second] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [
    { exercise_id: first.id, sets: 1, reps: 8, weight_kg: 40 },
    { exercise_id: second.id, sets: 2, reps: 12, weight_kg: 15 },
  ]
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises }] } })

  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day A' }).click()
  const inputs = page.locator('.add-form input')
  await expect(inputs.first()).toHaveValue('40')
  await expect(inputs.last()).toHaveValue('8')

  await page.locator('.add-form .primary-button').click()
  await expect(inputs.first()).toHaveValue('15')
  await expect(inputs.last()).toHaveValue('12')

  // Everything planned for today, with what is already done. A reload keeps the choice
  await page.reload()
  await page.locator('.plan-head').click()
  await expect(page.locator('.plan-item')).toHaveCount(2)
  await expect(page.locator('.plan-item.done')).toHaveCount(1)

  // On a short screen a tap on an exercise brings the add button into view
  await page.setViewportSize({ width: 390, height: 420 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator('.add-form .primary-button')).not.toBeInViewport()
  await page.locator('.plan-item').nth(1).click()
  await expect(page.locator('.add-form .primary-button')).toBeInViewport({ ratio: 1 })
})

test('the title says what is planned for today', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`title${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  const title = page.locator('.greeting')
  // Nothing planned and nothing trained yet
  await expect(title).toHaveText('מוכן להתאמן?זה יהיה האימון הראשון שלך')

  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [{ exercise_id: first.id, sets: 3, reps: 8, weight_kg: 40 }, { exercise_id: first.id, sets: 2, reps: 8, weight_kg: 40 }]
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'רגליים', exercises }] } })
  await page.request.put(`${API}/profile`, { data: { name: 'מתן' } })
  await page.reload()
  await expect(title.locator('h2')).toHaveText('מתן, היום יום רגליים')
  await expect(title.locator('p')).toHaveText('2 תרגילים, 5 סטים')
})

test('a ready program is previewed, chosen, and asks before replacing', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`ready${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/programs')

  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.getByRole('button', { name: /דחיפה, משיכה, רגליים/ }).click()
  await expect(page.locator('.program-card-day')).toHaveCount(3)
  await page.screenshot({ path: 'test-results/template-preview.png' })
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await expect(page.locator('.program-card h3')).toHaveText('דחיפה, משיכה, רגליים')

  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.getByRole('button', { name: /A\/B/ }).click()
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await page.getByRole('button', { name: 'החלף' }).click()
  await expect(page.locator('.program-card h3')).toHaveText('A/B')
  await expect(page.locator('.program-card-day')).toHaveCount(2)
})
