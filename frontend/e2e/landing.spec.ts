import { expect, test } from '@playwright/test'

for (const page of [
  { path: '/welcome/index.html', back: 'כואב לך הגב?', instead: 'במקום סקוואט עם מוט', record: 'שיא חדש' },
  { path: '/welcome/en/index.html', back: 'Sore back?', instead: 'Instead of Barbell Squat', record: 'new record' },
]) {
  test(`${page.path}: the plan changes with what hurts, and a set can be tried`, async ({ page: tab }) => {
    const failed: string[] = []
    tab.on('pageerror', (error) => failed.push(error.message))
    await tab.goto(page.path)
    // Two of the five exercises load the shoulder, which is the example the page opens with
    await expect(tab.locator('.plan small')).toHaveCount(2)

    await tab.locator('[data-area=lower_back]').click()
    await expect(tab.locator('h1 span')).toHaveText(page.back)
    await expect(tab.locator('.plan li').first()).toContainText(page.instead)
    await expect(tab.locator('.areas [aria-pressed=true]')).toHaveCount(1)
    await tab.locator('[data-area=none]').click()
    await expect(tab.locator('.plan small')).toHaveCount(0)
    // Every photo on the page is really there
    await expect.poll(() => tab.locator('.plan img').evaluateAll((images) => images.every((image) => (image as HTMLImageElement).naturalWidth > 0))).toBe(true)

    await tab.locator('[data-field=weight]').last().click()
    await tab.locator('#add-set').click()
    await expect(tab.locator('.sets .record')).toContainText(page.record)
    await expect(tab.locator('[data-show=count]')).toHaveText('4')
    await expect(tab.locator('[data-show=rest]')).toHaveText(/1:(30|2\d)/)
    expect(failed).toEqual([])
  })
}

test('every part of the landing page shows up when it is scrolled to', async ({ page }) => {
  await page.goto('/welcome/index.html')
  // Below the screen there is something waiting, and at the end nothing is left hidden
  await expect(page.locator('.wait').first()).toBeAttached()
  for (const part of ['.log', '.week', '.end h2', '.end .cta']) {
    await page.locator(part).scrollIntoViewIfNeeded()
    await expect(page.locator(part)).toHaveCSS('opacity', '1')
  }
  await page.mouse.wheel(0, 5000)
  await expect(page.locator('.wait')).toHaveCount(0)
})

test('with less motion asked for, nothing on the landing page waits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/welcome/index.html')
  await expect(page.locator('.plan li')).toHaveCount(5)
  await expect(page.locator('.wait')).toHaveCount(0)
})
