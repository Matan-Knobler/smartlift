import { expect, test, type APIRequestContext, type Page, type PlaywrightTestArgs } from '@playwright/test'

// What a coach sees of a linked trainee's workouts (the list by week and day, and one day),
// and what a trainee sees when they disconnect. The trainee's side goes straight to the server
const API = 'http://localhost:8000'

type Linked = { trainee: APIRequestContext; traineeId: number; email: string; first: number }

async function api(response: ReturnType<APIRequestContext['post']>) {
  const done = await response
  expect(done.ok(), await done.text()).toBe(true)
  return done
}

// A coach with one accepted trainee. The trainee did two workouts today: a tired one first (finished),
// then a sick one that is still running. The coach's own login is the page's, so page.request speaks as the coach
async function coachWithTrainee(page: Page, playwright: PlaywrightTestArgs['playwright']): Promise<Linked> {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coach${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.getByRole('button', { name: 'צור קוד' }).click()
  const code = await page.locator('.coach-code b').innerText()

  const trainee = await playwright.request.newContext()
  const email = `yossi${Date.now()}@example.com`
  const credentials = { email, password: 'lift-test-pass-9' }
  await api(trainee.post(`${API}/users`, { data: { ...credentials, role: 'trainee' } }))
  await api(trainee.post(`${API}/login`, { data: credentials }))
  const [squat, plank] = await (await trainee.get(`${API}/exercises`)).json()

  async function workout(sets: [{ id: number }, number, number][], readiness: string, end: boolean) {
    const { id } = await (await api(trainee.post(`${API}/workouts`))).json()
    for (const [exercise, kg, reps] of sets) {
      await api(trainee.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg: kg, reps } }))
    }
    await api(trainee.patch(`${API}/workouts/${id}`, { data: { readiness } }))
    if (end) await api(trainee.post(`${API}/workouts/${id}/end`))
    return id as number
  }
  const first = await workout([[squat, 60, 8], [squat, 65, 6], [plank, 0, 12]], 'tired', true)
  await workout([[squat, 70, 5]], 'sick', false)

  await api(trainee.post(`${API}/coach-links`, { data: { code } }))
  const links = await (await page.request.get(`${API}/coach-links`)).json()
  await api(page.request.post(`${API}/coach-links/${links[0].id}/accept`))
  return { trainee, traineeId: links[0].trainee_id, email, first }
}

function today() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

test('a coach goes from a trainee\'s week to one day of it', async ({ page, playwright }) => {
  const { traineeId, first } = await coachWithTrainee(page, playwright)

  // The first workout also happened 9 days ago, as far as the coach's screen can tell: that is another week
  await page.route(`**/trainees/${traineeId}/workouts?*`, async (route) => {
    const response = await route.fetch()
    const workouts = await response.json()
    const older = workouts.find((workout: { id: number }) => workout.id === first)
    older.started_at = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString()
    await route.fulfill({ response, json: workouts })
  })
  await page.goto(`/trainee/${traineeId}`)
  await expect(page.locator('.workout-week')).toHaveCount(2)
  const rows = page.locator('.workout-row')
  await expect(rows).toHaveCount(2)
  // Newest week first. Today's day shows its one workout (the sick one), the old day the tired one
  await expect(rows.nth(0)).toContainText('חולה')
  await expect(rows.nth(0)).toContainText('מתבצע')
  await expect(rows.nth(1)).toContainText('עייף')
  await page.unroute(`**/trainees/${traineeId}/workouts?*`)

  // Today has both workouts, earliest first, each exercise folded to one line
  await page.goto(`/trainee/${traineeId}`)
  await expect(page.locator('.workout-row')).toHaveCount(1)
  await expect(page.locator('.workout-row')).toContainText('4 סטים')
  await page.locator('.workout-row').click()
  await expect(page).toHaveURL(new RegExp(`/trainee/${traineeId}/day/${today()}$`))
  const sections = page.locator('.day-workout')
  await expect(sections).toHaveCount(2)
  await expect(sections.nth(0)).toContainText('עייף')
  await expect(sections.nth(1)).toContainText('חולה')
  // The latest workout starts open, the earlier one folded
  await expect(sections.nth(0)).not.toHaveAttribute('open')
  await expect(sections.nth(1)).toHaveAttribute('open')
  await sections.nth(0).locator(':scope > summary').click()
  const lines = sections.nth(0).locator('.exercise-line')
  await expect(lines).toHaveCount(2)
  await expect(lines.nth(0)).toContainText('הטוב ביותר 65 ק״ג × 6 חזרות')
  await expect(lines.nth(0)).not.toHaveAttribute('open')
  await lines.nth(0).locator('summary').click()
  await expect(lines.nth(0)).toHaveAttribute('open')
  await expect(lines.nth(0).locator('li')).toHaveCount(2)

  // A day has an address of its own, so a refresh and "back" work
  await page.reload()
  await expect(page.locator('.day-workout')).toHaveCount(2)
  await page.getByRole('link', { name: 'חזור' }).click()
  await expect(page.locator('.workout-row')).toBeVisible()
})

