import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`profile${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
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
  await page.getByRole('button', { name: 'עלייה במסה' }).click()
  await page.getByRole('button', { name: 'יושב רוב היום ומתאמן כמה פעמים בשבוע' }).click()
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(saved).toEqual({ name: 'מתן', birth_year: 2000, sex: 'undisclosed', height_cm: 178, weight_kg: 80.5, goal: 'bulk', activity: 'low_active' })
})

test('a new user can skip the profile', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(Object.values(saved).every((value) => value === null)).toBe(true)
})

test('my profile opens from the menu with the saved details, and changing one keeps the rest', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.request.put(`${API}/profile`, { data: { name: 'מתן', height_cm: 178, weight_kg: 80, goal: 'cut' } })

  await page.getByRole('button', { name: 'חשבון' }).click()
  await page.getByRole('link', { name: 'הפרופיל שלי' }).click()
  await expect(page.getByLabel('שם')).toHaveValue('מתן')
  await expect(page.getByLabel('משקל')).toHaveValue('80')
  await expect(page.getByRole('button', { name: 'חיטוב' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'דלג' })).toHaveCount(0)

  await page.getByLabel('גובה').fill('180')
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('הפרטים נשמרו')

  const saved = await (await page.request.get(`${API}/profile`)).json()
  expect(saved).toMatchObject({ name: 'מתן', height_cm: 180, weight_kg: 80, goal: 'cut' })
})

test('when the profile does not load, no empty form is shown that could erase it', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.route('**/profile', (route) =>
    route.request().resourceType() === 'document' ? route.continue() : route.fulfill({ status: 500 }))
  await page.getByRole('button', { name: 'חשבון' }).click()
  await page.getByRole('link', { name: 'הפרופיל שלי' }).click()
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לטעון את הפרופיל')
  await expect(page.getByRole('button', { name: 'שמור', exact: true })).toHaveCount(0)
})

test('the latest birth year in the forms moves with the calendar', async ({ page }) => {
  await signUp(page)
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.clock.setFixedTime(new Date('2027-01-02T12:00:00'))
  // The whole form, and the short one that asks only for what the targets are missing
  for (const address of ['/profile', '/nutrition/target']) {
    await page.goto(address)
    await expect(page.getByLabel('שנת לידה')).toHaveAttribute('max', '2013')
  }
})

test('the profile is saved with the moment the day started on this phone', async ({ browser }) => {
  const page = await browser.newPage({ timezoneId: 'Asia/Jerusalem' })
  await signUp(page)
  // Ten minutes after midnight in Israel, when the day in UTC is still the one before
  await page.clock.setFixedTime('2026-12-28T22:10:00Z')
  await page.getByLabel('משקל').fill('80')
  const sent = page.waitForRequest((request) => request.method() === 'PUT' && request.url().includes('/profile'))
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  expect(new URL((await sent).url()).searchParams.get('day_started')).toBe('2026-12-28T22:00:00.000Z')
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.close()
})
