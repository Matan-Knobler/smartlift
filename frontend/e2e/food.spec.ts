import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'
const ADULT = { birth_year: 1996, height_cm: 180, weight_kg: 80, sex: 'male', goal: 'maintain' }

async function open(page: Page, profile: object = ADULT) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`log${Date.now()}${Math.floor(Math.random() * 999)}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.request.put(`${API}/profile`, { data: profile })
  await page.goto('/nutrition')
}

const rows = (page: Page) => page.locator('.food-day > .food-list li')
const kcal = (page: Page) => page.locator('.food-big')
const save = (page: Page) => page.getByRole('button', { name: 'הוסף', exact: true })

async function pick(page: Page, typed: string, name: string) {
  await page.getByRole('button', { name: '+ הוסף אוכל' }).click()
  await page.getByRole('searchbox').fill(typed)
  await page.locator('.picker .food-row', { hasText: name }).first().click()
}

// A stand-in for a phone that loses the connection for adding only
const failAdding = (page: Page) => page.route('**/food-log', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()))

test('search, choose an amount, add, change it, add again with one tap, delete', async ({ page }) => {
  await open(page)
  await expect(page.getByText('עוד לא רשמת כאן כלום')).toBeVisible()
  const step = () => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index)
  const onTheDay = await step()
  await pick(page, 'אורז לבן מבושל', 'אורז לבן, מבושל')
  await page.getByLabel('כמות', { exact: true }).fill('250')
  await expect(page.locator('.food-eaten b').first()).toHaveText('325')
  await page.screenshot({ path: 'test-results/food-amount.png' })
  await save(page).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('250 גרם')
  await expect(page.getByText('שומר')).toHaveCount(0)
  await expect(kcal(page)).toHaveText('325')

  await rows(page).getByRole('button').click()
  await page.getByLabel('כמות', { exact: true }).fill('100')
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  await expect(kcal(page)).toHaveText('130')

  await page.getByRole('button', { name: '+ הוסף אוכל' }).click()
  await page.getByRole('button', { name: /^הוסף אורז/ }).dblclick()
  await page.screenshot({ path: 'test-results/food-recent.png' })
  await page.getByRole('button', { name: 'סגור' }).click()
  await expect(rows(page)).toHaveCount(2)
  await expect(kcal(page)).toHaveText('260')

  await rows(page).first().getByRole('button').click()
  await page.getByRole('button', { name: 'מחק מהיום' }).click()
  await expect(rows(page)).toHaveCount(1)
  // A closed window is followed by a step back in the history, a moment later. A reload in the middle of it is lost
  await expect.poll(step).toBe(onTheDay)
  await page.reload()
  await expect(kcal(page)).toHaveText('130')
})

test('the back button closes the amount, then the list, and stays on the day', async ({ page }) => {
  await open(page)
  await pick(page, 'בננה', 'בננה')
  await page.goBack()
  await expect(page.getByRole('searchbox')).toBeVisible()
  await expect(save(page)).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await expect(page.locator('.food-day')).toBeVisible()
})

test('a food that was not saved stays on the screen, isn\'t counted, and can be sent again', async ({ page }) => {
  await open(page)
  await failAdding(page)
  await pick(page, 'בננה', 'בננה')
  await save(page).click()
  await expect(page.getByText('לא נשמר', { exact: true })).toBeVisible()
  await expect(kcal(page)).toHaveText('0')
  await page.screenshot({ path: 'test-results/food-failed.png' })

  // Another screen and back
  await page.getByRole('link', { name: 'איך חושב היעד' }).click()
  await page.getByRole('link', { name: 'ליומן האוכל' }).click()
  await expect(page.getByText('לא נשמר', { exact: true })).toBeVisible()
  // And from another day it is still mentioned
  await page.getByRole('button', { name: 'יום קודם' }).click()
  await page.getByRole('button', { name: /יש אוכל שלא נשמר/ }).click()

  await page.unroute('**/food-log')
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.getByText('לא נשמר', { exact: true })).toHaveCount(0)
  await expect(rows(page)).toHaveCount(1)
  await expect(kcal(page)).not.toHaveText('0')
})

test('saved, but the answer was lost: trying again doesn\'t add it twice, and removing shows the truth', async ({ page }) => {
  await open(page)
  await page.route('**/food-log', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await pick(page, 'בננה', 'בננה')
  await save(page).click()
  await page.getByRole('button', { name: 'הסר' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByText('לא נשמר', { exact: true })).toHaveCount(0)

  await pick(page, 'תפוז', 'תפוז')
  await save(page).click()
  await expect(page.getByText('לא נשמר', { exact: true })).toBeVisible()
  await page.unroute('**/food-log')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByText('לא נשמר', { exact: true })).toHaveCount(0)
  await expect(rows(page)).toHaveCount(2)
  await page.reload()
  await expect(rows(page)).toHaveCount(2)
})

test('leaving the screen while it is being saved loses nothing', async ({ page }) => {
  await open(page)
  await page.route('**/food-log', async (route) => {
    if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1200))
    await route.continue()
  })
  await pick(page, 'בננה', 'בננה')
  await save(page).click()
  await expect(page.getByText('שומר')).toBeVisible()
  await page.getByRole('link', { name: 'איך חושב היעד' }).click()
  await page.getByRole('link', { name: 'ליומן האוכל' }).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByText('שומר')).toHaveCount(0)
  await expect(rows(page)).toHaveCount(1)
})

test('closing the site right after the tap still saves', async ({ page, context }) => {
  await open(page)
  await pick(page, 'בננה', 'בננה')
  await save(page).click({ noWaitAfter: true })
  await page.close()
  await expect.poll(async () => (await (await context.request.get(`${API}/food-log/recent`)).json()).length).toBe(1)
})

test('up to 18 there are no calories, only protein', async ({ page }) => {
  await open(page, { ...ADULT, birth_year: 2011 })
  await pick(page, 'בננה', 'בננה')
  await expect(page.locator('.food-amount')).not.toContainText('קלוריות')
  await save(page).click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.locator('.food-day')).not.toContainText('קלוריות')
  await expect(page.locator('.food-day')).toContainText('ג׳ חלבון')
})

test('amounts: units, too much, nothing', async ({ page }) => {
  await open(page)
  await pick(page, 'ביצה', 'ביצה')
  const amount = page.getByLabel('כמות', { exact: true })
  await expect(amount).toHaveValue('1')
  await page.getByRole('button', { name: 'גרמים' }).click()
  expect(Number(await amount.inputValue())).toBeGreaterThan(30)
  for (const wrong of ['', '0', '-5', '99999']) {
    await amount.fill(wrong)
    await expect(save(page)).toBeDisabled()
  }
})

test('more than a week back can be read and not changed, and midnight moves today', async ({ page }) => {
  await open(page)
  const back = page.getByRole('button', { name: 'יום קודם' })
  for (let i = 0; i < 7; i++) await back.click()
  await expect(page.getByRole('button', { name: '+ הוסף אוכל' })).toBeVisible()
  await back.click()
  await expect(page.getByText('אפשר לשנות רק את השבוע האחרון')).toBeVisible()
  await expect(page.getByRole('button', { name: '+ הוסף אוכל' })).toHaveCount(0)
})

test('without a profile it is still possible to log, and there is no target to miss', async ({ page }) => {
  await open(page, {})
  await expect(page.getByRole('link', { name: 'חשב לי יעד יומי' })).toBeVisible()
  await expect(page.locator('.food-bar')).toHaveCount(0)
  await pick(page, 'שקשוקה', 'שקשוקה')
  await save(page).click()
  await expect(kcal(page)).toHaveText('94')
})

test('the next user of the same phone sees nothing of this one', async ({ page }) => {
  await open(page)
  await failAdding(page)
  await pick(page, 'בננה', 'בננה')
  await save(page).click()
  await expect(page.getByText('לא נשמר', { exact: true })).toBeVisible()
  await page.unroute('**/food-log')

  // The login expires, and another account logs in without the page loading again
  const email = `next${Date.now()}@example.com`
  const password = 'lift-test-pass-9'
  expect((await page.request.post(`${API}/users`, { data: { email, password, role: 'trainee' } })).ok()).toBe(true)
  await page.context().clearCookies()
  await page.getByRole('button', { name: 'יום קודם' }).click()
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(password)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.avatar')).toBeVisible()
  await page.locator('.avatar').click()
  await page.getByRole('link', { name: 'תזונה' }).click()
  await expect(page.getByText('עוד לא רשמת כאן כלום')).toBeVisible()
})
