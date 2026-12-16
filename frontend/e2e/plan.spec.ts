import { expect, test } from '@playwright/test'

// The program is sent straight to the server here, the screen under test is the workout that follows it
const API = 'http://localhost:8000'

test('a workout follows the program: choose a day, the form fills, and it moves to the next exercise', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`plan${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('password123')
  await page.locator('button[type=submit]').click()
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
})
