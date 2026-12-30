import { expect, test } from '@playwright/test'

// The program is sent straight to the server here, the screen under test is the workout that follows it
const API = 'http://localhost:8000'

test('a workout follows the program: choose a day, the form fills, and it moves to the next exercise', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`plan${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()

  const [first, second] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [
    { exercise_id: first.id, sets: 1, reps: 8, weight_kg: 40 },
    { exercise_id: second.id, sets: 2, reps: 12, weight_kg: 15 },
  ]
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises }] } })

  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day A' }).click()
  const inputs = page.locator('.add-form input')
  await expect(inputs.first()).toHaveValue('40')
  await expect(inputs.last()).toHaveValue('8')

  // The form moves on before the server answers, so a reload has to wait until the set is really saved
  const saved = page.waitForResponse((response) => response.url().endsWith('/sets') && response.request().method() === 'POST')
  await page.locator('.add-form .primary-button').click()
  await expect(inputs.first()).toHaveValue('15')
  await expect(inputs.last()).toHaveValue('12')
  await saved

  // Everything planned for today, with what is already done. A reload keeps the choice
  await page.reload()
  await expect(page.locator('.plan-item')).toHaveCount(2)
  await expect(page.locator('.plan-item.done')).toHaveCount(1)

  // The second exercise is stopped after one set out of two. A tap on its check says it is done all the same
  const checks = page.locator('.plan-check')
  await expect(checks.first()).toBeDisabled()
  await expect(checks.nth(1)).toHaveAttribute('aria-pressed', 'false')
  await checks.nth(1).click()
  await expect(page.locator('.plan-item.done')).toHaveCount(2)
  await page.reload()
  await expect(page.locator('.plan-item.done')).toHaveCount(2)
  await checks.nth(1).click()
  await expect(page.locator('.plan-item.done')).toHaveCount(1)

  // On a short screen a tap on an exercise brings the add button into view
  await page.setViewportSize({ width: 390, height: 420 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator('.add-form .primary-button')).not.toBeInViewport()
  await page.locator('.plan-item').nth(1).click()
  await expect(page.locator('.add-form .primary-button')).toBeInViewport({ ratio: 1 })
})

test('an exercise done out of order leads back to the one that was skipped', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`skip${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const [first, second, third] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [
    { exercise_id: first.id, sets: 1, reps: 8, weight_kg: 40 },
    { exercise_id: second.id, sets: 1, reps: 12, weight_kg: 15 },
    { exercise_id: third.id, sets: 2, reps: 10, weight_kg: 25 },
  ]
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises }] } })
  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day A' }).click()
  const weight = page.locator('.add-form input').first()
  const items = page.locator('.plan-item')
  const add = page.locator('.add-form .primary-button')
  await expect(weight).toHaveValue('40')

  // The first machine is taken. The form stays on the third exercise until all its sets are in
  await items.nth(2).click()
  await expect(weight).toHaveValue('25')
  await add.click()
  await expect(items.nth(2)).toContainText('1 מתוך 2')
  await expect(weight).toHaveValue('25')
  // The same set again too fast is taken for a double tap
  await page.waitForTimeout(700)
  await add.click()
  await expect(items.nth(2)).toHaveClass(/done/)
  await expect(weight).toHaveValue('40')

  // Going back to a finished one for another set doesn't throw the user out of it
  await items.nth(2).click()
  await expect(weight).toHaveValue('25')
  await page.waitForTimeout(700)
  await add.click()
  await expect(items.nth(2)).toContainText('3 מתוך 2')
  await expect(weight).toHaveValue('25')

  // Still taken: the second one, this time from the list of all the exercises, and then back to the first again
  await page.locator('.exercise-choice').click()
  const name = await items.nth(1).locator('.plan-name').innerText()
  await page.locator('.picker .search-input').fill(name)
  await page.locator('.picker .picker-option').first().click()
  await expect(page.locator('.exercise-choice')).toContainText(name)
  await weight.fill('15')
  await page.locator('.add-form input').last().fill('12')
  await add.click()
  await expect(weight).toHaveValue('40')
})

