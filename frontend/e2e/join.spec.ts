import { expect, test, type Page } from '@playwright/test'
import { expectReadableButtons } from './readable'

// A trainee joins through the coach's link, from sign-up to the coach's list

async function signUp(page: Page, name: string, role: 'מאמן' | 'מתאמן') {
  const email = `${name}${Date.now()}@example.com`
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: role, exact: true }).click()
  await page.locator('button[type=submit]').click()
  return email
}

test('a new trainee joins from the coach\'s link', async ({ page: coach, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await coach.goto('/?auth=signup')
  const coachEmail = await signUp(coach, 'dana', 'מאמן')
  await coach.getByRole('button', { name: 'דלג' }).click()
  await coach.getByRole('button', { name: 'צור קוד' }).click()
  await coach.getByRole('button', { name: 'שתף', exact: true }).click()
  await expect(coach.getByRole('img', { name: /QR/ })).toBeVisible()
  await coach.getByRole('button', { name: 'העתק קישור' }).click()
  await expect(coach.getByRole('button', { name: 'הועתק' })).toBeVisible()
  const link = await coach.evaluate(() => navigator.clipboard.readText())
  expect(link).toMatch(/\/join\/[A-Z2-9]{4}-[A-Z2-9]{4}$/)

  // Not signed up yet: the link has to survive a refresh and the sign-up
  const trainee = await (await browser.newContext()).newPage()
  await trainee.goto(link)
  await expect(trainee.getByText('קיבלת קישור ממאמן')).toBeVisible()
  await trainee.reload()
  const traineeEmail = await signUp(trainee, 'yossi', 'מתאמן')

  // Whose link it is, before anything is sent
  await expect(trainee.getByRole('heading', { name: 'להתחבר למאמן הזה?' })).toBeVisible()
  await expect(trainee.getByText(coachEmail)).toBeVisible()
  await expectReadableButtons(trainee)
  await coach.reload()
  await expect(coach.getByRole('heading', { name: 'עוד אין לך מתאמנים' })).toBeVisible()
  await expect(coach.locator('.requests-bar')).toHaveCount(0)

  await trainee.getByRole('button', { name: 'שלח בקשה' }).click()
  await expect(trainee.getByText('הבקשה נשלחה')).toBeVisible()

  await coach.reload()
  await coach.locator('.requests-bar').click()
  await coach.getByRole('dialog').getByRole('button', { name: 'אשר' }).click()
  await expect(coach.locator('.trainee')).toContainText(traineeEmail)

  // The same link again: one coach at a time
  await trainee.goto(link)
  await trainee.getByRole('button', { name: 'שלח בקשה' }).click()
  await expect(trainee.getByText('כבר יש לך מאמן')).toBeVisible()

  // A link with a code nobody has, and a coach who opens their own link
  await trainee.goto('/join/AAAA-AAAA')
  await expect(trainee.getByText('הקישור כבר לא פעיל')).toBeVisible()
  await coach.goto(link)
  await expect(coach.getByText('רק מתאמן יכול להתחבר למאמן')).toBeVisible()

  // The login ended while the page was open. They have an account, so it's the login form and not sign-up
  const other = await (await browser.newContext()).newPage()
  await other.goto(link)
  await signUp(other, 'noa', 'מתאמן')
  await expect(other.getByRole('button', { name: 'שלח בקשה' })).toBeVisible()
  await other.context().clearCookies()
  await other.getByRole('button', { name: 'שלח בקשה' }).click()
  await expect(other.getByText('ההתחברות פגה')).toBeVisible()
  await expect(other.locator('.role-option')).toHaveCount(0)

  // Every other address still opens the workout screen
  await trainee.getByRole('link', { name: 'לאימונים שלי' }).click()
  await expect(trainee.locator('.workout-start')).toBeVisible()
})

// A phone on plain Wi-Fi has no navigator.clipboard. The link stays on screen and the button must not say "copied"
test('the share window explains when copying is not available', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('/?auth=signup')
  await signUp(page, 'dana', 'מאמן')
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.getByRole('button', { name: 'צור קוד' }).click()
  await page.getByRole('button', { name: 'שתף', exact: true }).click()
  await page.getByRole('button', { name: 'העתק קישור' }).click()
  await expect(page.getByRole('status')).toContainText('ההעתקה לא זמינה')
  await expect(page.getByRole('button', { name: 'הועתק' })).toHaveCount(0)
  await expect(page.getByRole('dialog').locator('code')).toContainText('/join/')
})
