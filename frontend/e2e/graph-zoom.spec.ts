import { expect, test, type Page } from '@playwright/test'

// Two fingers zoom the graph and one finger moves along it. The server's answer is made up here, because
// workouts can't be saved in the past

const DAY = 24 * 60 * 60 * 1000

async function openGraph(page: Page) {
  const points = Array.from({ length: 40 }, (_, index) => {
    const set = { weight_kg: 60 + index, reps: 8, height: 100 + index }
    return { ...set, when: new Date(Date.now() - (39 - index) * 9 * DAY).toISOString(), easy_day: false, record: null, line: set }
  })
  await page.route('**/exercises/1/progress', (route) => route.fulfill({ json: { kind: 'weight', points, injuries: [] },
    headers: { 'access-control-allow-origin': 'http://localhost:5173', 'access-control-allow-credentials': 'true' } }))
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`zoom${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.goto('/progress/exercise/1')
  await expect(page.locator('.chart')).toBeVisible()
}

// Real fingers, which the browser turns into pointer events: each list is the x of every finger, in parts of the graph's width
async function touch(page: Page, from: number[], to: number[]) {
  const box = (await page.locator('.chart').boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const points = (xs: number[]) => xs.map((x, id) => ({ x: box.x + x * box.width, y: box.y + box.height / 2, id }))
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(from) })
  for (let step = 1; step <= 8; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(from.map((x, i) => x + (to[i] - x) * step / 8)) })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}

test('on a computer the mouse drags the graph', async ({ page }) => {
  await openGraph(page)
  const range = page.locator('.chart-range')
  const opened = await range.innerText()
  const box = (await page.locator('.chart').boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 80)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 40, box.y + 90, { steps: 8 })
  await page.mouse.up()
  await expect(range).not.toHaveText(opened)
  await expect(page.locator('.chart-ring')).toHaveCount(0)
})

test.describe('with fingers', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('two fingers zoom, one finger moves in time, and a period button brings the view back', async ({ page }) => {
    await openGraph(page)
    const range = page.locator('.chart-range')
    const quarter = page.getByRole('button', { name: '3 חודשים' })
    const opened = await range.innerText()
    const dots = page.locator('.chart circle')
    const before = await dots.count()
    await expect(page.locator('.chart-hint')).toBeVisible()

    // Fingers that move apart look closer: fewer workouts on the screen, and no button stays lit
    await touch(page, [0.4, 0.6], [0.1, 0.9])
    await expect(range).not.toHaveText(opened)
    expect(await dots.count()).toBeLessThan(before)
    await expect(quarter).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('.chart-hint')).toHaveCount(0)

    // A drag to the right shows older days, and opens no workout
    const zoomed = await range.innerText()
    await touch(page, [0.2], [0.9])
    await expect(range).not.toHaveText(zoomed)
    await expect(page.locator('.chart-ring')).toHaveCount(0)

    await quarter.click()
    await expect(range).toHaveText(opened)
    await expect(quarter).toHaveAttribute('aria-pressed', 'true')

    // A plain tap still picks a workout. One that comes right after a quick drag only stops its throw, as in any page
    await expect(async () => {
      await page.locator('.chart').tap({ position: { x: 300, y: 100 } })
      await expect(page.locator('.chart-ring')).toHaveCount(1, { timeout: 500 })
    }).toPass({ timeout: 10000 })
  })

  test('a drag far into a time with no workouts keeps the graph on the screen', async ({ page }) => {
    await openGraph(page)
    await touch(page, [0.2, 0.8], [0.45, 0.55])
    await expect(page.getByRole('button', { name: '3 חודשים' })).toHaveAttribute('aria-pressed', 'false')
    // All the way in, between two workouts
    for (let times = 0; times < 4; times++) await touch(page, [0.45, 0.55], [0.05, 0.95])
    await touch(page, [0.9], [0.5])
    await expect(page.locator('.chart')).toBeVisible()
    await expect(page.locator('.chart .chart-line')).toHaveCount(1)
  })

  test('looks right on a narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    await openGraph(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.screenshot({ path: 'test-results/graph-320.png' })
  })
})
