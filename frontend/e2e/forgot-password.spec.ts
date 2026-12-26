import { createServer, type Server } from 'node:http'
import { expect, test } from '@playwright/test'

const API = 'http://localhost:8000'

// Plays the Google script that sends the emails (mailer/Code.gs): the server posts to it, and the test reads the letter
const letters: { secret: string; email: string; token: string; language: string }[] = []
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

test('someone who forgot the password chooses a new one from the email', async ({ page }) => {
  const email = `forgot${Date.now()}@example.com`
  await page.request.post(`${API}/users`, { data: { email, password: 'lift-test-pass-9', role: 'trainee' } })
  await page.goto('/?auth=login')
  await page.getByLabel('אימייל').fill(email)
  await page.getByRole('button', { name: 'שכחתי סיסמה' }).click()
  // What was typed is not asked for again
  await expect(page.getByLabel('אימייל')).toHaveValue(email)
  await page.getByRole('button', { name: 'שלח לי קישור' }).click()
  await expect(page.getByRole('status').filter({ hasText: email })).toBeVisible()
  await expect.poll(() => letters.filter((letter) => letter.email === email).length).toBe(1)
  const { token, language } = letters.find((letter) => letter.email === email)!
  expect(language).toBe('he')

  await page.goto(`/reset#${token}`)
  await page.getByLabel('סיסמה חדשה').fill('password123')
  await page.getByRole('button', { name: 'שמור סיסמה' }).click()
  await expect(page.getByRole('alert')).toContainText('נפוצה מדי')
  await page.getByLabel('סיסמה חדשה').fill('new-lift-pass-10')
  await page.getByLabel('הצג סיסמה').check()
  await expect(page.getByLabel('סיסמה חדשה')).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'שמור סיסמה' }).click()
  await page.getByRole('link', { name: 'התחבר' }).click()

  await page.getByLabel('אימייל').fill(email)
  await page.getByLabel('סיסמה', { exact: true }).fill('new-lift-pass-10')
  await page.getByRole('button', { name: 'התחבר' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  // The same link again: refused, with a way to ask for a new one
  await page.goto('about:blank')
  await page.goto(`/reset#${token}`)
  await page.getByLabel('סיסמה חדשה').fill('third-lift-pass-11')
  await page.getByRole('button', { name: 'שמור סיסמה' }).click()
  await expect(page.getByText('הקישור כבר לא עובד')).toBeVisible()
})

test('a dead link leads to asking for a new one', async ({ page }) => {
  await page.goto('/reset')
  await page.getByRole('link', { name: 'שלח קישור חדש' }).click()
  await expect(page.getByRole('button', { name: 'שלח לי קישור' })).toBeVisible()
})

test('when no email can be sent, the screen says who to write to', async ({ page }) => {
  await page.route(`${API}/password-reset`, (route) => route.fulfill({
    status: 501, body: '{}', headers: { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' },
  }))
  await page.goto('/?auth=forgot')
  await page.getByLabel('אימייל').fill('someone@example.com')
  await page.getByRole('button', { name: 'שלח לי קישור' }).click()
  await expect(page.getByRole('alert').getByRole('link')).toHaveAttribute('href', /^mailto:/)
})
