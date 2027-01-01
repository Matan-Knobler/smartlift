import { expect, test, type Page } from '@playwright/test'

const API = 'http://localhost:8000'
const CORS = { 'Access-Control-Allow-Origin': 'http://localhost:5173', 'Access-Control-Allow-Credentials': 'true' }

// The test server has the code switched off (the other tests sign up freely), so its answers are played here.
// What the server itself does is in backend/tests/test_sign_up_code.py
async function answerAsIfOn(page: Page) {
  const sent: { code?: string; request_id?: string; password?: string }[] = []
  await page.route(`${API}/signup-code`, (route) => route.request().method() !== 'POST' ? route.continue()
    : route.fulfill({ status: 202, json: { request_id: 'asked-here' }, headers: CORS }))
  await page.route(`${API}/users`, (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    const body = route.request().postDataJSON()
    sent.push(body)
    return body.code === '12345678' ? route.fulfill({ status: 201, json: {}, headers: CORS })
      : route.fulfill({ status: 400, json: {}, headers: CORS })
  })
  await page.route(`${API}/login`, (route) => route.request().method() !== 'POST' ? route.continue()
    : route.fulfill({ status: 401, json: {}, headers: CORS }))
  return sent
}

async function fillForm(page: Page) {
  await page.goto('/?auth=signup')
  await page.getByLabel('אימייל').fill('new@example.com')
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('status')).toContainText('new@example.com')
}

test('the account is opened with the emailed code', async ({ page }) => {
  const sent = await answerAsIfOn(page)
  await fillForm(page)
  const box = page.getByLabel('קוד בן 8 ספרות')
  const create = page.locator('button[type=submit]')

  await box.fill('1234')
  await create.click()
  await expect(page.getByRole('alert')).toContainText('8 ספרות')
  expect(sent).toHaveLength(0)

  await box.fill('00000000')
  await create.click()
  await expect(page.getByRole('alert')).toContainText('הקוד שגוי')

  await box.fill('1234-5678')
  await create.click()
  await expect.poll(() => sent.at(-1)).toMatchObject({ code: '12345678', request_id: 'asked-here', password: 'lift-test-pass-9' })
})

test('after a reload the code screen is still there, and asks for the password again', async ({ page }) => {
  const sent = await answerAsIfOn(page)
  await fillForm(page)
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await page.reload()
  await page.getByLabel('קוד בן 8 ספרות').fill('12345678')
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await expect.poll(() => sent.length).toBe(1)
  // The password was never written to the browser's storage
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('lift-test-pass-9')
})

test('asking again keeps the email, and a switched off code signs up at once', async ({ page }) => {
  await answerAsIfOn(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'שלח קוד חדש' }).click()
  await expect(page.getByLabel('אימייל')).toHaveValue('new@example.com')

  await page.unrouteAll()
  await page.getByLabel('אימייל').fill(`plain${Date.now()}@example.com`)
  await page.locator('button[type=submit]').click()
  await expect(page.getByRole('button', { name: 'דלג' })).toBeVisible()
})
