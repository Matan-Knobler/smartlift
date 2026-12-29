import { expect, test, type Page } from '@playwright/test'

const loaded = (page: Page, selector: string) =>
  expect.poll(() => page.locator(selector).first().evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)

test('the exercise photos load, and nothing comes from another site', async ({ page }) => {
  const elsewhere: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') elsewhere.push(request.url())
  })

  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`photos${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await loaded(page, '.area-photo')
  await page.locator('.search-input').fill('סקוואט')
  await loaded(page, '.picker-option .thumb img')
  await page.locator('.picker-info').first().click()
  await loaded(page, '.details-photos img')

  expect(elsewhere).toEqual([])
})