test('every workout starts from zero, and suggests the day after the last one', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`days${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [{ exercise_id: first.id, sets: 1, reps: 8, weight_kg: 40 }]
  const days = [{ name: 'Day A', exercises }, { name: 'Day B', exercises }]
  const saved = await (await page.request.post(`${API}/programs`, { data: { name: 'P', days } })).json()

  // A whole workout of day A, already ended
  const workout = await (await page.request.post(`${API}/workouts`, { data: {} })).json()
  await page.request.put(`${API}/workouts/${workout.id}/plan`, { data: { program_day_id: saved.days[0].id, marked_done: [] } })
  await page.request.post(`${API}/sets`, { data: { exercise_id: first.id, weight_kg: 40, reps: 8 } })
  await page.request.post(`${API}/workouts/${workout.id}/end`)

  await page.goto('/programs')
  const cards = page.locator('.program-card-day')
  await expect(cards.first().locator('.program-status')).toHaveText('היום: 1 מתוך 1 תרגילים')
  await expect(cards.nth(1).locator('.program-status')).toHaveText('עוד לא התחיל')

  await page.goto('/')
  await page.locator('.workout-start').click()
  await expect(page.locator('.plan-day.suggested b')).toHaveText('Day B')
  // Day A can still be chosen, and nothing in it is done yet
  await page.getByRole('button', { name: 'Day A' }).click()
  await expect(page.locator('.plan-item')).toHaveCount(1)
  await expect(page.locator('.plan-item.done')).toHaveCount(0)
})

test('a program that repeats itself shows the days in the order they come, with numbers', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`repeat${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [{ exercise_id: first.id, sets: 1, reps: 8, weight_kg: 40 }]
  const days = ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs'].map((name) => ({ name, exercises }))
  const saved = await (await page.request.post(`${API}/programs`, { data: { name: 'PPL', days } })).json()
  const workout = await (await page.request.post(`${API}/workouts`, { data: {} })).json()
  await page.request.put(`${API}/workouts/${workout.id}/plan`, { data: { program_day_id: saved.days[2].id, marked_done: [] } })
  await page.request.post(`${API}/workouts/${workout.id}/end`)

  await page.goto('/')
  await expect(page.locator('.greeting h2')).toContainText('Push 2')
  await page.locator('.workout-start').click()
  await expect(page.locator('.plan-day b')).toHaveText(['Push 2', 'Pull 2', 'Legs 2', 'Push 1', 'Pull 1', 'Legs 1'])
  await expect(page.locator('.plan-day').first()).toContainText('הבא בתור')
  // The one that was tapped is the one that is followed
  const followed = page.waitForRequest((request) => request.url().endsWith('/plan') && request.method() === 'PUT')
  await page.getByRole('button', { name: 'Legs 2' }).click()
  expect((await followed).postDataJSON().program_day_id).toBe(saved.days[5].id)
})

test('the title says what is planned for today', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`title${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  const title = page.locator('.greeting')
  // Nothing planned and nothing trained yet
  await expect(title).toHaveText('מוכן להתאמן?זה יהיה האימון הראשון שלך')

  const [first] = await (await page.request.get(`${API}/exercises`)).json()
  const exercises = [{ exercise_id: first.id, sets: 3, reps: 8, weight_kg: 40 }, { exercise_id: first.id, sets: 2, reps: 8, weight_kg: 40 }]
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'רגליים', exercises }] } })
  await page.request.put(`${API}/profile`, { data: { name: 'מתן' } })
  await page.reload()
  await expect(title.locator('h2')).toHaveText('מתן, היום יום רגליים')
  await expect(title.locator('p')).toHaveText('2 תרגילים, 5 סטים')
})

test('a ready program is previewed, chosen, and asks before replacing', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`ready${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/programs')

  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await page.getByRole('button', { name: /דחיפה, משיכה, רגליים/ }).click()
  await expect(page.locator('.program-card-day')).toHaveCount(3)
  await page.screenshot({ path: 'test-results/template-preview.png' })
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await expect(page.locator('.program-card h3')).toHaveText('דחיפה, משיכה, רגליים')

  await page.getByRole('button', { name: 'תוכניות מוכנות' }).click()
  await expect(page.getByRole('button', { name: /A\/B/ })).toContainText('4 פעמים בשבוע')
  await page.getByRole('button', { name: /A\/B/ }).click()
  await page.getByRole('button', { name: 'בחר בתוכנית הזאת' }).click()
  await page.getByRole('button', { name: 'החלף' }).click()
  await expect(page.locator('.program-card h3')).toHaveText('A/B')
  await expect(page.locator('.program-card-day')).toHaveCount(2)
})

