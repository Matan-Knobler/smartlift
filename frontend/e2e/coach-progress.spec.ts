import { expect, test, type APIRequestContext, type Page, type PlaywrightTestArgs } from '@playwright/test'

// The card with a trainee's progress on the coach's screen, and the graph it opens
const API = 'http://localhost:8000'

type Exercise = { id: number }

async function api(response: ReturnType<APIRequestContext['post']>) {
  const done = await response
  expect(done.ok(), await done.text()).toBe(true)
  return done
}

// A coach with one accepted trainee, who did one exercise in 3 workouts and has a sore lower back
async function coachAndTrainee(page: Page, playwright: PlaywrightTestArgs['playwright']) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coach${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.getByRole('button', { name: 'צור קוד' }).click()
  const code = await page.locator('.coach-code b').innerText()

  const trainee = await playwright.request.newContext()
  const credentials = { email: `noa${Date.now()}@example.com`, password: 'lift-test-pass-9' }
  await api(trainee.post(`${API}/users`, { data: { ...credentials, role: 'trainee' } }))
  await api(trainee.post(`${API}/login`, { data: credentials }))
  const exercises: Exercise[] = await (await trainee.get(`${API}/exercises`)).json()
  // Exercise 1 of the starter library loads the neck and the lower back
  const squat = exercises.find((exercise) => exercise.id === 1)!
  for (const kg of [60, 62.5, 65]) {
    const { id } = await (await api(trainee.post(`${API}/workouts`))).json()
    await api(trainee.post(`${API}/sets`, { data: { exercise_id: squat.id, weight_kg: kg, reps: 8 } }))
    await api(trainee.post(`${API}/workouts/${id}/end`))
  }
  await api(trainee.post(`${API}/injuries`, { data: { area: 'lower_back' } }))

  await api(trainee.post(`${API}/coach-links`, { data: { code } }))
  const [link] = await (await page.request.get(`${API}/coach-links`)).json()
  await api(page.request.post(`${API}/coach-links/${link.id}/accept`))
  return { traineeId: link.trainee_id as number, exercises, squat }
}

test('a coach opens the card, goes to a graph and comes back to the open card', async ({ page, playwright }) => {
  const { traineeId, squat } = await coachAndTrainee(page, playwright)
  // All 3 workouts were just now, which is one day. The graph needs 3, so they are spread here
  await page.route(`${API}/trainees/${traineeId}/exercises/${squat.id}/progress`, async (route) => {
    const progress = await (await route.fetch()).json()
    const [point] = progress.points
    const points = [14, 7, 0].map((ago) => ({ ...point, when: new Date(Date.parse(point.when) - ago * 86400000).toISOString() }))
    await route.fulfill({ json: { ...progress, points } })
  })
  await page.goto(`/trainee/${traineeId}`)

  const card = page.locator('.trainee-progress')
  await expect(card.locator('.trainee-check')).toContainText('לבדיקה (פציעה)')
  await expect(card.locator('li')).toHaveCount(0)
  await card.getByRole('button', { expanded: false }).click()
  await expect(card.locator('li')).toHaveCount(1)
  await expect(card.locator('li')).toContainText('פציעה פעילה: גב תחתון')

  await card.locator('li a').click()
  await expect(page).toHaveURL(`/trainee/${traineeId}/exercise/${squat.id}`)
  await expect(page.locator('.graph-hurting')).toHaveText('פציעה פעילה: גב תחתון')
  await expect(page.locator('.chart')).toBeVisible()
  // When it hurt, and what hurt before, stay with the trainee
  await expect(page.locator('.chart-injury')).toHaveCount(0)

  await page.getByRole('link', { name: 'חזור' }).click()
  await expect(card.locator('li')).toHaveCount(1)
})

test('what to check comes first, and the closed card sums up the rest', async ({ page, playwright }) => {
  const { traineeId, exercises } = await coachAndTrainee(page, playwright)
  // The server can't be asked for workouts in the past, so the rows are written here, the latest first
  const row = (index: number, trend: string, hurting: string[]) => ({
    exercise_id: exercises[index].id, kind: 'weight', workouts: 4, last_done: new Date(Date.now() - index * 86400000).toISOString(),
    last: { weight_kg: 50, reps: 8, height: 63 }, trend, line: [], hurting_areas: hurting,
  })
  const rows = [row(0, 'up', []), row(1, 'same', []), row(2, 'down', []), row(3, 'up', []), row(4, 'up', ['shoulder']), row(5, 'down', ['shoulder'])]
  await page.route(`**/trainees/${traineeId}/progress`, (route) => route.fulfill({ json: rows }))
  await page.goto(`/trainee/${traineeId}`)

  const card = page.locator('.trainee-progress')
  await expect(card.locator('.trainee-check')).toContainText(/לבדיקה \(פציעה\).*ועוד 2/)
  await expect(card.locator('small')).toHaveText('2 בעלייה · 1 יציב')
  await card.getByRole('button', { expanded: false }).click()

  const links = card.locator('li a')
  const shown = () => links.evaluateAll((all) => all.map((link) => Number(link.getAttribute('data-exercise'))))
  expect(await shown()).toEqual([5, 4, 2].map((index) => exercises[index].id))
  await card.getByRole('button', { name: 'הצג הכל (6)' }).click()
  expect(await shown()).toEqual([5, 4, 2, 0, 1, 3].map((index) => exercises[index].id))
})
