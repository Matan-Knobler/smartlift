import { createServer, type Server } from 'node:http'
import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'

// Plays the Google script that sends the emails (mailer/Code.gs): the server posts to it, and the test reads the letter
const letters: { secret: string; email: string; code: string; language: string }[] = []
let mailbox: Server
test.beforeAll(async () => {
  mailbox = createServer((request, response) => {
    let body = ''
    request.on('data', (part) => { body += part })
    request.on('end', () => {
      letters.push(JSON.parse(body))
      response.end('sent')
    })
  })
  await new Promise<void>((ready) => mailbox.listen(8025, ready))
})
test.afterAll(() => { mailbox.close() })
// One mailbox, so one test at a time
test.describe.configure({ mode: 'serial' })

// Signs up, asks for a code and returns the email and the code
async function askForCode(page: Page) {
  const email = `forgot${Date.now()}@example.com`
  await page.request.post(`${API}/users`, { data: { email, password: 'lift-test-pass-9', role: 'trainee' } })
  await page.goto('/?auth=login')
  await page.getByLabel('אימייל').fill(email)
  await page.getByRole('button', { name: 'שכחתי סיסמה' }).click()
  // What was typed is not asked for again
  await expect(page.getByLabel('אימייל')).toHaveValue(email)
  await page.getByRole('button', { name: 'שלח לי קוד' }).click()
  await expect(page.getByRole('status').filter({ hasText: email })).toBeVisible()
  await expect.poll(() => letters.filter((letter) => letter.email === email).length).toBe(1)
  const letter = letters.find((one) => one.email === email)!
  expect(letter.language).toBe('he')
  return { email, code: letter.code }
}

test('someone who forgot the password chooses a new one with the emailed code', async ({ page }) => {
  const { email, code } = await askForCode(page)
  await expect(page.getByText('בדוק בספאם')).toBeVisible()
  // A phone may reload the page while the user reads the email
  await page.reload()
  const save = page.getByRole('button', { name: 'שמור סיסמה' })

  await page.getByLabel('קוד בן 8 ספרות').fill(code.slice(1))
  await page.getByLabel('סיסמה חדשה').fill('new-lift-pass-10')
  await save.click()
  await expect(page.getByRole('alert')).toContainText('8 ספרות')

  await page.getByLabel('קוד בן 8 ספרות').fill(String((Number(code) + 1) % 10 ** 8).padStart(8, '0'))
  await save.click()
  await expect(page.getByRole('alert')).toContainText('הקוד שגוי')

  // The whole email pasted, with its other numbers: only the code stays
  await page.getByLabel('קוד בן 8 ספרות').fill(`הקוד שלך לבחירת סיסמה חדשה ב-SmartLift: ${code.slice(0, 4)}-${code.slice(4)} הוא עובד במשך 30 דקות`)
  await expect(page.getByLabel('קוד בן 8 ספרות')).toHaveValue(`${code.slice(0, 4)}-${code.slice(4)}`)

  // As it looks in the email, with spaces from copying
  await page.getByLabel('קוד בן 8 ספרות').fill(` ${code.slice(0, 4)}-${code.slice(4)} `)
  await page.getByLabel('סיסמה חדשה').fill('password123')
  await save.click()
  await expect(page.getByRole('alert')).toContainText('נפוצה מדי')
  await page.getByLabel('סיסמה חדשה').fill('new-lift-pass-10')
  await page.getByLabel('הצג סיסמה').check()
  await expect(page.getByLabel('סיסמה חדשה')).toHaveAttribute('type', 'text')
  await save.click()
  await expect(page.getByText('הסיסמה נשמרה')).toBeVisible()
  await page.getByRole('button', { name: 'התחבר', exact: true }).click()

  await expect(page.getByLabel('אימייל')).toHaveValue(email)
  await page.getByLabel('סיסמה', { exact: true }).fill('new-lift-pass-10')
  await page.getByRole('button', { name: 'התחבר', exact: true }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('the code is typed on a number keyboard, which has no dash', async ({ page }) => {
  const { code } = await askForCode(page)
  const box = page.getByLabel('קוד בן 8 ספרות')
  await box.pressSequentially(code)
  await expect(box).toHaveValue(`${code.slice(0, 4)}-${code.slice(4)}`)
  // Deleting goes back over the dash
  for (let i = 0; i < 4; i++) await box.press('Backspace')
  await expect(box).toHaveValue(code.slice(0, 4))
  await box.pressSequentially(code.slice(4))
  // Correcting a digit in the middle leaves the cursor there
  await box.press('Home')
  await box.press('Delete')
  await box.pressSequentially(code[0])
  expect(await box.evaluate((input: HTMLInputElement) => input.selectionStart)).toBe(1)

  // Shown and hidden again, the password stays as typed
  const password = page.getByLabel('סיסמה חדשה')
  await password.fill('new-lift-pass-10')
  for (const type of ['text', 'password', 'text']) {
    await page.getByLabel('הצג סיסמה').click()
    await expect(password).toHaveAttribute('type', type)
    await expect(password).toHaveValue('new-lift-pass-10')
  }
  await page.getByRole('button', { name: 'שמור סיסמה' }).click()
  await expect(page.getByText('הסיסמה נשמרה')).toBeVisible()
})

test('the code screen leads to a new code, and back to a normal login', async ({ page }) => {
  const { email } = await askForCode(page)
  await page.getByRole('button', { name: 'שלח קוד חדש' }).click()
  // Can be corrected before asking again
  await expect(page.getByLabel('אימייל')).toHaveValue(email)
  await page.getByRole('button', { name: 'שלח לי קוד' }).click()
  await page.getByRole('button', { name: 'חזרה להתחברות' }).click()
  await page.getByLabel('סיסמה', { exact: true }).fill('lift-test-pass-9')
  await page.getByRole('button', { name: 'התחבר', exact: true }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  // Nothing is left waiting for a code
  expect(await page.evaluate(() => localStorage.getItem('resetCode'))).toBeNull()
})

test('when no email can be sent, the screen says who to write to', async ({ page }) => {
  await page.route(`${API}/password-reset`, (route) => route.fulfill({
    status: 501, body: '{}', headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' },
  }))
  await page.goto('/?auth=login')
  await page.getByRole('button', { name: 'שכחתי סיסמה' }).click()
  await page.getByLabel('אימייל').fill('someone@example.com')
  await page.getByRole('button', { name: 'שלח לי קוד' }).click()
  await expect(page.getByRole('alert').getByRole('link')).toHaveAttribute('href', /^mailto:/)
})

test('after strangers used up the emails, the owner still gets a code', async ({ page, request }) => {
  const email = `owner${Date.now()}@example.com`
  const received = () => letters.filter((letter) => letter.email === email).length
  await page.goto('/?auth=signup')
  await page.getByLabel('אימייל').fill(email)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('button', { name: 'דלג' })).toBeVisible()
  // Logged out, as someone who has to log in again and forgot the password
  await page.request.post(`${API}/logout`)

  // request has no cookies, like a browser that never logged in. All at the same moment, so they race each other
  const ask = () => request.post(`${API}/password-reset`, { data: { email, language: 'he' } })
  await Promise.all(Array.from({ length: 20 }, ask))
  await expect.poll(received).toBe(3)

  await page.goto('/?auth=login')
  await page.getByRole('button', { name: 'שכחתי סיסמה' }).click()
  await page.getByLabel('אימייל').fill(email)
  await page.getByRole('button', { name: 'שלח לי קוד' }).click()
  await expect.poll(received).toBe(4)
})
