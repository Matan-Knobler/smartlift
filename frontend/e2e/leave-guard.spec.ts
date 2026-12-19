import { expect, test } from '@playwright/test'

test('the logo leads home, and asks first while a program has unsaved changes', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`guard${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('password123')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  // Nothing changed yet: the logo goes straight home
  await page.goto('/programs')
  await page.locator('.logo-link:visible').click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(page).toHaveURL(/\/$/)

  // The editor with a change asks first, and "cancel" keeps the work
  await page.goto('/programs')
  await page.getByRole('button', { name: 'בנה תוכנית' }).click()
  await page.locator('.program-title').fill('My plan')
  await page.locator('.logo-link:visible').click()
  const dialog = page.locator('.confirm-dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'ביטול' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.program-title')).toHaveValue('My plan')

  // The account menu is guarded the same way
  await page.locator('.avatar').click()
  await page.locator('.account-menu a[href="/my-coach"]').click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'ביטול' }).click()

  // Leaving anyway goes where the logo leads
  await page.locator('.logo-link:visible').click()
  await dialog.getByRole('button', { name: 'צא בלי לשמור' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})
