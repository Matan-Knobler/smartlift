import { expect, test, type Page } from '@playwright/test'

// The small things that go wrong in real use: the phone's back button, a tap by mistake, a lost connection

const PASSWORD = 'lift-test-pass-9'

test.use({ viewport: { width: 390, height: 844 } })

async function signUp(page: Page) {
  const email = `everyday${Date.now()}@example.com`
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  return email
}

// Right after the start, when the exercise list is open already
async function addSet(page: Page, search: string, weight: string) {
  await page.locator('.search-input').fill(search)
  await page.locator('.picker-option').first().click()
  await page.locator('.stepper-row input').nth(0).fill(weight)
  await page.locator('.stepper-row input').nth(1).fill('5')
  await page.locator('.add-form .primary-button').click()
}

test('a first-time visitor sees the landing page without waiting for the server', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  // The server never answers, like when it is asleep
  await page.route('**/me', () => {})
  await page.goto('/')
  await expect(page).toHaveURL(/\/welcome\/$/)
  // The sign-up form is there too, to be filled while the server wakes up
  await page.goto('/?auth=signup')
  await expect(page.locator('input[type=email]')).toBeVisible()
  await context.close()
})

// The form can be sent before the server said nobody is logged in. That late answer once could log the new user out
test('a late answer to the first login check does not undo a sign-up or erase the profile', async ({ browser }) => {
  // A browser nobody logged in from
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: 'he-IL' })
  const page = await context.newPage()
  let answerMe = () => {}
  const released = new Promise<void>((resolve) => { answerMe = resolve })
  await page.route('**/me', async (route) => {
    await released
    await route.fulfill({ status: 401, json: { detail: 'Not logged in' } })
  }, { times: 1 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`late${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill(PASSWORD)
  await page.locator('button[type=submit]').click()
  await page.getByLabel('שם').fill('מתן')
  const late = page.waitForResponse('**/me')
  answerMe()
  await late
  await page.getByLabel('שנת לידה').fill('2000')
  await expect(page.getByLabel('שם')).toHaveValue('מתן')
  await context.close()
})

test('back closes the exercise list one step at a time, and only then leaves the screen', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.area-card').first().click()
  await page.locator('.picker-info').first().click()
  await expect(page.locator('.details')).toBeVisible()

  await page.goBack()
  await expect(page.locator('.details')).toBeHidden()
  await expect(page.locator('.picker-list')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.area-grid')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.start-choice')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.picker')).toBeHidden()
  await expect(page.locator('.workout-end')).toBeVisible()

  // Closing it with its own button uses up the same step, so the next screen's back works as usual
  await page.locator('.exercise-choice').click()
  await page.locator('.picker .nav-button').click()
  await expect(page.locator('.picker')).toBeHidden()
  await page.locator('.bottom-nav').getByRole('link', { name: 'התקדמות' }).click()
  await expect(page).toHaveURL(/\/progress$/)
  await page.goBack()
  await expect(page.locator('.workout-end')).toBeVisible()
})

test('back in the plan editor asks before the work is lost', async ({ page }) => {
  await signUp(page)
  await page.goto('/programs')
  await page.getByRole('button', { name: 'בנה תוכנית' }).click()
  // Nothing typed yet: it just closes
  await page.goBack()
  await expect(page.locator('.program-title')).toBeHidden()
  await expect(page).toHaveURL(/\/programs$/)

  await page.getByRole('button', { name: 'בנה תוכנית' }).click()
  await page.locator('.program-title').fill('My plan')
  const dialog = page.locator('.confirm-dialog')
  // Twice, because the question must come every time
  for (let time = 0; time < 2; time++) {
    await page.goBack()
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'ביטול' }).click()
    // Gone from the page, not only hidden: the question is asked again only after the first one is really over
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.program-title')).toHaveValue('My plan')
  }
})

test('the keyboard stays inside the open exercise list', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  for (let press = 0; press < 25; press++) {
    await page.keyboard.press('Tab')
    // The browser's own bar may take a turn, and then nothing on the page has the focus
    expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest('.picker') !== null)).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(page.locator('.picker')).toBeHidden()
})

test('ending a workout can be undone, and otherwise it ends', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await addSet(page, 'squat', '60')
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)

  await page.locator('.workout-end').click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.locator('.undo-button').click()
  await expect(page.locator('.workout-end')).toBeVisible()
  await expect(page.locator('.logged-set')).toHaveCount(1)

  const ended = page.waitForResponse((response) => response.url().includes('/end'))
  await page.locator('.workout-end').click()
  expect((await ended).status()).toBe(200)
  await page.reload()
  await expect(page.locator('.workout-start')).toBeVisible()
})

test('a workout that ended on another phone just ends here too', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.picker .nav-button').click()
  await expect(page.locator('.workout-end')).toBeVisible()
  const workout = await (await page.request.get('http://localhost:8000/workouts/current')).json()
  await page.request.post(`http://localhost:8000/workouts/${workout.id}/end`)

  const ended = page.waitForResponse((response) => response.url().includes('/end'))
  await page.locator('.workout-end').click()
  expect((await ended).status()).toBe(409)
  await expect(page.locator('.workout-start')).toBeVisible()
  await expect(page.locator('.error')).toBeHidden()
})

