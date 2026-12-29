import { expect, test, type Page } from '@playwright/test'

// The first screen has one thing to do: start. The add-set form belongs to a running workout and is empty in each new one
const API = 'http://localhost:8000'

test.use({ viewport: { width: 390, height: 664 } })

async function signUp(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`home${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

// From the open exercise list to a saved set
async function firstSet(page: Page) {
  await page.locator('.search-input').fill('Barbell Squat')
  await page.locator('.picker-option').first().click()
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('8')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
}

async function expectEmptyStart(page: Page) {
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  await page.locator('.picker .nav-button').click()
  await expect(page.locator('.exercise-choice')).toHaveText('בחר תרגיל')
}

test('without a program the start leads to the exercises, and Undo brings everything back', async ({ page }) => {
  await signUp(page)
  await expect(page.locator('.add-form')).toHaveCount(0)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await expect(page.locator('.picker')).toBeVisible()
  await firstSet(page)

  // The way to the second exercise
  await page.getByRole('button', { name: 'הוסף תרגיל' }).click()
  await expect(page.locator('.picker')).toBeVisible()
  await page.locator('.picker .nav-button').click()

  await page.locator('.workout-end').click()
  await expect(page.locator('.add-form')).toHaveCount(0)
  await page.locator('.undo-button').click()
  await expect(page.locator('.exercise-choice')).toContainText('סקוואט')
  await expect(page.locator('.stepper-row input').nth(0)).toHaveValue('60')
  await expect(page.locator('.stepper-row input').nth(1)).toHaveValue('8')

  const ended = page.waitForResponse((response) => response.url().includes('/end'))
  await page.locator('.workout-end').click()
  await ended
  await expectEmptyStart(page)
})

test('a workout that the server already ended leaves nothing in the form', async ({ page }) => {
  await page.clock.install()
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await firstSet(page)
  const workout = await (await page.request.get(`${API}/workouts/current`)).json()
  await page.request.post(`${API}/workouts/${workout.id}/end`)

  // Long after the last set the app asks, and only the answer finds out that it is over
  await page.clock.fastForward('02:00:00')
  await page.getByRole('button', { name: 'כן, ממשיך' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await expectEmptyStart(page)
})

test('a reload in the middle of a workout does not open the exercises', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await expect(page.locator('.picker')).toBeVisible()
  const programs = page.waitForResponse('**/programs/current')
  await page.reload()
  await programs
  await expect(page.locator('.exercise-choice')).toBeVisible()
  await expect(page.locator('.picker')).toHaveCount(0)
})

test('with a program the day comes first, and the exercises open only without it', async ({ page }) => {
  await signUp(page)
  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  await page.request.post(`${API}/programs`, {
    data: { name: 'P', days: [{ name: 'Day A', exercises: [{ exercise_id: first.id, sets: 2, reps: 8, weight_kg: 40 }] }] },
  })
  await page.locator('.workout-start').click()
  await expect(page.locator('.plan-day')).toBeVisible()
  await expect(page.locator('.picker')).toHaveCount(0)
  await page.getByRole('button', { name: 'בלי תוכנית' }).click()
  await expect(page.locator('.picker')).toBeVisible()
})

// Opens the list from the form and chooses an exercise
async function pickNext(page: Page, name: string) {
  await page.locator('.exercise-choice').click()
  await page.locator('.search-input').fill(name)
  await page.locator('.picker-option').first().click()
}

const numbers = (page: Page) => page.locator('.stepper-row input').evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))

test('another exercise never gets the numbers of the one before', async ({ page }) => {
  await signUp(page)
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await firstSet(page)

  // Never done: nothing to suggest, and nothing can be saved by mistake
  await pickNext(page, 'Side Lateral Raise')
  await expect.poll(() => numbers(page)).toEqual(['', ''])
  await expect(page.locator('.add-form .primary-button')).toBeDisabled()

  // Back to the one from today, with its numbers. Choosing it again keeps what was typed since
  await pickNext(page, 'Barbell Squat')
  await expect.poll(() => numbers(page)).toEqual(['60', '8'])
  await page.locator('.stepper-row input').nth(0).fill('70')
  await pickNext(page, 'Barbell Squat')
  await expect.poll(() => numbers(page)).toEqual(['70', '8'])
})

test('an exercise from an earlier workout starts with the first set of last time, unless something was typed', async ({ page }) => {
  await signUp(page)
  const library: { id: number; name: string }[] = await (await page.request.get(`${API}/exercises`)).json()
  const id = (name: string) => library.find((exercise) => exercise.name === name)!.id
  const workout = await (await page.request.post(`${API}/workouts`)).json()
  for (const [name, weight_kg, reps] of [['Barbell Squat', 80, 5], ['Barbell Squat', 85, 3], ['Leg Press', 120, 10]] as const) {
    expect((await page.request.post(`${API}/sets`, { data: { exercise_id: id(name), weight_kg, reps } })).ok()).toBe(true)
  }
  await page.request.post(`${API}/workouts/${workout.id}/end`)
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.picker .nav-button').click()
  await pickNext(page, 'Barbell Squat')
  await expect.poll(() => numbers(page)).toEqual(['80', '5'])
  await expect(page.locator('.add-form .primary-button')).toBeEnabled()

  // A slow answer: locked until it comes, and it doesn't erase what was typed meanwhile
  let answer = () => {}
  const released = new Promise<void>((resolve) => { answer = resolve })
  await page.route(`**/sets/last?exercise_id=${id('Leg Press')}`, async (route) => {
    await released
    await route.continue()
  })
  await pickNext(page, 'Leg Press')
  await expect(page.locator('.add-form .primary-button')).toBeDisabled()
  await page.locator('.stepper-row input').nth(0).fill('100')
  answer()
  await expect(page.locator('.last-time')).toContainText('120')
  expect(await numbers(page)).toEqual(['100', ''])
})

test('a late answer about one exercise does not reach the next one', async ({ page }) => {
  await signUp(page)
  const library: { id: number; name: string }[] = await (await page.request.get(`${API}/exercises`)).json()
  const squat = library.find((exercise) => exercise.name === 'Barbell Squat')!.id
  const workout = await (await page.request.post(`${API}/workouts`)).json()
  await page.request.post(`${API}/sets`, { data: { exercise_id: squat, weight_kg: 80, reps: 5 } })
  await page.request.post(`${API}/workouts/${workout.id}/end`)
  await page.reload()
  let answer = () => {}
  const released = new Promise<void>((resolve) => { answer = resolve })
  await page.route(`**/sets/last?exercise_id=${squat}`, async (route) => {
    await released
    await route.continue()
  })
  await page.locator('.workout-start').click()
  await page.locator('.picker .nav-button').click()
  await pickNext(page, 'Barbell Squat')
  await pickNext(page, 'Side Lateral Raise')
  const late = page.waitForResponse(`**/sets/last?exercise_id=${squat}`)
  answer()
  await (await late).finished()
  await page.waitForTimeout(300)
  expect(await numbers(page)).toEqual(['', ''])
})

// A program with one exercise and no weight in it, on its first day
async function startWithoutPlannedWeight(page: Page, name: string) {
  const library: { id: number; name: string }[] = await (await page.request.get(`${API}/exercises`)).json()
  const id = library.find((exercise) => exercise.name === name)!.id
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises: [{ exercise_id: id, sets: 3, reps: 8 }] }] } })
  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day A' }).click()
  await expect.poll(() => numbers(page)).toEqual(['', '8'])
}

test('a barbell exercise with no weight anywhere waits for one, and 0 has to be meant', async ({ page }) => {
  await signUp(page)
  await startWithoutPlannedWeight(page, 'Barbell Squat')
  const add = page.locator('.add-form .primary-button')
  await expect(add).toBeDisabled()
  await expect(page.locator('.form-hint')).toHaveText('הוסף משקל. אם אין משקל, הקלד 0')
  await page.locator('.stepper-row input').nth(0).fill('0')
  await expect(add).toBeEnabled()
  await page.locator('.stepper-row input').nth(0).fill('')
  await expect(add).toBeDisabled()
  await page.locator('.stepper-row input').nth(0).fill('20')
  await add.click()
  await expect(page.locator('.logged-set:not(.pending)')).toContainText('20')
})

test('a bodyweight exercise needs no weight', async ({ page }) => {
  await signUp(page)
  await startWithoutPlannedWeight(page, 'Pullups')
  await expect(page.locator('.add-form .primary-button')).toBeEnabled()
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  const sets = await (await page.request.get(`${API}/sets`)).json()
  expect(sets.map((set: { weight_kg: number; reps: number }) => [set.weight_kg, set.reps])).toEqual([[0, 8]])
})

test('a workout that follows a program can go on without it, and keeps its sets', async ({ page }) => {
  await signUp(page)
  await startWithoutPlannedWeight(page, 'Pullups')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)
  await page.getByRole('button', { name: 'החלף יום או תוכנית' }).click()
  await page.getByRole('button', { name: 'בלי תוכנית' }).click()
  await expect(page.locator('.logged-set')).toHaveCount(1)
  await page.getByRole('button', { name: 'הוסף תרגיל' }).click()
  await expect(page.locator('.picker')).toBeVisible()
})
