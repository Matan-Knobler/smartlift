import { expect, test, type Page } from '@playwright/test'

// Counting the reps of a set from a video of it. Needs the server running, like workout.spec.ts.
// fixtures/plate.webm is drawn, not filmed: a plate that makes 4 reps, the last way up twice as slow.
// Its size is 270 by 480, the plate's middle starts at (135, 170) and its radius is 40

async function training(page: Page, reps: number) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`video${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.evaluate(async (reps) => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    await api('/sets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ exercise_id: 44, weight_kg: 60, reps }) })
  }, reps)
  await page.reload()
  await page.locator('.plan-item.done').click()
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'ניתוח סרטון' })
const open = (page: Page) => page.getByRole('button', { name: 'נתח סרטון של הסט האחרון' }).click()

// The first picture of the video is really on the screen: the plate there is dark
async function seePlate(page: Page) {
  await expect.poll(() => dialog(page).locator('.video-frame canvas').evaluate((canvas: HTMLCanvasElement) => {
    const [red, , , alpha] = canvas.getContext('2d')!.getImageData(canvas.width / 2 + 30, (170 / 480) * canvas.height, 1, 1).data
    return alpha === 255 && red < 70
  })).toBe(true)
}

async function choose(page: Page) {
  await dialog(page).locator('input[type=file]').setInputFiles('e2e/fixtures/plate.webm')
  // There is no body in this video, so after looking for one the screen offers to follow the weight
  await expect(dialog(page).getByText('לוחצים על מרכז המשקולת שעל המוט')).toBeVisible({ timeout: 90_000 })
  await seePlate(page)
}

// Taps a place of the first picture and sets the circle to the plate's size
async function mark(page: Page, x: number, y: number) {
  const picture = dialog(page).locator('.video-frame svg')
  const box = (await picture.boundingBox())!
  await picture.click({ position: { x: (x / 270) * box.width, y: (y / 480) * box.height } })
  await dialog(page).getByRole('slider', { name: 'גודל העיגול' }).fill('8.5')
  await dialog(page).getByRole('button', { name: 'ספור חזרות' }).click()
}

test('reps are counted from the weight, and the set is corrected', async ({ page }) => {
  // Each time a video is chosen, the body is looked for first, and that is slow without a graphics card
  test.setTimeout(300_000)
  await training(page, 5)
  await open(page)
  await choose(page)
  await mark(page, 135, 170)
  await expect(dialog(page).locator('.video-summary strong')).toHaveText('4 חזרות', { timeout: 60_000 })
  await expect(dialog(page).locator('.video-summary p')).toHaveText('כולן טובות')
  await expect(dialog(page).locator('.video-tip strong')).toHaveText('להמשיך ככה')
  const rows = dialog(page).locator('.video-rep')
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(3)).toContainText('איטית, מעייפות')

  // A row plays its rep, and the picture itself stops and starts the video
  await rows.nth(2).click()
  await expect(rows.nth(2)).toHaveAttribute('aria-current', 'true')
  await dialog(page).getByRole('button', { name: 'עצור' }).click()
  await expect(dialog(page).getByRole('button', { name: 'נגן' })).toBeVisible()
  // The video is still on the screen when the list is scrolled to its end
  await rows.nth(3).scrollIntoViewIfNeeded()
  await expect(dialog(page).locator('.video-player')).toBeInViewport({ ratio: 1 })

  await dialog(page).getByRole('button', { name: 'לעדכן את הסט ל-4 חזרות' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.logged-set')).toContainText('60 × 4')

  // Again: now the count is the same as the set
  await open(page)
  await choose(page)
  await mark(page, 135, 170)
  await expect(dialog(page).getByText('תואם למה שרשמת')).toBeVisible({ timeout: 60_000 })
  // Marking again keeps what was marked
  await dialog(page).getByRole('button', { name: 'הספירה לא נכונה' }).click()
  await expect(dialog(page).getByRole('button', { name: 'ספור חזרות' })).toBeEnabled()
})

test('each rep is judged by how far it went, how it came down and tiredness', async ({ page }) => {
  await page.goto('/')
  const faults = await page.evaluate(async () => {
    const { judgeReps } = await import('/src/video/reps.ts' as string)
    // One picture each 0.1 seconds. Rep 2 is short, rep 3 comes right down, rep 4 is slow
    const times = Array.from({ length: 100 }, (_, i) => i / 10)
    const rep = (from: number, height: number, speed: number) => ({ from, to: from + 10, height, speed })
    return judgeReps([rep(0, 100, 1), rep(20, 70, 1), rep(33, 100, 0.9), rep(60, 100, 0.7)], times)
  })
  const none = { short: false, fastDown: false, tired: false }
  expect(faults).toEqual([none, { ...none, short: true }, { ...none, fastDown: true }, { ...none, tired: true }])
})

test('no number is given when the plate was not marked, and a file that is not a video is refused', async ({ page }) => {
  test.slow()
  await training(page, 5)
  await open(page)
  await dialog(page).locator('input[type=file]').setInputFiles({ name: 'a.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') })
  await expect(dialog(page).getByRole('alert')).toContainText('לא מצליח לפתוח')
  await choose(page)
  await mark(page, 60, 420)
  await expect(dialog(page).getByRole('alert')).toContainText('לא הצלחנו לעקוב', { timeout: 60_000 })
  await expect(dialog(page).locator('.video-list')).toHaveCount(0)
  // Closing in the middle of the work leaves nothing open
  await dialog(page).getByRole('button', { name: 'לסמן שוב' }).click()
  await dialog(page).getByRole('button', { name: 'ספור חזרות' }).click()
  await dialog(page).getByRole('button', { name: 'סגור' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.locator('.logged-set')).toContainText('60 × 5')
})

test('the screens fit a narrow phone', async ({ page }) => {
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 320, height: 640 })
  await training(page, 5)
  await page.screenshot({ path: '/tmp/p3/s0.png' })
  await open(page)
  await expect(dialog(page)).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: '/tmp/p3/s1.png' })
  await choose(page)
  const picture = dialog(page).locator('.video-frame svg')
  const box = (await picture.boundingBox())!
  await picture.click({ position: { x: box.width / 2, y: (170 / 480) * box.height } })
  // The button is on the screen without scrolling
  await expect(dialog(page).getByRole('button', { name: 'ספור חזרות' })).toBeInViewport({ ratio: 1 })
  // and it doesn't hide the option to cut the video
  await expect(dialog(page).locator('.video-trim summary')).toBeInViewport({ ratio: 1 })
  const covered = await dialog(page).evaluate((element) => {
    const top = (selector: string) => element.querySelector(selector)!.getBoundingClientRect()
    return top('.video-trim summary').bottom > top('.primary-button').top
  })
  expect(covered).toBe(false)
  await page.screenshot({ path: '/tmp/p3/s2.png' })
  await mark(page, 135, 170)
  await expect(dialog(page).locator('.video-summary')).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: '/tmp/p3/s3.png' })
  const fits = await dialog(page).evaluate((element) => element.scrollWidth <= element.clientWidth)
  expect(fits).toBe(true)
  await expect(dialog(page).getByRole('button', { name: /לעדכן את הסט/ })).toBeInViewport({ ratio: 1 })

  // In English too
  await dialog(page).getByRole('button', { name: 'סגור' }).click()
  await page.evaluate(() => localStorage.setItem('language', 'en'))
  await page.reload()
  await page.locator('.plan-item.done').click()
  await page.getByRole('button', { name: 'Check the last set from a video' }).click()
  const english = page.getByRole('dialog', { name: 'Video check' })
  await english.locator('input[type=file]').setInputFiles('e2e/fixtures/plate.webm')
  await expect(english.getByText('Tap the middle of the weight on the bar')).toBeVisible({ timeout: 90_000 })
  await page.waitForTimeout(400)
})