// A phone's browser keeps about 180px for its own bars, so an 844px phone shows about 664px of the page
for (const size of [{ width: 390, height: 664 }, { width: 393, height: 780 }]) {
  test(`between sets nothing has to be scrolled on a ${size.width}x${size.height} screen`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.goto('/?auth=signup')
    await page.locator('input[type=email]').fill(`fits${size.height}${Date.now()}@example.com`)
    await page.locator('input[type=password]').fill('lift-test-pass-9')
    await page.locator('button[type=submit]').click()
    await page.getByRole('button', { name: 'דלג' }).click()
    await expect(page.locator('.workout-start')).toBeVisible()
    const bench = (await (await page.request.get(`${API}/exercises`)).json()).find((one: { name: string }) => one.name === 'Barbell Bench Press - Medium Grip')
    for (const reps of [10, 9, 7]) {
      await page.request.post(`${API}/sets`, { data: { exercise_id: bench.id, weight_kg: 77.5, reps } })
    }
    const old = await (await page.request.get(`${API}/workouts/current`)).json()
    await page.request.post(`${API}/workouts/${old.id}/end`)
    await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises: [{ exercise_id: bench.id, sets: 4, reps: 8, weight_kg: 80 }] }] } })
    await page.reload()
    await page.locator('.workout-start').click()
    await page.getByRole('button', { name: 'Day A' }).click()

    // A tap on last time's line brings the set that is up now
    const last = page.getByRole('button', { name: /בפעם הקודמת/ })
    await expect(last).toContainText('77.5 ק״ג × 10, 9, 7')
    const reps = page.locator('.stepper-row input').last()
    for (const [done, expected] of [[1, '10'], [2, '9']] as const) {
      await last.click()
      await expect(reps).toHaveValue(expected)
      await page.locator('.add-form .primary-button').click()
      await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(done)
    }
    await expect(page.locator('.rest')).toBeVisible()
    await expect(page.locator('.exercise-choice')).toContainText('2 מתוך 4 סטים')

    await page.locator('.workout-layout').evaluate((screen) => screen.scrollTo({ top: 0, behavior: 'instant' }))
    const menu = (await page.locator('.bottom-nav').boundingBox())!
    const add = (await page.locator('.add-form .primary-button').boundingBox())!
    const time = (await page.locator('.workout-bar').boundingBox())!
    expect(add.y + add.height).toBeLessThan(menu.y)
    expect(time.y).toBeGreaterThanOrEqual(0)
  })
}

