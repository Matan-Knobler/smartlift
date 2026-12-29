import { expect, test, type Page } from '@playwright/test'

// A login that ends must say so, and must not end in the middle of a workout.
// Needs the server running, like workout.spec.ts

const PASSWORD = 'lift-test-pass-9'

async function signUp(page: Page) {
  const email = `end${Date.now()}${Math.random()}@example.com`
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  return email
}

// As the server answers when less than 12 hours are left
const loginIsEnding = (page: Page) => page.route('**/me', (route) => route.fulfill({ status: 401, json: {} }))

// Leaving the page and coming back to it, this much later
const comeBackAfter = async (page: Page, hours: number) => {
  await page.clock.setFixedTime(Date.now() + hours * 60 * 60 * 1000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

const ENDED = 'ההתחברות פגה'

test('opening the site after the login ended shows the login form with the reason', async ({ page }) => {
  const email = await signUp(page)
  await page.context().clearCookies()
  await page.goto('/')
  await expect(page.getByText(ENDED)).toBeVisible()
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(page.getByText(ENDED)).toBeHidden()
})

test('coming back to a page left open asks for the login before a workout', async ({ page }) => {
  await signUp(page)
  await loginIsEnding(page)
  await comeBackAfter(page, 0.5)
  await page.waitForTimeout(300)
  await expect(page.locator('.workout-start')).toBeVisible()
  await comeBackAfter(page, 2)
  await expect(page.getByText(ENDED)).toBeVisible()
})

test('a running workout is not interrupted by coming back', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await expect(page.locator('.search-input')).toBeVisible()
  await loginIsEnding(page)
  await comeBackAfter(page, 2)
  await page.waitForTimeout(300)
  await expect(page.getByText(ENDED)).toBeHidden()
  await expect(page.locator('.search-input')).toBeVisible()
})

test('a browser that logged out on purpose still goes to the landing page', async ({ page }) => {
  await signUp(page)
  await page.evaluate(() => localStorage.removeItem('loggedInBefore'))
  await page.context().clearCookies()
  await page.goto('/')
  await expect(page).toHaveURL(/\/welcome\//)
})
