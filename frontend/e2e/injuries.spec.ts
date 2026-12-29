import { expect, test, type Page } from '@playwright/test'

// A trainee says where it hurts, and says when it stopped. What the coach sees of it is in trainee-workouts.spec.ts

async function signUpTrainee(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`noa${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מתאמן', exact: true }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.getByRole('button', { name: 'סמן פציעה' })).toBeVisible()
}

test('a trainee marks where it hurts and says when they are better', async ({ page }) => {
  await signUpTrainee(page)
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  const dialog = page.getByRole('dialog')
  // A stray Enter on opening must mark nothing, so the focus starts on Cancel and not on the first area
  await expect(dialog.getByRole('button', { name: 'ביטול' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toHaveCount(0)

  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await dialog.getByRole('button', { name: 'כתף' }).click()
  const injuries = page.getByRole('list', { name: 'פציעות פעילות' })
  await expect(injuries).toContainText('כתף')

  // The same area is not offered twice
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await expect(dialog.getByRole('button', { name: 'כתף' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'ברך' })).toBeVisible()
  await dialog.getByRole('button', { name: 'ברך' }).click()
  await expect(injuries.getByRole('listitem')).toHaveCount(2)

  // It is on the server, not only on the screen
  await page.reload()
  await expect(injuries.getByRole('listitem')).toHaveCount(2)

  // One tap says it healed, and for a few seconds it can be taken back
  await page.getByRole('button', { name: 'חזרתי לכשירות: כתף' }).click()
  await expect(injuries.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('button', { name: 'בטל', exact: true }).click()
  await expect(injuries.getByRole('listitem')).toHaveCount(2)
  const healed = page.waitForResponse((response) => response.url().includes('/resolve'))
  await page.getByRole('button', { name: 'חזרתי לכשירות: כתף' }).click()
  await healed
  await expect(injuries.getByRole('listitem')).toHaveCount(1)
  await expect(injuries).not.toContainText('כתף')
  await page.reload()
  await expect(injuries.getByRole('listitem')).toHaveCount(1)
  await expect(injuries).toContainText('ברך')
})

test('when saving fails, the injury is not shown as saved', async ({ page }) => {
  await signUpTrainee(page)
  let broken = true
  await page.route('**/injuries', (route) =>
    broken && route.request().method() === 'POST' ? route.fulfill({ status: 500 }) : route.continue())
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'גב תחתון' }).click()
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לשמור')
  await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toHaveCount(0)

  broken = false
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'גב תחתון' }).click()
  await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toContainText('גב')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('when "I am better" fails, the injury stays', async ({ page }) => {
  await signUpTrainee(page)
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'מרפק' }).click()
  await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toContainText('מרפק')

  await page.route('**/injuries/*/resolve', (route) => route.fulfill({ status: 500 }))
  await page.getByRole('button', { name: 'חזרתי לכשירות: מרפק' }).click()
  // Undo is offered for five seconds first
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לשמור', { timeout: 9000 })
  await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toContainText('מרפק')
})

test('when the injuries do not load, the trainee can try again', async ({ page }) => {
  let broken = true
  await page.route('**/injuries', (route) =>
    broken && route.request().method() === 'GET' ? route.fulfill({ status: 500 }) : route.continue())
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`noa${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מתאמן', exact: true }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לטעון את הפציעות')
  await expect(page.getByRole('button', { name: 'סמן פציעה' })).toHaveCount(0)

  broken = false
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.getByRole('button', { name: 'סמן פציעה' })).toBeVisible()
})

// The laptop screen is one page (see workout.spec.ts). Injuries must fit beside the rest timer, however many there are
test('many injuries do not make the laptop screen scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1152, height: 660 })
  await signUpTrainee(page)
  for (const area of ['כתף', 'ברך', 'גב תחתון', 'צוואר']) {
    await page.getByRole('button', { name: 'סמן פציעה' }).click()
    await page.getByRole('dialog').getByRole('button', { name: area, exact: true }).click()
    await expect(page.getByRole('list', { name: 'פציעות פעילות' })).toContainText(area)
  }
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.search-input').fill('Barbell Curl')
  await page.locator('.picker-option').first().click()
  await page.locator('.stepper-row input').nth(0).fill('60')
  await page.locator('.stepper-row input').nth(1).fill('5')
  await page.locator('.add-form .primary-button').click()
  await expect(page.locator('.rest')).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('an exercise that loads an injury is marked during the workout, and a swap stays until it heals', async ({ page }) => {
  await signUpTrainee(page)
  const exercises: { id: number; name: string; name_he: string | null }[] = await (await page.request.get('http://localhost:8000/exercises')).json()
  const named = (name: string) => exercises.find((exercise) => exercise.name === name)!
  const [squat, legPress] = [named('Barbell Squat'), named('Leg Press')]
  await page.request.post('http://localhost:8000/programs', {
    data: { name: 'Legs', days: [{ name: 'A', exercises: [{ exercise_id: squat.id, sets: 3, reps: 8, weight_kg: 80 }] }] },
  })
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.plan-day').first().click()
  await expect(page.locator('.exercise-choice')).toContainText(squat.name_he!)
  await expect(page.locator('.injury-now')).toHaveCount(0)

  // Marked in the middle of the workout, and the exercise in the form says so at once
  await page.getByRole('button', { name: 'סמן פציעה' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'גב תחתון' }).click()
  await expect(page.locator('.injury-now')).toContainText('מעמיס על גב תחתון')
  await page.locator('.injury-now').getByRole('button', { name: 'החלף' }).click()
  await page.getByRole('dialog').getByRole('listitem').filter({ hasText: legPress.name_he! }).getByRole('button', { name: 'בחר' }).click()
  await expect(page.locator('.exercise-choice')).toContainText(legPress.name_he!)
  await expect(page.locator('.injury-now')).toHaveCount(0)
  await expect(page.locator('.plan-list .now')).toContainText(legPress.name_he!)

  // Still there after a reload, and the plan says what it stands in for
  await page.reload()
  await expect(page.locator('.plan-list')).toContainText(`במקום ${squat.name_he}`)

  // Healed: the plan is back to what it says
  const healed = page.waitForResponse((response) => response.url().includes('/resolve'))
  await page.getByRole('button', { name: 'חזרתי לכשירות: גב תחתון' }).click()
  await healed
  await expect(page.locator('.plan-list')).toContainText(squat.name_he!)
  await expect(page.locator('.plan-list')).not.toContainText('במקום')
})

test('without a program too, an exercise that loads an injury shows a replacement and is not added', async ({ page }) => {
  await signUpTrainee(page)
  await page.request.post('http://localhost:8000/injuries', { data: { area: 'lower_back' } })
  await page.reload()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()
  await page.locator('.search-input').fill('Barbell Squat')
  await page.locator('.picker-option-blocked').first().click()
  await expect(page.locator('.details')).toContainText('מעמיס על גב תחתון')
  await expect(page.getByRole('button', { name: 'הוסף לאימון' })).toHaveCount(0)
  await page.locator('.details').getByRole('listitem').getByRole('button').first().click()
  await expect(page.locator('.picker')).toHaveCount(0)
  await expect(page.locator('.injury-now')).toHaveCount(0)
  await expect(page.locator('.stepper-row')).toBeVisible()
})
