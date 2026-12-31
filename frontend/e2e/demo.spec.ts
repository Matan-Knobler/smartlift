import { expect, test, type Page } from '@playwright/test'

// A visitor who was never here, like someone who got the link
test.use({ storageState: { cookies: [], origins: [] } })

async function openDemo(page: Page) {
  await page.goto('/?auth=demo')
  await expect(page.locator('.demo-bar')).toBeVisible()
}

test('a visitor tries the app, moves to the coach and back, and then signs up', async ({ page }) => {
  await openDemo(page)
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.locator('.demo-switch').click()
  await expect(page.getByText('מתאמן לדוגמה').first()).toBeVisible()
  await expect(page.getByText('demo.invalid')).toHaveCount(0)

  await page.locator('.demo-switch').click()
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.locator('.demo-signup').click()
  await expect(page.locator('input[type=password]')).toBeVisible()
  await expect(page.locator('.demo-bar')).toHaveCount(0)
})

test('a demo has no password, scan or disconnect', async ({ page }) => {
  await openDemo(page)
  await page.locator('.account-button').click()
  await expect(page.locator('.account-logout')).toBeVisible()
  await expect(page.locator('.account-delete')).toHaveCount(0)
  await page.goto('/my-coach')
  await expect(page.locator('.join-email')).toHaveText('מאמן לדוגמה')
  await expect(page.locator('.leave-button')).toHaveCount(0)
  await page.goto('/nutrition')
  await expect(page.locator('.food-add')).toBeVisible()
  await expect(page.locator('.food-scan')).toHaveCount(0)
})

test('logging out of a demo leads to the landing page', async ({ page }) => {
  await openDemo(page)
  await page.locator('.account-button').click()
  await page.locator('.account-logout').click()
  await page.waitForURL(/welcome/)
})

test('a dropped request is sent again, and a failure stays on its own screen', async ({ page }) => {
  await openDemo(page)
  let drop = 1
  await page.route('**/demo/switch*', (route) => (drop-- > 0 ? route.abort() : route.continue()))
  await page.locator('.demo-switch').click()
  await expect(page.getByText('מתאמן לדוגמה').first()).toBeVisible()

  drop = 2
  await page.locator('.demo-switch').click()
  await expect(page.locator('.demo-bar .error')).toBeVisible()
  await page.locator('a[href="/workout"]').click()
  await expect(page.locator('.demo-bar .error')).toHaveCount(0)
})
