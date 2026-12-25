import { expect, test, type Page } from '@playwright/test'

// What the phone was asked to do. A test browser has no motor, no speaker and no screen to keep on
type Asked = { vibrations: number; tones: number; buzzes: number; loudest: number; locks: number; released: number }

// A phone with a vibration motor, or an iPhone, which has none
async function openPhone(page: Page, vibrates: boolean) {
  await page.addInitScript((vibrates) => {
    const asked: Asked = { vibrations: 0, tones: 0, buzzes: 0, loudest: 0, locks: 0, released: 0 }
    Object.assign(window, { asked })
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query) => (query === '(pointer: coarse)' ? { ...real(query), matches: true } : real(query))
    if (vibrates) Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { asked.vibrations++; return true } })
    else delete (Navigator.prototype as Partial<Navigator>).vibrate
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => { asked.locks++; return { released: false, release: async () => { asked.released++ } } } },
    })
    // Only Safari has this, and it decides whether the beep stops the music
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) { asked.tones++; start.call(this, when) }
    const play = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when) {
      asked.buzzes++
      asked.loudest = this.buffer!.getChannelData(0).reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
      play.call(this, when)
    }
  }, vibrates)
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`signal${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: Asked }).asked)

async function openChoice(page: Page) {
  await page.locator('.avatar').click()
  await page.getByRole('button', { name: 'צליל ורטט' }).click()
}

// Adds a set, and shortens its rest from 90 seconds to less than 15. All the way to 0 is a skipped rest, with no signal
async function restAlmostOver(page: Page) {
  await page.locator('.workout-start').click()
  await page.locator('.search-input').fill('squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.details-action .primary-button').click()
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('5')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.rest')).toBeVisible()
  for (let i = 0; i < 5; i++) await page.locator('.rest-button').first().click()
}

test('without choosing anything a rest ends with a vibration and no sound', async ({ page }) => {
  test.slow()
  await openPhone(page, true)
  await restAlmostOver(page)
  await expect(page.locator('.rest-done')).toBeVisible({ timeout: 20000 })
  await expect.poll(async () => (await asked(page)).vibrations).toBe(1)
  expect((await asked(page)).tones).toBe(0)
})

test('sound instead of vibration, and the choice survives a reload', async ({ page }) => {
  test.slow()
  await openPhone(page, true)
  await openChoice(page)
  await page.getByRole('checkbox', { name: 'צליל' }).check()
  await page.getByLabel('רטט').uncheck()
  // Turning it on plays it once
  await expect.poll(async () => (await asked(page)).tones).toBe(2)
  await page.reload()
  await restAlmostOver(page)
  await expect.poll(async () => (await asked(page)).tones, { timeout: 20000 }).toBe(2)
  expect((await asked(page)).vibrations).toBe(0)
  expect(await page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type)).toBe('ambient')
  await openChoice(page)
  await expect(page.getByRole('checkbox', { name: 'צליל' })).toBeChecked()
  await expect(page.getByLabel('רטט')).not.toBeChecked()
})

test('the buzz can be chosen instead of the beep', async ({ page }) => {
  test.slow()
  await openPhone(page, false)
  await openChoice(page)
  await expect(page.getByRole('radio')).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'צליל' }).check()
  await expect.poll(async () => (await asked(page)).tones).toBe(2)
  // The arrow keys move the choice, as a screen reader says they will. In Hebrew the next one is on the left
  await page.getByRole('radio', { name: 'צפצוף' }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('radio', { name: 'זמזום' })).toBeFocused()
  await expect(page.getByRole('radio', { name: 'זמזום' })).toBeChecked()
  await expect.poll(async () => (await asked(page)).buzzes).toBe(1)
  expect((await asked(page)).loudest).toBeCloseTo(0.8, 2)
  await page.reload()
  await restAlmostOver(page)
  await expect.poll(async () => (await asked(page)).buzzes, { timeout: 20000 }).toBe(1)
  expect((await asked(page)).tones).toBe(0)
})

test('after a reload in the middle of a rest, one tap brings the sound back', async ({ page }) => {
  await openPhone(page, true)
  await page.locator('.workout-start').click()
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    localStorage.setItem('restSound', '1')
    localStorage.setItem('restEndsAt', String(Date.now() + 8000))
  })
  await page.reload()
  await page.locator('.bottom-nav a[href="/history"]').click()
  await expect.poll(async () => (await asked(page)).tones, { timeout: 12000 }).toBe(2)
})

test('an iPhone is not offered a vibration it does not have', async ({ page }) => {
  await openPhone(page, false)
  await openChoice(page)
  await expect(page.getByRole('checkbox', { name: 'צליל' })).toBeVisible()
  await expect(page.getByLabel('רטט')).toHaveCount(0)
})

test('the rest ends once, also on another screen', async ({ page }) => {
  await openPhone(page, true)
  await page.locator('.workout-start').click()
  await page.keyboard.press('Escape')
  // Six seconds left on the rest that a reload finds
  await page.evaluate(() => localStorage.setItem('restEndsAt', String(Date.now() + 6000)))
  await page.reload()
  await page.locator('.bottom-nav a[href="/history"]').click()
  await expect.poll(async () => (await asked(page)).vibrations, { timeout: 10000 }).toBe(1)
  await page.locator('.bottom-nav a').first().click()
  await expect(page.locator('.rest-done')).toBeVisible()
  expect((await asked(page)).vibrations).toBe(1)
})

test('the screen is kept on only while resting', async ({ page }) => {
  await openPhone(page, true)
  expect((await asked(page)).locks).toBe(0)
  await restAlmostOver(page)
  expect((await asked(page)).locks).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'סגור את טיימר המנוחה' }).click()
  await expect.poll(async () => { const now = await asked(page); return now.locks - now.released }).toBe(0)
})

test('an iPhone that refuses to keep the screen on after a reload is asked again on the first tap', async ({ page }) => {
  await openPhone(page, false)
  await page.locator('.workout-start').click()
  await page.keyboard.press('Escape')
  // Refused until the page was touched, as Safari does
  await page.addInitScript(() => {
    let touched = false
    window.addEventListener('pointerdown', () => { touched = true }, true)
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          if (!touched) throw new Error('NotAllowedError')
          ;(window as unknown as { asked: Asked }).asked.locks++
          return { released: false, release: async () => {} }
        },
      },
    })
  })
  await page.evaluate(() => localStorage.setItem('restEndsAt', String(Date.now() + 60_000)))
  await page.reload()
  await expect(page.locator('.rest')).toBeVisible()
  expect((await asked(page)).locks).toBe(0)
  await page.locator('.bottom-nav a[href="/history"]').click()
  await expect.poll(async () => (await asked(page)).locks).toBe(1)
  // With a lock in hand, more taps ask for nothing
  await page.locator('.bottom-nav a').first().click()
  expect((await asked(page)).locks).toBe(1)
})