test('a coach writes a note on one exercise, and the trainee reads which exercise it is about', async ({ page, playwright }) => {
  const { trainee, traineeId } = await coachWithTrainee(page, playwright)

  await page.goto(`/trainee/${traineeId}/day/${today()}`)
  const earlier = page.locator('.day-workout').nth(0)
  await earlier.locator(':scope > summary').click()
  const line = earlier.locator('.exercise-line').nth(0)
  await line.locator('summary').click()
  await line.getByRole('button', { name: 'הערה על התרגיל' }).click()
  await line.locator('textarea').fill('גב ישר')
  await line.getByRole('button', { name: 'שלח הערה' }).click()
  await expect(line.getByRole('status')).toHaveText('✓ ההערה נשלחה')

  const [note] = await (await trainee.get(`${API}/notes`)).json()
  expect(note.text).toBe('גב ישר')
  expect(note.exercise_id).not.toBeNull()
  expect(note.workout_id).not.toBeNull()

  await page.getByRole('link', { name: 'חזור' }).click()
  await expect(page.locator('.notes-list li > small')).toContainText('מהאימון של')
})

test('the trainee sees the note while doing that exercise', async ({ page, playwright, browser }) => {
  const { trainee, traineeId } = await coachWithTrainee(page, playwright)
  const [squat] = await (await trainee.get(`${API}/exercises`)).json()
  await api(page.request.post(`${API}/trainees/${traineeId}/notes`, { data: { text: 'גב ישר', exercise_id: squat.id } }))

  // The trainee's own browser, with their login. Their second workout is still running
  const context = await browser.newContext({ storageState: await trainee.storageState() })
  const screen = await context.newPage()
  await screen.goto('/')
  await expect(screen.locator('.exercise-choice')).toBeVisible()
  await expect(screen.locator('.exercise-tip')).toHaveCount(0)
  await screen.locator('.exercise-choice').click()
  await screen.locator('.search-input').fill(squat.name_he ?? squat.name)
  await screen.locator('.picker-option').first().click()
  await screen.locator('.details-action .primary-button').click()
  await expect(screen.locator('.exercise-tip')).toContainText('גב ישר')
  await context.close()
})

test('an address that is not a day, or not a trainee of this coach, is handled', async ({ page, playwright }) => {
  const { traineeId } = await coachWithTrainee(page, playwright)

  // 31 February is not a day: the trainee's list opens instead
  await page.goto(`/trainee/${traineeId}/day/2026-02-31`)
  await expect(page.locator('.workout-row')).toBeVisible()
  await expect(page.locator('.day-workout')).toHaveCount(0)

  // Not this coach's trainee: the same answer for both screens, and no data
  await page.goto('/trainee/999999')
  await expect(page.getByRole('heading', { name: 'המתאמן הזה לא מחובר אליך' })).toBeVisible()
  await page.goto(`/trainee/999999/day/${today()}`)
  await expect(page.getByRole('heading', { name: 'המתאמן הזה לא מחובר אליך' })).toBeVisible()
})

test('a trainee who types a coach address gets no coach screen', async ({ page, browser, playwright }) => {
  const { traineeId, email } = await coachWithTrainee(page, playwright)
  const other = await (await browser.newContext()).newPage()
  await other.goto('/?auth=login')
  await other.locator('input[type=email]').fill(email)
  await other.locator('input[type=password]').fill('lift-test-pass-9')
  await other.locator('button[type=submit]').click()
  await expect(other.locator('.workout-layout')).toBeVisible()
  await other.goto(`/trainee/${traineeId}/day/${today()}`)
  // Their own workout screen is what opens, and no coach screen is built behind it
  await expect(other.locator('.workout-layout')).toBeVisible()
  await expect(other.locator('.day-workout, .trainee-screen')).toHaveCount(0)
})

test('when the list does not load, the coach can try again', async ({ page, playwright }) => {
  const { traineeId } = await coachWithTrainee(page, playwright)
  let broken = true
  await page.route(`**/trainees/${traineeId}/workouts?*`, (route) =>
    broken ? route.fulfill({ status: 500 }) : route.continue())
  await page.goto(`/trainee/${traineeId}`)
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לטעון את המתאמן')
  await expect(page.locator('.workout-row')).toHaveCount(0)
  broken = false
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.locator('.workout-row')).toBeVisible()
})

test('when a day does not load, the coach can try again', async ({ page, playwright }) => {
  const { traineeId } = await coachWithTrainee(page, playwright)
  // The workout list answers, and the sets of one workout do not
  let broken = true
  await page.route(`**/trainees/${traineeId}/workouts/*`, (route) =>
    broken ? route.fulfill({ status: 500 }) : route.continue())
  await page.goto(`/trainee/${traineeId}/day/${today()}`)
  await expect(page.getByRole('alert')).toContainText('לא הצלחנו לטעון את האימון')
  await expect(page.locator('.day-workout')).toHaveCount(0)
  broken = false
  await page.getByRole('button', { name: 'נסה שוב' }).click()
  await expect(page.locator('.day-workout')).toHaveCount(2)
})

