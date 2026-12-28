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
