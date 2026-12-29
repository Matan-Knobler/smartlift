import { expect, test, type Page } from '@playwright/test'

// Looking at exercises without a workout, and the phone's back button on the program screens.
// Needs the server running, like workout.spec.ts

const API = 'http://localhost:8000'

async function openPrograms(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`look${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.locator('.bottom-nav a[href="/programs"]').click()
  await expect(page.getByRole('button', { name: 'תוכניות מוכנות' })).toBeVisible()
}

test.use({ viewport: { width: 390, height: 664 } })

test('back closes one thing at a time in the ready made programs', async ({ page }) => {
  await openPrograms(page)
  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.locator('.template-option').first().click()
  // The plan is longer than the screen, and the way back is seen without scrolling
  await expect(page.getByRole('button', { name: 'חזור' })).toBeInViewport()
  await page.locator('.program-exercise-open').first().click()
  await expect(page.locator('.details')).toBeVisible()

  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await expect(page.locator('.program-card')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.program-card')).toHaveCount(0)
  await expect(page.locator('.template-option').first()).toBeVisible()
  await page.goBack()
  await expect(page.locator('.template-option')).toHaveCount(0)
  await expect(page).toHaveURL(/\/programs$/)
  await page.goBack()
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('back closes the question about replacing, and nothing is left behind after choosing', async ({ page }) => {
  await openPrograms(page)
  const choose = page.getByRole('button', { name: 'בחר בתוכנית הזאת' })
  const pick = async () => {
    await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
    await page.locator('.template-option').first().click()
    await choose.click()
  }
  await pick()
  await expect(page.locator('.template-back')).toHaveCount(0)
  await pick()
  await expect(page.locator('.confirm-dialog')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.confirm-dialog')).toHaveCount(0)
  await expect(choose).toBeVisible()
  await choose.click()
  await page.locator('.confirm-dialog .danger-button').click()
  // Gone only when the save ended. The button itself changes its name while saving
  await expect(page.locator('.template-back')).toHaveCount(0)

  // An exercise opened from the user's own plan
  await page.locator('.program-exercise-open').first().click()
  await expect(page.locator('.details')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await expect(page).toHaveURL(/\/programs$/)
  await page.goBack()
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('the whole library can be looked through without starting a workout', async ({ page }) => {
  await openPrograms(page)
  await page.request.post(`${API}/injuries`, { data: { area: 'lower_back' } })
  await page.reload()
  await page.getByRole('button', { name: 'כל התרגילים' }).click()
  const library = page.getByRole('dialog', { name: 'כל התרגילים' })
  await expect(library.getByRole('heading', { name: 'כל התרגילים' })).toBeVisible()
  await page.screenshot({ path: 'test-results/library.png' })
  await library.locator('.search-input').fill('barbell deadlift')
  await library.locator('.picker-option').first().click()
  await expect(page.locator('.details .steps')).toBeVisible()
  // The injury is said, but there is nothing to add here
  await expect(page.locator('.details')).toContainText('מעמיס על גב תחתון')
  await expect(page.getByRole('button', { name: /^הוסף/ })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/library-exercise.png' })
  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await page.goBack()
  await page.goBack()
  await expect(library).toHaveCount(0)
  await expect(page).toHaveURL(/\/programs$/)
  expect(await (await page.request.get(`${API}/workouts/current`)).json()).toBeNull()
})

test('a coach who opens an exercise in a trainee\'s plan comes back to the trainee', async ({ page, playwright }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coachlook${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.getByRole('button', { name: 'צור קוד' }).click()
  const code = await page.locator('.coach-code b').innerText()

  const trainee = await playwright.request.newContext()
  const credentials = { email: `looked${Date.now()}@example.com`, password: 'lift-test-pass-9' }
  await trainee.post(`${API}/users`, { data: { ...credentials, role: 'trainee' } })
  await trainee.post(`${API}/login`, { data: credentials })
  await trainee.post(`${API}/coach-links`, { data: { code } })
  await page.reload()
  await page.getByRole('button', { name: /בקשת הצטרפות אחת/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'אשר' }).click()
  await page.locator('.trainee a, a.trainee').first().click()
  await expect(page).toHaveURL(/\/trainee\/\d+$/)

  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.locator('.template-option').first().click()
  await expect(page.locator('.template-back')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.template-option').first()).toBeVisible()
  await page.locator('.template-option').first().click()
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await expect(page.locator('.template-back')).toHaveCount(0)
  await page.locator('.program-exercise-open').first().click()
  await expect(page.locator('.details')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await expect(page).toHaveURL(/\/trainee\/\d+$/)
  await page.goBack()
  await expect(page.locator('.trainee')).toBeVisible()
})

const menuWays = [
  { where: 'a tab', leave: (page: Page) => page.locator('.bottom-nav a[href="/progress"]').click() },
  { where: 'the More menu', leave: async (page: Page) => {
    await page.locator('.bottom-more').click()
    await page.locator('.account-menu a[href="/profile"]').click()
  } },
]

for (const { where, leave } of menuWays) {
  test(`leaving an open program through ${where} leaves no empty steps for the back button`, async ({ page }) => {
    await openPrograms(page)
    await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
    await page.locator('.template-option').first().click()
    await expect(page.locator('.template-back')).toBeVisible()
    await leave(page)
    // The address changes a moment before the screen does
    await expect(page.locator('.programs')).toHaveCount(0)
    await page.goBack()
    await expect(page.getByRole('button', { name: 'תוכניות מוכנות' })).toBeVisible()
    // Waits until the skipped steps are over: only the program screen itself is left
    await expect.poll(() => page.evaluate(() => Boolean(history.state?.backStep))).toBe(false)
    await page.goBack()
    await expect(page.locator('.workout-start')).toBeVisible()
  })
}

test('on a laptop the menu does not cover the last button of the program screen', async ({ page }) => {
  await openPrograms(page)
  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.locator('.template-option').first().click()
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  const last = page.getByRole('button', { name: 'כל התרגילים' })
  await expect(last).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 664 })
  // Again until it fits: the page may still be changing to the new size
  await expect(async () => {
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
    const button = (await last.boundingBox())!
    const menu = (await page.locator('.bottom-nav').boundingBox())!
    expect(button.y + button.height).toBeLessThanOrEqual(menu.y)
  }).toPass({ timeout: 5000 })
})

test('while a program is being saved, back and a tap on an exercise wait for it', async ({ page }) => {
  await openPrograms(page)
  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.locator('.template-option').first().click()
  let finish = () => {}
  const waiting = new Promise<void>((resolve) => { finish = resolve })
  await page.route('**/programs', async (route) => {
    if (route.request().method() === 'POST') await waiting
    await route.continue()
  })
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await expect(page.locator('.program-actions .primary-button')).toBeDisabled()
  await page.locator('.program-exercise-open').first().click()
  await expect(page.locator('.details')).toHaveCount(0)
  await page.goBack()
  await expect(page.locator('.template-back')).toBeVisible()
  finish()
  await expect(page.locator('.template-back')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'ערוך את התוכנית' })).toBeVisible()
  await page.goBack()
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('one back that jumps over two steps does not throw the user out of the screen later', async ({ page }) => {
  await openPrograms(page)
  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.locator('.template-option').first().click()
  await expect(page.locator('.template-back')).toBeVisible()
  // What a long press on the browser's back button allows
  await page.evaluate(() => history.go(-2))
  await expect(page.locator('.template-back')).toHaveCount(0)
  await page.locator('.template-option').first().click()
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await expect(page.getByRole('button', { name: 'ערוך את התוכנית' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(history.state?.backStep))).toBe(false)
  await expect(page).toHaveURL(/\/programs$/)
  await expect(page.locator('.program-card')).toBeVisible()
})