test('the same exercise twice in a day counts each place on its own, and an edited plan is read again', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`twice${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const [first, second] = await (await page.request.get(`${API}/exercises`)).json()
  const place = (exercise_id: number, reps: number) => ({ exercise_id, sets: 1, reps, weight_kg: 40 })
  await page.request.post(`${API}/programs`, { data: { name: 'P', days: [{ name: 'Day A', exercises: [place(first.id, 8), place(second.id, 9), place(first.id, 12)] }] } })
  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day A' }).click()
  const choice = page.locator('.exercise-choice')
  await expect(choice).toContainText('0 מתוך 1 סטים')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.stepper-row input').last()).toHaveValue('9')
  // The last place is the first exercise again, and nothing in that place is done yet
  await page.locator('.plan-item').nth(2).click()
  await expect(choice).toContainText('0 מתוך 1 סטים')
  await page.locator('.plan-item').nth(0).click()
  await expect(choice).toContainText('1 מתוך 1 סטים')

  // The program is replaced while the workout runs. Back on the workout screen the new one is offered
  await page.locator('.bottom-nav').getByRole('link', { name: 'תוכנית' }).click()
  await page.request.post(`${API}/programs`, { data: { name: 'Q', days: [{ name: 'Day B', exercises: [place(second.id, 5)] }] } })
  await page.locator('.bottom-nav').getByRole('link', { name: 'אימון' }).click()
  await expect(page.getByRole('button', { name: 'Day B' })).toBeVisible()
})

test('without a program, a workout starts from a ready one and only the weight is left to type', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`start${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  const cards = page.locator('.start-choice .template-option')
  const [ready, alone] = [page.locator('.start-answer').first(), page.locator('.start-answer').last()]
  await expect(ready).toContainText('תוכנית מוכנה')
  await expect(page.locator('.picker')).toHaveCount(1)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/ready-0-ask.png' })

  // Both answers can be taken back, with the phone's back button too
  await alone.click()
  await expect(page.locator('.area-grid')).toBeVisible()
  await page.goBack()
  await expect(ready).toBeVisible()
  await ready.click()
  await expect(cards).toHaveCount(4)
  await page.goBack()
  await expect(ready).toBeVisible()
  await ready.click()
  await expect(cards).toHaveCount(4)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/ready-1-list.png' })

  // Looking changes nothing: back leads to the list, and no program was saved
  await cards.filter({ hasText: 'A/B' }).click()
  const start = page.getByRole('button', { name: 'התחל: אימון A' })
  await expect(start).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/ready-2-look.png' })
  await page.locator('.start-template .program-exercise-open').first().click()
  await expect(page.locator('.details')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await page.goBack()
  await expect(start).toHaveCount(0)
  await expect(cards).toHaveCount(4)
  expect(await (await page.request.get(`${API}/programs/current`)).json()).toEqual([])

  await cards.filter({ hasText: 'A/B' }).click()
  await start.click()
  await expect(page.locator('.picker')).toHaveCount(0)
  await expect(page.locator('.plan-item')).toHaveCount(5)
  const [weight, reps] = [page.locator('.stepper-row input').nth(0), page.locator('.stepper-row input').nth(1)]
  await expect(reps).toHaveValue('8')
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/ready-3-train.png' })
  await weight.fill('60')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.logged-set:not(.pending)')).toHaveCount(1)

  // The explanation opens from the photo, and what was typed is still there after it
  await weight.fill('62.5')
  await page.locator('.exercise-photo-button').click()
  await expect(page.locator('.details')).toContainText('איך עושים')
  await page.goBack()
  await expect(page.locator('.details')).toHaveCount(0)
  await expect(weight).toHaveValue('62.5')

  // Someone who has a program is not offered another one here
  await page.locator('.exercise-choice').click()
  await expect(page.locator('.area-grid')).toBeVisible()
  await expect(page.locator('.ready-link')).toHaveCount(0)
})

test('a ready program leaves out what hurts, and a failed start says so and can be tried again', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`hurt${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.request.post(`${API}/injuries`, { data: { area: 'lower_back' } })
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').first().click()
  await page.locator('.start-choice .template-option').first().click()
  await expect(page.locator('.template-swaps')).toContainText('סקוואט')
  let broken = true
  await page.route('**/programs', (route) => (broken && route.request().method() === 'POST' ? route.abort() : route.continue()))
  const start = page.getByRole('button', { name: /^התחל:/ })
  await start.click()
  await expect(page.locator('.start-template .error')).toBeVisible()
  broken = false
  await start.click()
  await expect(page.locator('.plan-item').first()).toBeVisible()
  await expect(page.locator('.injury-now')).toHaveCount(0)
})

test('someone who trains without a program is not asked, and finds the ready programs above the exercises', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`alone${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const [exercise] = await (await page.request.get(`${API}/exercises`)).json()
  const { workout_id } = await (await page.request.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg: 20, reps: 10 } })).json()
  await page.request.post(`${API}/workouts/${workout_id}/end`)
  await page.reload()
  await page.locator('.workout-start').click()
  await expect(page.locator('.recent-exercise')).toHaveCount(1)
  await expect(page.locator('.start-choice')).toHaveCount(0)
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/ready-4-again.png' })
  await page.locator('.ready-link').click()
  await expect(page.locator('.start-choice .template-option')).toHaveCount(4)
  await page.goBack()
  await expect(page.locator('.start-choice')).toHaveCount(0)
  await expect(page.locator('.recent-exercise')).toHaveCount(1)
  await page.locator('.ready-link').click()
  await page.locator('.start-choice .template-option').first().click()
  await page.getByRole('button', { name: /^התחל:/ }).click()
  await expect(page.locator('.plan-item').first()).toBeVisible()
  await expect(page.locator('.picker')).toHaveCount(0)
})
