import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`profile${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('password123')
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('heading', { name: 'כמה פרטים עליך' })).toBeVisible()
}

test('a new user fills in the profile and it is saved', async ({ page }) => {
  await signUp(page)
  await page.getByLabel('שם').fill('מתן')
  await page.getByLabel('שנת לידה').fill('2000')
  await page.getByLabel('מין').selectOption('undisclosed')
  await page.getByLabel('גובה').fill('178')
  await page.getByLabel('משקל').fill('80.5')
  await page.getByLabel('מטרה').selectOption('bulk')
  await page.getByRole('button', { name: 'שמירה' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(saved).toEqual({ name: 'מתן', birth_year: 2000, sex: 'undisclosed', height_cm: 178, weight_kg: 80.5, goal: 'bulk' })
})

test('a new user can skip the profile', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(Object.values(saved).every((value) => value === null)).toBe(true)
})
