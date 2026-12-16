import { expect, test } from '@playwright/test'

test('a slow first answer says the server is waking up, and the message leaves with the answer', async ({ page }) => {
  await page.route('**/me', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 6000))
    await route.continue()
  })
  await page.goto('/?auth=signup')
  await expect(page.locator('.server-waking')).toBeVisible()
  await expect(page.locator('.server-waking')).toBeHidden()
})
