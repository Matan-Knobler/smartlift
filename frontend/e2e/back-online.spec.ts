import { expect, test, type Page } from '@playwright/test'

// "No connection" must not stay after the connection is back, and must not hide that something wasn't saved.
// Needs the server running, like workout.spec.ts

const LOST = 'אין חיבור כרגע'
const BACK = 'החיבור חזר'

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`back${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

async function startSquat(page: Page) {
  await page.locator('.workout-start').click()
  await page.locator('.search-input').fill('squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
}

async function addSet(page: Page) {
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('5')
  await page.locator('.add-form .primary-button').click()
}

test('a set that was lost with the connection is not forgotten when it comes back', async ({ page, context }) => {
  await signUp(page)
  await startSquat(page)
  await context.setOffline(true)
  await addSet(page)
  await expect(page.getByText(LOST)).toBeVisible()
  await expect(page.locator('.logged-set')).toHaveCount(0)
  await context.setOffline(false)
  await expect(page.getByText(BACK)).toBeVisible()
  await expect(page.getByText(LOST)).toBeHidden()
  // Trying again saves it, and the message goes
  await addSet(page)
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  await expect(page.getByText(BACK)).toBeHidden()
})

test('a weak signal: the phone never says it is back online', async ({ page }) => {
  await signUp(page)
  await startSquat(page)
  await page.route('**/*', (route) => (route.request().url().includes(':8000') ? route.abort() : route.continue()))
  await addSet(page)
  await expect(page.getByText(LOST)).toBeVisible()
  await page.unroute('**/*')
  await expect(page.getByText(BACK)).toBeVisible({ timeout: 12000 })
})

test('screens that opened without their data fill by themselves', async ({ page }) => {
  await signUp(page)
  await page.route('**/exercises', (route) => route.abort())
  await page.reload()
  await expect(page.getByText(LOST)).toBeVisible()
  await page.unroute('**/exercises')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(page.getByText(LOST)).toBeHidden()
  await expect(page.getByText(BACK)).toBeHidden()

  await page.route('**/nutrition/targets', (route) => route.abort())
  // The day arrives after the targets failed, and must not take the message away
  await page.route('**/food-log?*', async (route) => {
    await new Promise((resume) => setTimeout(resume, 500))
    await route.continue()
  })
  const day = page.waitForResponse('**/food-log?*')
  await page.goto('/nutrition')
  await day
  await expect(page.getByText(LOST)).toBeVisible()
  await page.unroute('**/nutrition/targets')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.getByText(LOST)).toBeHidden()
})
