import { expect, test, type Page } from '@playwright/test'

// Opening the site from an icon on an iPhone's home screen: the login cookie is there, the storage is empty

const API = 'http://localhost:8000'
const PASSWORD = 'lift-test-pass-9'

// Without what playwright.config.ts puts in the storage
test.use({ storageState: { cookies: [], origins: [] } })

async function logIn(page: Page) {
  const data = { email: `icon${Date.now()}${Math.random()}@example.com`, password: PASSWORD }
  await page.request.post(`${API}/users`, { data: { ...data, role: 'trainee' } })
  expect((await page.request.post(`${API}/login`, { data })).ok()).toBe(true)
}

const fromAnIcon = (page: Page) => page.addInitScript(() => {
  const real = window.matchMedia.bind(window)
  window.matchMedia = (query) => (
    query === '(display-mode: standalone)' ? { ...real(query), matches: true } : real(query)
  )
})

test('someone logged in who opens the icon gets the app and not the landing page', async ({ page }) => {
  await logIn(page)
  await fromAnIcon(page)
  await page.goto('/')
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('an icon that was added from another screen opens that screen', async ({ page }) => {
  await logIn(page)
  await fromAnIcon(page)
  await page.goto('/history')
  await expect(page.getByRole('heading', { name: 'היסטוריה' })).toBeVisible()
  await expect(page).toHaveURL(/\/history$/)
})

test('someone who is not logged in still gets the landing page from the icon', async ({ page }) => {
  await fromAnIcon(page)
  await page.goto('/')
  await expect(page).toHaveURL(/\/welcome\/$/)
})

test('a first visit in the browser goes to the landing page without waiting for the server', async ({ page }) => {
  await page.route('**/me', () => {})
  await page.goto('/')
  await expect(page).toHaveURL(/\/welcome\/$/)
})

const LOST = 'אין חיבור כרגע'

test('a first request that fails once is sent again, without saying there is no connection', async ({ page }) => {
  await logIn(page)
  await fromAnIcon(page)
  // Whether the message ever showed, even for a moment
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('.server-down')) document.documentElement.dataset.sawDown = 'yes'
    }).observe(document, { childList: true, subtree: true })
  })
  let requests = 0
  await page.route('**/me', (route) => (requests++ === 0 ? route.abort() : route.continue()))
  await page.goto('/')
  await expect(page.getByText('טוען')).toBeVisible()
  await expect(page.locator('.workout-start')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.dataset.sawDown)).toBeUndefined()
})

test('with no connection it says so, and goes on by itself when the connection is back', async ({ page }) => {
  await logIn(page)
  await fromAnIcon(page)
  let connected = false
  await page.route('http://localhost:8000/**', (route) => (connected ? route.continue() : route.abort()))
  await page.goto('/')
  await expect(page.getByText(LOST)).toBeVisible()
  connected = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('a connection that comes back does not empty a login form being filled', async ({ page }) => {
  await logIn(page)
  await page.context().clearCookies()
  // Someone who logged in from this browser before
  await page.addInitScript(() => localStorage.setItem('loggedInBefore', '1'))
  let connected = false
  await page.route('http://localhost:8000/**', (route) => (connected ? route.continue() : route.abort()))
  await page.goto('/?auth=login')
  await expect(page.getByText(LOST)).toBeVisible()
  await page.locator('input[type=email]').fill('half@typed')
  connected = true
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(1000)
  await expect(page.locator('input[type=email]')).toHaveValue('half@typed')
})
