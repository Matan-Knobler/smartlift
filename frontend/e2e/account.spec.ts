import { expect, test } from '@playwright/test'

test('a user deletes the account with the password', async ({ page }) => {
  const email = `delete${Date.now()}@example.com`
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  await page.locator('.account-button').click()
  await page.locator('.account-delete').click()
  const dialog = page.locator('.confirm-dialog')
  await dialog.locator('input[type=password]').fill('wrongpassword')
  await dialog.locator('.danger-button').click()
  await expect(dialog.getByRole('alert')).toBeVisible()

  await dialog.locator('input[type=password]').fill('lift-test-pass-9')
  await dialog.locator('.danger-button').click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.notice')).toBeVisible()

  // The account is really gone: the same login no longer works
  const answer = await page.request.post('http://localhost:8000/login', { data: { email, password: 'lift-test-pass-9' } })
  expect(answer.status()).toBe(401)
})

// A screen reader says the error by itself, without the user looking for it
test('a wrong password is announced', async ({ page }) => {
  await page.goto('/?auth=login')
  await page.locator('input[type=email]').fill(`nobody${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.login-form').getByRole('alert')).toHaveText('אימייל או סיסמה שגויים')
})
