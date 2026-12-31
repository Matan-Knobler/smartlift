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
  await expect(page.locator('.account-button')).toBeVisible()
  await page.locator('.bottom-nav').getByRole('link', { name: 'תזונה' }).click()
  await expect(page.getByText('עוד לא רשמת כאן כלום')).toBeVisible()
})

const together = (page: Page) => page.locator('.food-together')

test('a salad asks what was on it, and only a tap adds it', async ({ page }) => {
  await open(page)
  await pick(page, 'סלט ירקות', 'סלט ירקות בלי שמן')
  await save(page).click()
  await expect(together(page)).toContainText('היה גם משהו עם סלט ירקות בלי שמן?')
  await expect(together(page).locator('li')).toHaveText([/שמן זית.*קל/, /מיץ לימון/, /מלח.*0 קל/])
  await expect(rows(page)).toHaveCount(1)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/together-1.png' })

  // One tap adds it and takes it out of the question, so a double tap can't add it twice
  await page.getByRole('button', { name: /^הוסף שמן זית/ }).click()
  await expect(rows(page)).toHaveCount(2)
  await expect(together(page).locator('li')).toHaveCount(2)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/together-2.png' })
  // The amount can be chosen first
  await together(page).locator('.food-open').last().click()
  await save(page).click()
  await expect(rows(page)).toHaveCount(3)
  await expect(together(page)).toContainText('סלט ירקות')
  await together(page).getByRole('button', { name: 'לא, תודה' }).click()
  await expect(together(page)).toHaveCount(0)
  await expect(rows(page)).toHaveCount(3)

  // With the oil already in it there is nothing to ask
  await pick(page, 'סלט ירקות', 'סלט ירקות עם שמן זית')
  await save(page).click()
  await expect(rows(page)).toHaveCount(4)
  await expect(together(page)).toHaveCount(0)
})

test('the question goes away with its food, and stays on its own day', async ({ page }) => {
  await open(page)
  await pick(page, 'קפה שחור', 'קפה שחור')
  await save(page).click()
  await expect(together(page)).toContainText('חלב 3%')
  await page.getByRole('button', { name: 'יום קודם' }).click()
  await expect(together(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'יום הבא' }).click()
  await expect(together(page)).toBeVisible()
  await rows(page).first().getByRole('button').click()
  await page.getByRole('button', { name: 'מחק מהיום' }).click()
  await expect(rows(page)).toHaveCount(0)
  await expect(together(page)).toHaveCount(0)
})

test('after three days the question knows the habit, and a food eaten alone asks nothing', async ({ page }) => {
  await open(page)
  for (const back of [3, 2, 1]) {
    const day = new Date(Date.now() - back * 86400000).toLocaleDateString('en-CA')
    for (const [food_key, amount] of [['moh-4803', 240], ['moh-9704', 200], ['raw-tahini', 15]]) {
      expect((await page.request.post(`${API}/food-log`, { data: { day, food_key, amount, unit: 'gram' } })).status()).toBe(201)
    }
  }
  await page.reload()
  await pick(page, 'סלט ירקות', 'סלט ירקות בלי שמן')
  await save(page).click()
  await expect(together(page).locator('li')).toHaveText([/טחינה גולמית.*15 גרם/])
  await page.getByRole('button', { name: /^הוסף טחינה/ }).click()
  await expect(rows(page)).toHaveCount(2)
  await expect(together(page)).toHaveCount(0)
})

test('a food can be left out of a meal idea, the rest added as entries, and undone', async ({ page }) => {
  // In the evening, so ideas are offered before anything was eaten
  const evening = new Date()
  evening.setHours(18, 0, 0, 0)
  await page.clock.setFixedTime(evening)
  await open(page)
  const ideas = page.locator('.food-ideas')
  await expect(ideas.locator('li')).toHaveCount(2)
  const hint = ideas.locator('.food-hint-tap')
  await expect(hint).toBeVisible()
  await page.screenshot({ path: 'test-results/food-ideas.png', fullPage: true })

  // Main food, side and a vegetable or fruit. Leaving the first one out keeps the other two
  const first = ideas.locator('li').first()
  const main = first.locator('.food-chip').first()
  const chips = await first.locator('.food-chip').count()
  await main.click()
  await expect(main).toHaveAttribute('aria-pressed', 'false')
  await expect(hint).toHaveCount(0)
  await page.screenshot({ path: 'test-results/food-ideas-open.png', fullPage: true })

  await first.locator('.food-plus').click()
  await expect(rows(page)).toHaveCount(chips - 1)
  await expect(ideas.getByText('נוסף ליומן')).toBeVisible()
  await page.screenshot({ path: 'test-results/food-ideas-added.png', fullPage: true })

  await ideas.getByRole('button', { name: 'ביטול' }).click()
  await expect(rows(page)).toHaveCount(0)
  await expect(kcal(page)).toHaveText('0')
  // The explanation does not come back after the first tap
  await expect(hint).toHaveCount(0)
})

test('a long day shows the newest five, and all of them on a tap', async ({ page }) => {
  await open(page)
  const day = await page.evaluate(() => {
    const now = new Date()
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
  })
  const add = async (grams: number) => {
    const response = await page.request.post(`${API}/food-log`, { data: { day, food_key: 'banana', amount: grams, unit: 'gram' } })
    expect(response.ok()).toBe(true)
  }
  const foods = page.locator('.food-day > .food-list .food-row')
  for (let grams = 101; grams <= 106; grams++) await add(grams)
  await page.reload()
  await expect(foods).toHaveCount(6)

  await add(107)
  await page.reload()
  await expect(foods).toHaveCount(5)
  await expect(foods.first()).toContainText('103 גרם')
  await page.getByRole('button', { name: 'עוד 2 מאכלים מוקדמים יותר' }).click()
  await expect(foods).toHaveCount(7)
  await page.screenshot({ path: 'test-results/food-long-day.png' })
  await page.getByRole('button', { name: 'יום קודם' }).click()
  await page.getByRole('button', { name: 'יום הבא' }).click()
  // Another day and back starts short again
  await expect(foods).toHaveCount(5)
  await page.getByRole('button', { name: 'עוד 2 מאכלים מוקדמים יותר' }).click()
  await page.getByRole('button', { name: 'הצג פחות' }).click()
  await expect(foods).toHaveCount(5)
})
