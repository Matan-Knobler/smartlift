import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'

async function signUp(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`food${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

const numbers = (page: Page) => page.locator('.nutrition-number b')

test('from the menu: only what is missing is asked for, and the rest of the profile stays', async ({ page }) => {
  await signUp(page)
  await page.request.put(`${API}/profile`, { data: { name: 'מתן', weight_kg: 80, sex: 'male', goal: 'cut' } })
  await page.locator('.avatar').click()
  await page.getByRole('link', { name: 'תזונה' }).click()
  await page.getByRole('link', { name: 'חשב לי יעד יומי' }).click()
  await expect(page.getByLabel('משקל')).toHaveCount(0)
  await page.getByLabel('שנת לידה').fill('1996')
  await page.getByLabel('גובה').fill('180')
  await page.screenshot({ path: 'test-results/nutrition-needs.png', fullPage: true })
  await page.getByRole('button', { name: 'חשב', exact: true }).click()

  await expect(numbers(page)).toHaveCount(3)
  await expect(numbers(page).nth(1)).toHaveText('160')
  await expect(page.getByText('לחיטוב הורדנו 15%')).toBeVisible()
  await expect(page.getByText('לא ציינת רמת פעילות')).toBeVisible()
  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(saved).toEqual({ name: 'מתן', birth_year: 1996, sex: 'male', height_cm: 180, weight_kg: 80, goal: 'cut', activity: null })
})

test('choosing an activity changes the calories at once, and it is saved', async ({ page }) => {
  await signUp(page)
  await page.request.put(`${API}/profile`, { data: { birth_year: 1996, height_cm: 180, weight_kg: 80, sex: 'male', goal: 'bulk' } })
  await page.goto('/nutrition/target')
  const before = await numbers(page).first().innerText()
  const high = page.getByRole('button', { name: 'על הרגליים רוב היום' })
  await high.click()
  await expect(high).toHaveAttribute('aria-pressed', 'true')
  await expect(numbers(page).first()).not.toHaveText(before)
  await expect(page.getByText('לא ציינת')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/nutrition.png', fullPage: true })
  await page.reload()
  await expect(high).toHaveAttribute('aria-pressed', 'true')

  // Saving the profile form afterwards doesn't erase it
  await page.getByRole('link', { name: 'שנה מטרה או פרטים' }).click()
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  await expect(page.locator('.profile-saved')).toHaveText('הפרטים נשמרו')
  expect((await (await page.request.get(`${API}/profile`)).json()).activity).toBe('active')
})

test('up to 18 there is protein, and no calories to chase', async ({ page }) => {
  await signUp(page)
  await page.request.put(`${API}/profile`, { data: { birth_year: 2011, height_cm: 170, weight_kg: 60, goal: 'cut' } })
  await page.goto('/nutrition/target')
  await expect(numbers(page)).toHaveCount(1)
  await expect(page.locator('.nutrition-number')).toContainText('גרם חלבון')
  await expect(page.getByText('עד גיל 18 אנחנו לא מציגים יעד קלוריות')).toBeVisible()
  await expect(page.locator('.nutrition-activity')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/nutrition-minor.png', fullPage: true })
})

test('a failed save says so and keeps the numbers', async ({ page }) => {
  await signUp(page)
  await page.request.put(`${API}/profile`, { data: { birth_year: 1996, height_cm: 180, weight_kg: 80 } })
  await page.goto('/nutrition/target')
  const before = await numbers(page).first().innerText()
  await page.route('**/profile', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 500 }) : route.continue()))
  await page.locator('.nutrition-activity').first().click()
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לשמור')
  await expect(numbers(page).first()).toHaveText(before)
})