test('the totals change as soon as a set is deleted', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await addSet(page, 'squat', '60')
  await expect(page.locator('.stat-number').first()).toHaveText('300')
  await page.locator('.logged-set:not(.pending)').click()
  await page.getByRole('button', { name: 'מחק', exact: true }).click()
  await expect(page.locator('.stat-number').first()).toHaveText('0')
  await page.locator('.undo-button').click()
  await expect(page.locator('.stat-number').first()).toHaveText('300')
})

test('without a connection the messages say so, and log out does not pretend', async ({ page, context }) => {
  const email = await signUp(page)
  await context.setOffline(true)
  await page.locator('.account-button').click()
  await page.locator('.account-logout').click()
  await expect(page.getByText('אתה עדיין מחובר')).toBeVisible()
  await expect(page.locator('.account-button')).toBeVisible()

  await context.setOffline(false)
  await page.keyboard.press('Escape')
  await page.locator('.account-button').click()
  await page.locator('.account-logout').click()
  await expect(page).toHaveURL(/\/welcome\/$/)

  await page.goto('/?auth=login')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(PASSWORD)
  await page.route('**/login', (route) => route.abort())
  await page.locator('button[type=submit]').click()
  await expect(page.locator('.error')).toContainText('אין חיבור')
})

test('the screen offers to try again when its data did not arrive', async ({ page }) => {
  await signUp(page)
  await page.route('**/sets?recent=true', (route) => route.fulfill({ status: 503 }))
  await page.reload()
  await expect(page.locator('.error')).toContainText('תקלה אצלנו')
  await page.unroute('**/sets?recent=true')
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.locator('.error')).toBeHidden()
})

test('changing the password', async ({ page }) => {
  const email = await signUp(page)
  await page.locator('.account-button').click()
  await page.getByRole('button', { name: 'שנה סיסמה' }).click()
  const dialog = page.locator('.confirm-dialog')
  await dialog.locator('input[type=password]').nth(0).fill('not-my-password')
  await dialog.locator('input[type=password]').nth(1).fill('another-good-one-7')
  await dialog.getByRole('button', { name: 'שנה סיסמה' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()

  await dialog.locator('input[type=password]').nth(0).fill(PASSWORD)
  await dialog.getByRole('button', { name: 'שנה סיסמה' }).click()
  await expect(dialog.getByRole('status')).toBeVisible()
  const answer = await page.request.post('http://localhost:8000/login', { data: { email, password: 'another-good-one-7' } })
  expect(answer.status()).toBe(200)
})

test('the bottom menu moves between the training screens and marks the open one', async ({ page }) => {
  await signUp(page)
  const menu = page.locator('.bottom-nav')
  for (const [name, path] of [['תזונה', '/nutrition'], ['תוכנית', '/programs'], ['התקדמות', '/progress'], ['אימון', '/']]) {
    await menu.getByRole('link', { name }).click()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(menu.locator('[aria-current="page"]')).toHaveText(name)
  }

  // The past workouts belong to the progress screen, and everything else is behind the last button
  await menu.getByRole('link', { name: 'התקדמות' }).click()
  await page.getByRole('link', { name: /כל האימונים/ }).click()
  await expect(page).toHaveURL(/\/history$/)
  await expect(menu.locator('[aria-current="page"]')).toHaveText('התקדמות')
  await menu.getByRole('button', { name: 'עוד' }).click()
  await menu.getByRole('link', { name: 'הפרופיל שלי' }).click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(menu.getByRole('button', { name: 'עוד' })).toHaveAttribute('aria-current', 'page')
})
