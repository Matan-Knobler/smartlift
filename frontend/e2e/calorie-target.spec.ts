import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'

async function openFood(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`calorie${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.request.put(`${API}/profile`, { data: { birth_year: 1996, sex: 'male', height_cm: 180, weight_kg: 80, goal: 'cut' } })
  await page.locator('.bottom-nav').getByRole('link', { name: 'תזונה' }).click()
}

test('a new user sees when the check is, and can weigh in from there', async ({ page }) => {
  await openFood(page)
  const row = page.locator('.calorie-row')
  await expect(row).toContainText('בדיקת יעד בעוד 28 ימים')
  await row.getByRole('button', { name: 'נשקלתי היום' }).click()
  await row.getByRole('spinbutton').fill('79.4')
  await row.getByRole('button', { name: 'שמור' }).click()
  await expect(row.getByRole('spinbutton')).toHaveCount(0)
  await expect.poll(async () => (await (await page.request.get(`${API}/profile`)).json()).weight_kg).toBe(79.4)
})

// A real suggestion needs weeks of weighings, so here the server's answers are made up
test('a suggestion can be accepted and taken back', async ({ page }) => {
  const nothing = {
    days_left: 0, weighings_left: 0, food_days_left: 0, change_kcal: 0, new_kcal: null, since: null,
    weights: [], rate: null, wanted_rate: null, eaten_kcal: null, can_undo: false,
  }
  const proposal = {
    ...nothing, status: 'proposal', change_kcal: -150, new_kcal: 2250, weights: [['2026-01-01', 80], ['2026-01-29', 79.8]],
    rate: -0.0006, wanted_rate: [-0.01, -0.005],
  }
  let current: object = proposal
  const replies: unknown[] = []
  await page.route('**/nutrition/calorie-check?*', (route) => {
    const method = route.request().method()
    if (method === 'POST') {
      replies.push(route.request().postDataJSON())
      current = { ...nothing, status: 'waiting', days_left: 28, can_undo: true }
    }
    if (method === 'DELETE') current = proposal
    return route.fulfill({ json: current })
  })
  await openFood(page)

  const card = page.locator('.calorie-card')
  await expect(card).toContainText('אתה יורד לאט מהמתוכנן')
  await expect(card).toContainText('2,250')
  await card.getByRole('button', { name: 'עדכן את היעד' }).click()
  await expect(card).toHaveCount(0)
  await expect(page.locator('.calorie-row')).toContainText('נבדוק שוב בעוד 28 ימים')
  expect(replies).toEqual([{ accepted: true, change_kcal: -150 }])

  await page.locator('.calorie-row').getByRole('button', { name: 'ביטול' }).click()
  await expect(card).toBeVisible()
})

test('on pace: a cheer once in two weeks, in the words of a woman, and the graph behind a tap', async ({ page }) => {
  await page.route('**/nutrition/calorie-check?*', (route) => route.fulfill({ json: {
    status: 'on_track', days_left: 0, weighings_left: 0, food_days_left: 0, change_kcal: 0, new_kcal: null,
    since: '2026-01-01', weights: [['2026-01-01', 80], ['2026-01-15', 79], ['2026-01-29', 77.6]],
    rate: -0.0076, wanted_rate: [-0.01, -0.005], eaten_kcal: 2300, can_undo: false, female: true,
  } }))
  await openFood(page)
  const praise = page.locator('.calorie-praise')
  await expect(praise).toHaveText('את בכיוון הנכון, כל הכבוד!')
  // It leaves by itself
  await expect(praise).toHaveCount(0, { timeout: 7000 })

  await page.getByRole('button', { name: 'איך חישבנו?' }).click()
  await expect(page.locator('.calorie-graph svg circle')).toHaveCount(3)

  const reopen = async () => {
    await page.reload()
    await page.locator('.bottom-nav').getByRole('link', { name: 'תזונה' }).click()
    await expect(page.locator('.calorie-row')).toContainText('את בקצב הנכון')
  }
  await reopen()
  await expect(praise).toHaveCount(0)
  // Two weeks later it may come again
  await page.evaluate(() => localStorage.setItem('caloriePraisedOn', '2020-01-01'))
  await reopen()
  await expect(praise).toBeVisible()
})

test('at the lowest target it says so, with what can be done behind a tap', async ({ page }) => {
  await page.route('**/nutrition/calorie-check?*', (route) => route.fulfill({ json: {
    status: 'on_track', limit: 'lowest', days_left: 0, weighings_left: 0, food_days_left: 0, change_kcal: 0, new_kcal: null,
    since: '2026-01-01', weights: [['2026-01-01', 80], ['2026-01-15', 80], ['2026-01-29', 79.9]],
    rate: -0.0003, wanted_rate: [-0.01, -0.005], eaten_kcal: 2200, can_undo: false, female: false,
  } }))
  await openFood(page)
  const row = page.locator('.calorie-row')
  await expect(row).toContainText('היעד בגבול התחתון שלנו, לא נוריד אותו עוד')
  await expect(row).not.toContainText('להוסיף הליכה')
  await row.getByRole('button', { name: 'איך חישבנו?' }).click()
  await expect(row).toContainText('להוסיף הליכה')
  if (process.env.SHOT) await row.screenshot({ path: process.env.SHOT })
})