test('a trainee disconnects from their coach, and the coach loses sight of them', async ({ page, browser, playwright }) => {
  const { traineeId, email } = await coachWithTrainee(page, playwright)
  const mine = await (await browser.newContext()).newPage()
  await mine.goto('/?auth=login')
  await mine.locator('input[type=email]').fill(email)
  await mine.locator('input[type=password]').fill('lift-test-pass-9')
  await mine.locator('button[type=submit]').click()
  await expect(mine.locator('.account')).toBeVisible()
  await mine.goto('/my-coach')
  await expect(mine.getByRole('heading', { name: 'המאמן שלך' })).toBeVisible()

  // The first answer is "no", and nothing changes
  await mine.getByRole('button', { name: 'נתק את המאמן' }).click()
  await expect(mine.getByRole('dialog')).toContainText('המאמן יפסיק לראות')
  await mine.getByRole('button', { name: 'ביטול' }).click()
  await expect(mine.getByRole('dialog')).toBeHidden()
  await expect(mine.getByRole('heading', { name: 'המאמן שלך' })).toBeVisible()

  // The server fails: the coach is still linked, and the screen says so
  let broken = true
  await mine.route('**/coach-links/*', (route) =>
    broken && route.request().method() === 'DELETE' ? route.fulfill({ status: 500 }) : route.continue())
  await mine.getByRole('button', { name: 'נתק את המאמן' }).click()
  await mine.getByRole('dialog').getByRole('button', { name: 'נתק את המאמן' }).click()
  await expect(mine.getByRole('alert')).toContainText('לא הצלחנו לנתק')
  await expect(mine.getByRole('heading', { name: 'המאמן שלך' })).toBeVisible()
  await page.goto(`/trainee/${traineeId}`)
  await expect(page.locator('.workout-row')).toBeVisible()

  // And then it works
  broken = false
  await mine.getByRole('button', { name: 'נתק את המאמן' }).click()
  await mine.getByRole('dialog').getByRole('button', { name: 'נתק את המאמן' }).click()
  await expect(mine.getByRole('heading', { name: 'אין לך מאמן' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'המתאמן הזה לא מחובר אליך' })).toBeVisible()
})

test('a coach sees where a trainee is hurt, until the trainee says they are better', async ({ page, playwright }) => {
  const { trainee, email } = await coachWithTrainee(page, playwright)
  await api(trainee.post(`${API}/injuries`, { data: { area: 'shoulder' } }))
  const { id: kneeId } = await (await api(trainee.post(`${API}/injuries`, { data: { area: 'knee' } }))).json()

  // On the home screen, in the list of people to contact, the row has a tag for each area
  await page.goto('/')
  const row = page.locator('.contact', { hasText: email })
  await expect(row).toContainText('כתף')
  await expect(row).toContainText('ברך')
  // And on the trainee's own screen, under their name
  await row.getByRole('link').click()
  await expect(page.locator('.trainee-injuries')).toContainText('כתף')
  await expect(page.locator('.trainee-injuries')).toContainText('ברך')

  await api(trainee.post(`${API}/injuries/${kneeId}/resolve`))
  await page.reload()
  await expect(page.locator('.trainee-injuries')).toContainText('כתף')
  await expect(page.locator('.trainee-injuries')).not.toContainText('ברך')
})

test('a trainee with no injuries is not shown as hurt', async ({ page, playwright }) => {
  const { traineeId } = await coachWithTrainee(page, playwright)
  await page.goto(`/trainee/${traineeId}`)
  await expect(page.locator('.workout-row')).toBeVisible()
  await expect(page.locator('.trainee-injuries')).toHaveCount(0)
})

test('the trainee reads a note, the coach sees that and can delete it', async ({ page, playwright, browser }) => {
  const { trainee, traineeId } = await coachWithTrainee(page, playwright)
  await api(page.request.post(`${API}/trainees/${traineeId}/notes`, { data: { text: 'כל הכבוד' } }))

  await page.goto(`/trainee/${traineeId}`)
  await expect(page.locator('.note-footer')).toContainText('עוד לא נקראה')

  const context = await browser.newContext({ storageState: await trainee.storageState(), viewport: { width: 390, height: 844 } })
  const screen = await context.newPage()
  await screen.goto('/programs')
  await expect(screen.locator('.note-new')).toBeVisible()
  await screen.locator('.notes-list').screenshot({ path: 'test-results/note-new.png' })
  await screen.locator('.note-open').click()
  await expect(screen.locator('.note-new')).toHaveCount(0)
  await context.close()

  await page.reload()
  await expect(page.locator('.note-footer')).toContainText('✓ נקראה')
  await page.getByRole('button', { name: 'מחק', exact: true }).click()
  await page.locator('.notes-list').screenshot({ path: 'test-results/note-delete.png' })
  await page.getByRole('button', { name: 'למחוק?' }).click()
  await expect(page.locator('.notes-list')).toHaveCount(0)
})
