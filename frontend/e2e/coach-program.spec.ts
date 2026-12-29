import { expect, test } from '@playwright/test'

// A coach trains too, so they build a program of their own on the same screen a trainee uses
test('a coach opens their own program from the menu and goes back to their workouts', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coachplan${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.getByRole('heading', { name: 'עוד אין לך מתאמנים' })).toBeVisible()

  await page.getByRole('link', { name: 'האימונים שלי' }).click()
  await page.locator('.bottom-nav').getByRole('link', { name: 'תוכנית' }).click()
  await expect(page.locator('.programs .primary-button')).toBeVisible()

  await page.locator('.bottom-nav').getByRole('link', { name: 'אימון' }).click()
  await expect(page).toHaveURL(/\/workout$/)
})
