import { expect, test, type Page } from '@playwright/test'

// The card that suggests adding the site to the home screen: only on a phone, and only after a saved set
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36'

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`install${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

async function oneWorkout(page: Page) {
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.search-input').fill('Barbell Squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('8')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  const ended = page.waitForResponse((response) => response.url().includes('/end'))
  await page.locator('.workout-end').click()
  await ended
}

const card = (page: Page) => page.locator('.install-card')

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE, viewport: { width: 390, height: 664 } })

  test('the card waits for the first saved set, and closing it is remembered', async ({ page }) => {
    await signUp(page)
    await expect(card(page)).toHaveCount(0)
    await oneWorkout(page)
    await card(page).getByRole('button', { name: 'התקנת האפליקציה' }).click()
    await expect(card(page)).toContainText('שיתוף')
    await card(page).getByRole('button', { name: 'סגירה' }).click()
    await expect(card(page)).toHaveCount(0)
    await page.reload()
    await expect(page.locator('.workout-start')).toBeVisible()
    await expect(card(page)).toHaveCount(0)
  })
})

test.describe('a week later', () => {
  test.use({ userAgent: IPHONE, viewport: { width: 390, height: 664 } })

  test('a card that was ignored is gone', async ({ page }) => {
    await signUp(page)
    await oneWorkout(page)
    await expect(card(page)).toBeVisible()
    await page.evaluate(() => localStorage.setItem('installCardSince', String(Date.now() - 8 * 24 * 60 * 60 * 1000)))
    await page.reload()
    await expect(page.locator('.workout-start')).toBeVisible()
    await expect(page.locator('.week-card').first()).toBeAttached()
    await expect(card(page)).toHaveCount(0)
  })
})

test.describe('on Android', () => {
  test.use({ userAgent: ANDROID, viewport: { width: 390, height: 664 } })

  test('the browser offer becomes a button that installs', async ({ page }) => {
    await signUp(page)
    await oneWorkout(page)
    const open = card(page).getByRole('button', { name: 'התקנת האפליקציה' })
    await open.click()
    await expect(card(page)).toContainText('תפריט')
    await page.evaluate(() => {
      const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => { document.documentElement.dataset.prompted = 'yes' },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      })
      window.dispatchEvent(offer)
    })
    await open.click()
    await expect(card(page)).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.dataset.prompted)).toBe('yes')
  })
})

test('a computer gets no card', async ({ page }) => {
  await signUp(page)
  await oneWorkout(page)
  await expect(page.locator('.week-card').first()).toBeAttached()
  await expect(card(page)).toHaveCount(0)
})

test('the manifest and its icons are there', async ({ page }) => {
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest.display).toBe('standalone')
  for (const icon of manifest.icons) {
    expect((await page.request.get(icon.src)).headers()['content-type']).toBe('image/png')
  }
})
