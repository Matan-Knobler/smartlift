import { expect, test } from '@playwright/test'

for (const page of [
  { path: '/welcome/', back: 'כואב לך הגב?', instead: 'במקום סקוואט עם מוט', record: 'שיא חדש' },
  { path: '/welcome/en/', back: 'Sore back?', instead: 'Instead of Barbell Squat', record: 'new record' },
]) {
  test(`${page.path}: the plan changes with what hurts, and a set can be tried`, async ({ page: tab }) => {
    const failed: string[] = []
    tab.on('pageerror', (error) => failed.push(error.message))
    await tab.goto(page.path)
    // Three of the four exercises load the shoulder, which is the example the page opens with
    await expect(tab.locator('.plan small')).toHaveCount(3)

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

test('the sets and the plates are all there once they are scrolled to', async ({ page }) => {
  await page.goto('/welcome/')
  await expect(page.locator('.wait')).toHaveCount(2)
  for (const part of ['.log', '.week']) {
    await page.locator(part).evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await expect(page.locator(`${part} li`).last()).toHaveCSS('opacity', '1')
  }
  await expect(page.locator('.bar .on').last()).toHaveCSS('opacity', '1')
  await expect(page.locator('.wait')).toHaveCount(0)
})

test('with less motion asked for, nothing on the landing page waits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/welcome/')
  await expect(page.locator('.plan li')).toHaveCount(4)
  await expect(page.locator('.wait')).toHaveCount(0)
})

test('the plates that wait outside the page do not make it scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 1040, height: 900 })
  await page.goto('/welcome/')
  // They take a moment to get there, and until then there is nothing to see
  await expect.poll(() => page.evaluate(() =>
    Math.min(...[...document.querySelectorAll('.wait .bar .on')].map((plate) => plate.getBoundingClientRect().left))
  )).toBeLessThan(-20)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})
