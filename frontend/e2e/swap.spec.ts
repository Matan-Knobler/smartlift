import { expect, test, type Page } from '@playwright/test'

// Another exercise instead of a planned one, in one workout only. A swap because of an injury is in injuries.spec.ts
const API = 'http://localhost:8000'
type Listed = { id: number; name: string; name_he: string | null }

const BENCH = 'Barbell Bench Press - Medium Grip'
const DUMBBELLS = 'Dumbbell Bench Press'
const SQUAT = 'Barbell Squat'

async function signUp(page: Page, name: string) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`${name}${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  const library: Listed[] = await (await page.request.get(`${API}/exercises`)).json()
  return (english: string) => {
    const found = library.find((exercise) => exercise.name === english)!
    return { id: found.id, name: found.name_he ?? found.name }
  }
}

// Starts a workout that follows a plan with these days, on the first one
async function startPlan(page: Page, days: { exercise_id: number; sets: number; reps: number; weight_kg: number | null }[][]) {
  await page.request.post(`${API}/programs`, {
    data: { name: 'P', days: days.map((exercises, index) => ({ name: `Day ${index + 1}`, exercises })) },
  })
  await page.reload()
  await page.locator('.workout-start').click()
  await page.getByRole('button', { name: 'Day 1' }).click()
}

const choice = (page: Page) => page.locator('.exercise-choice')
const weight = (page: Page) => page.locator('.add-form input').first()
const swapButton = (page: Page) => page.locator('.swap-button')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'מה לעשות במקום?' })

async function addSet(page: Page) {
  const saved = page.waitForResponse((response) => response.url().endsWith('/sets') && response.request().method() === 'POST')
  await page.locator('.add-form .primary-button').click()
  await saved
  // Faster than a person, the next tap would count as a double tap of this one
  await page.waitForTimeout(700)
}

test('a taken bench: two sets, a swap, and only the third set is left', async ({ page }) => {
  const find = await signUp(page, 'taken')
  const [bench, dumbbells, squat] = [find(BENCH), find(DUMBBELLS), find(SQUAT)]
  // The last time with dumbbells was 22.5
  await page.request.post(`${API}/sets`, { data: { exercise_id: dumbbells.id, weight_kg: 22.5, reps: 10 } })
  const old = await (await page.request.get(`${API}/workouts/current`)).json()
  await page.request.post(`${API}/workouts/${old.id}/end`)
  await startPlan(page, [[
    { exercise_id: bench.id, sets: 3, reps: 8, weight_kg: 60 },
    { exercise_id: squat.id, sets: 3, reps: 5, weight_kg: 90 },
  ]])
  await expect(choice(page)).toContainText(bench.name)
  await addSet(page)
  await addSet(page)
  await expect(page.locator('.plan-list .now small:not(.plan-note)')).toHaveText('2 מתוך 3 סטים')

  await swapButton(page).click()
  await expect(dialog(page)).toContainText('רק לאימון הזה')
  await expect(dialog(page).locator('.swap-option')).toHaveCount(3)
  await expect(dialog(page).locator('.swap-option').first()).toContainText('דאמבלים')
  await page.screenshot({ path: 'test-results/swap-dialog.png' })
  await dialog(page).locator('.swap-option').first().click()

  // The other exercise, with the weight from last time, and the two sets still count
  await expect(dialog(page)).toBeHidden()
  await expect(choice(page)).toContainText(dumbbells.name)
  await expect(weight(page)).toHaveValue('22.5')
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(dumbbells.name)
  await expect(page.locator('.plan-list .now small:not(.plan-note)')).toHaveText('2 מתוך 3 סטים')
  await page.screenshot({ path: 'test-results/swap-after.png' })

  // One set finishes it, and the form moves on to the squat with its own weight
  await addSet(page)
  await expect(choice(page)).toContainText(squat.name)
  await expect(weight(page)).toHaveValue('90')
  const first = page.locator('.plan-list li').first()
  await expect(first).toContainText(`במקום ${bench.name}, רק היום`)
  await expect(page.locator('.plan-check[aria-pressed=true]')).toHaveCount(1)
  // The two sets from before the swap can still be reached and corrected
  const earlier = page.getByRole('list', { name: 'תרגילים נוספים שעשית' }).getByRole('button')
  await expect(earlier).toContainText(bench.name)
  await expect(earlier).toContainText('שני סטים')

  // On the server and not only here
  await page.reload()
  await expect(first).toContainText(`במקום ${bench.name}, רק היום`)
  await expect(page.locator('.plan-check[aria-pressed=true]')).toHaveCount(1)

  // The day in the history says what it was instead of
  await page.goto('/history')
  await page.request.post(`${API}/workouts/${(await (await page.request.get(`${API}/workouts/current`)).json()).id}/end`)
  const day = new Date()
  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  await page.goto(`/history/${iso}`)
  await expect(page.locator('.exercise-line').filter({ hasText: `במקום ${bench.name}` })).toContainText(dumbbells.name)
  await page.screenshot({ path: 'test-results/swap-history.png' })
})

test('going back: from the window, and from the list of the day', async ({ page }) => {
  const find = await signUp(page, 'back')
  const [bench, dumbbells, squat] = [find(BENCH), find(DUMBBELLS), find(SQUAT)]
  await startPlan(page, [[
    { exercise_id: squat.id, sets: 3, reps: 5, weight_kg: 90 },
    { exercise_id: bench.id, sets: 3, reps: 8, weight_kg: 60 },
  ]])
  await expect(weight(page)).toHaveValue('90')
  // The second exercise, not the next one
  await page.locator('.plan-item').nth(1).click()
  await expect(weight(page)).toHaveValue('60')
  await swapButton(page).click()
  await expect(dialog(page).getByRole('button', { name: 'חזור לתרגיל שבתוכנית' })).toHaveCount(0)
  await dialog(page).locator('.swap-option').first().click()
  await expect(choice(page)).toContainText(dumbbells.name)
  // Never done before, so the weight is the trainee's to find, and a typed one stays
  await expect(weight(page)).toHaveValue('')
  await weight(page).fill('20')

  await swapButton(page).click()
  await dialog(page).getByRole('button', { name: 'חזור לתרגיל שבתוכנית' }).click()
  await expect(choice(page)).toContainText(bench.name)
  await expect(weight(page)).toHaveValue('60')

  await swapButton(page).click()
  await dialog(page).locator('.swap-option').first().click()
  await expect(choice(page)).toContainText(dumbbells.name)
  await page.locator('.plan-list li').nth(1).getByRole('button', { name: 'חזור לתרגיל שבתוכנית' }).click()
  await expect(choice(page)).toContainText(bench.name)
  await expect(page.locator('.plan-list')).not.toContainText('רק היום')
})

test('the weight typed while the swap is being saved stays', async ({ page }) => {
  const find = await signUp(page, 'slow')
  await startPlan(page, [[{ exercise_id: find(BENCH).id, sets: 3, reps: 8, weight_kg: 60 }]])
  await expect(weight(page)).toHaveValue('60')
  await page.route('**/swaps/0', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700))
    await route.continue()
  })
  await swapButton(page).click()
  await dialog(page).locator('.swap-option').first().click()
  await weight(page).fill('17.5')
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(find(DUMBBELLS).name)
  await expect(weight(page)).toHaveValue('17.5')
})

test('when saving fails, the form goes back to the planned exercise and says so', async ({ page }) => {
  const find = await signUp(page, 'fails')
  await startPlan(page, [[{ exercise_id: find(BENCH).id, sets: 3, reps: 8, weight_kg: 60 }]])
  await page.route('**/swaps/0', (route) => route.fulfill({ status: 500 }))
  await swapButton(page).click()
  await dialog(page).locator('.swap-option').first().click()
  await expect(page.getByText('יש תקלה אצלנו. נסה שוב בעוד רגע')).toBeVisible()
  await expect(choice(page)).toContainText(find(BENCH).name)
  await expect(weight(page)).toHaveValue('60')
})

test('no suggestion, and suggestions that fail, still lead to the whole library', async ({ page }) => {
  const find = await signUp(page, 'library')
  const [extension, fly] = [find('Leg Extensions'), find('Butterfly')]
  await startPlan(page, [[{ exercise_id: extension.id, sets: 3, reps: 12, weight_kg: 40 }]])
  await swapButton(page).click()
  await expect(dialog(page)).toContainText('אין לנו הצעה לתרגיל הזה')
  await page.getByRole('button', { name: 'ביטול' }).click()

  await page.route('**/options', (route) => route.fulfill({ status: 500 }))
  await swapButton(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('לא הצלחנו לטעון הצעות')
  await dialog(page).getByRole('button', { name: 'כל התרגילים' }).click()
  const picker = page.locator('.picker')
  await picker.locator('.search-input').fill(fly.name)
  await picker.locator('.picker-option').first().click()
  await page.getByRole('button', { name: 'הוסף לאימון' }).click()
  await expect(choice(page)).toContainText(fly.name)
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(fly.name)
})

test('another day clears the swap, and an exercise chosen freely has no swap button', async ({ page }) => {
  const find = await signUp(page, 'days')
  const [bench, squat] = [find(BENCH), find(SQUAT)]
  await startPlan(page, [
    [{ exercise_id: bench.id, sets: 3, reps: 8, weight_kg: 60 }],
    [{ exercise_id: squat.id, sets: 3, reps: 5, weight_kg: 90 }],
  ])
  await swapButton(page).click()
  await dialog(page).locator('.swap-option').first().click()
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(find(DUMBBELLS).name)

  // The list of the day stays open between the two changes
  for (const [day, planned] of [['Day 2', squat], ['Day 1', bench]] as const) {
    await page.getByRole('button', { name: 'החלף יום או תוכנית' }).click()
    await page.getByRole('button', { name: day }).click()
    await expect(page.locator('.plan-list .now .plan-name')).toHaveText(planned.name)
    await expect(choice(page)).toContainText(planned.name)
  }

  await expect(swapButton(page)).toBeVisible()
  await choice(page).click()
  await page.locator('.picker .search-input').fill(find('Butterfly').name)
  await page.locator('.picker .picker-option').first().click()
  await page.getByRole('button', { name: 'הוסף לאימון' }).click()
  await expect(choice(page)).toContainText(find('Butterfly').name)
  await expect(swapButton(page)).toHaveCount(0)
})

test('an injury in the middle: the same button, but until it heals, and sets from before the swap count', async ({ page }) => {
  const find = await signUp(page, 'hurt')
  const [squat, legPress] = [find(SQUAT), find('Leg Press')]
  await startPlan(page, [[{ exercise_id: squat.id, sets: 3, reps: 5, weight_kg: 90 }]])
  await expect(weight(page)).toHaveValue('90')
  await addSet(page)
  await addSet(page)
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'גב תחתון' }).click()
  await page.locator('.injury-now').getByRole('button', { name: 'החלף' }).click()
  await expect(dialog(page)).toContainText('עד שתסמן שהפציעה עברה')
  await dialog(page).getByRole('listitem').filter({ hasText: legPress.name }).getByRole('button', { name: 'בחר' }).click()
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(legPress.name)
  await expect(page.locator('.plan-list .now small:not(.plan-note)')).toHaveText('2 מתוך 3 סטים')

  // Choosing again is about the squat, and not about the leg press that stands in for it
  await swapButton(page).click()
  await expect(dialog(page)).toContainText('עד שתסמן שהפציעה עברה')

  // The one that was chosen is marked instead of offered again, and there is nothing left to cancel
  const row = dialog(page).getByRole('listitem').filter({ hasText: legPress.name })
  await expect(row).toContainText('✓ נבחר')
  await expect(row.getByRole('button')).toHaveCount(0)
  await expect(dialog(page).getByRole('button', { name: 'ביטול' })).toHaveCount(0)
  // The small phone screen has room for all of it, down to the button that closes it
  await page.setViewportSize({ width: 390, height: 664 })
  await expect(dialog(page).getByRole('button', { name: 'סגור' })).toBeInViewport({ ratio: 1 })
  await dialog(page).getByRole('button', { name: 'סגור' }).click()
  await expect(dialog(page)).toHaveCount(0)

  await swapButton(page).click()
  await dialog(page).getByRole('button', { name: 'חזור לתרגיל שבתוכנית' }).click()
  await expect(choice(page)).toContainText(squat.name)
  await expect(weight(page)).toHaveValue('90')
  await expect(page.locator('.plan-list')).not.toContainText('במקום')
  // Not swapped any more, so there is nothing to go back to
  await page.locator('.injury-now').getByRole('button', { name: 'החלף' }).click()
  await expect(dialog(page).getByRole('button', { name: 'ביטול' })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'חזור לתרגיל שבתוכנית' })).toHaveCount(0)
})

test('with an injury the whole library is open too, and what is chosen there stays until it heals', async ({ page }) => {
  const find = await signUp(page, 'hurtall')
  const [squat, deadlift, curl] = [find(SQUAT), find('Barbell Deadlift'), find('Seated Leg Curl')]
  await startPlan(page, [[{ exercise_id: squat.id, sets: 3, reps: 5, weight_kg: 90 }]])
  await expect(weight(page)).toHaveValue('90')
  // After the program: a new one with an exercise that hurts is refused
  await page.request.post(`${API}/injuries`, { data: { area: 'lower_back' } })
  await page.reload()
  await page.locator('.injury-now').getByRole('button', { name: 'החלף' }).click()
  await dialog(page).getByRole('button', { name: 'כל התרגילים' }).click()
  const picker = page.locator('.picker')

  // What loads the injury can't be taken from here either
  await picker.locator('.search-input').fill(deadlift.name)
  await picker.locator('.picker-option').filter({ hasText: deadlift.name }).first().click()
  await expect(page.locator('.details')).toContainText('מעמיס על גב תחתון')
  await expect(page.getByRole('button', { name: 'הוסף לאימון' })).toHaveCount(0)
  await page.goBack()

  await picker.locator('.search-input').fill(curl.name)
  await picker.locator('.picker-option').filter({ hasText: curl.name }).first().click()
  await page.getByRole('button', { name: 'הוסף לאימון' }).click()
  await expect(page.locator('.plan-list .now .plan-name')).toHaveText(curl.name)
  await expect(page.locator('.plan-list')).toContainText('בגלל הפציעה')
  // Saved for every program, not for today only
  const [program] = await (await page.request.get(`${API}/programs/current`)).json()
  expect(program.days[0].exercises[0].swap_exercise_id).toBe(curl.id)

  // Not one of the suggestions, so the window says it in a line of its own
  await swapButton(page).click()
  await expect(dialog(page)).toContainText(`בינתיים: ${curl.name}`)
})

test('without a program an injured exercise can be replaced from the whole library too', async ({ page }) => {
  const find = await signUp(page, 'hurtfree')
  const [squat, curl] = [find(SQUAT), find('Seated Leg Curl')]
  await page.request.post(`${API}/injuries`, { data: { area: 'lower_back' } })
  await page.reload()
  await page.locator('.workout-start').click()
  const pick = async (name: string) => {
    await page.locator('.picker .search-input').fill(name)
    await page.locator('.picker .picker-option').filter({ hasText: name }).first().click()
    await page.getByRole('button', { name: 'הוסף לאימון' }).click()
  }
  await pick(squat.name)
  await weight(page).fill('100')
  await page.locator('.add-form input').last().fill('5')
  await page.locator('.injury-now').getByRole('button', { name: 'החלף' }).click()
  await dialog(page).getByRole('button', { name: 'כל התרגילים' }).click()
  await pick(curl.name)
  await expect(choice(page)).toContainText(curl.name)
  // Never done, so nothing of the squat stays in the form
  await expect(weight(page)).toHaveValue('')
  await expect(page.locator('.add-form .primary-button')).toBeDisabled()
  await expect(page.locator('.injury-now')).toHaveCount(0)
})
