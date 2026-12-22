import { expect, test } from '@playwright/test'

test('a user sets and deletes a body weight goal', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`goals${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.goto('/goals')
  await page.getByLabel('יעד (ק"ג)').fill('75')
  await page.getByRole('button', { name: 'שמור', exact: true }).click()
  await expect(page.getByRole('button', { name: 'מחק את המטרה' })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('יעד (ק"ג)')).toHaveValue('75')
  await page.getByRole('button', { name: 'מחק את המטרה' }).click()
  await expect(page.getByLabel('יעד (ק"ג)')).toHaveValue('')
})
