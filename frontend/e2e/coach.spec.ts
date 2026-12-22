import { expect, test, type APIRequestContext } from '@playwright/test'
import { expectReadableButtons } from './readable'

// A coach's first day: make a code, get a request, accept it, and see the trainee's week.
// The trainee's side goes straight to the server here. Their screen is tested in join.spec.ts
const API = 'http://localhost:8000'

async function signUpTrainee(request: APIRequestContext, name: string) {
  const email = `${name}${Date.now()}@example.com`
  const credentials = { email, password: 'lift-test-pass-9' }
  await request.post(`${API}/users`, { data: { ...credentials, role: 'trainee' } })
  await request.post(`${API}/login`, { data: credentials })
  return email
}

test('a coach accepts a trainee and sees their week', async ({ page, playwright }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coach${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()

  // No trainees yet, so the screen is about the code
  await expect(page.getByRole('heading', { name: 'עוד אין לך מתאמנים' })).toBeVisible()
  await expectReadableButtons(page)
  await page.getByRole('button', { name: 'צור קוד' }).click()
  const code = await page.locator('.coach-code b').innerText()
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/)

  // The trainee trains today and asks for this coach
  const trainee = await playwright.request.newContext()
  const email = await signUpTrainee(trainee, 'yossi')
  await trainee.post(`${API}/workouts`)
  // An empty workout is not a training day. A set makes it one
  const [exercise] = await (await trainee.get(`${API}/exercises`)).json()
  await trainee.post(`${API}/sets`, { data: { exercise_id: exercise.id, weight_kg: 60, reps: 8 } })
  expect((await trainee.post(`${API}/coach-links`, { data: { code } })).status()).toBe(201)

  await page.reload()
  await page.getByRole('button', { name: /בקשת הצטרפות אחת/ }).click()
  await expectReadableButtons(page)
  // On a phone too, the coach sees the whole address before letting someone in
  const desktop = page.viewportSize()!
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(page.getByRole('dialog').getByText('@example.com')).toBeVisible()
  await page.setViewportSize(desktop)
  await page.getByRole('dialog').getByRole('button', { name: 'אשר' }).click()

  // The window closes after the last request, and today's plate is on the bar
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.locator('.trainee')).toContainText(email)
  await expect(page.getByRole('img', { name: 'יום אימון אחד השבוע' })).toBeVisible()

  // The coach's own workouts have an address of their own, so a refresh and "back" work
  await page.getByRole('link', { name: 'האימונים שלי' }).click()
  await page.reload()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.trainee')).toBeVisible()

  // The trainee leaves, and the coach no longer sees them
  const [link] = await (await trainee.get(`${API}/coach-links`)).json()
  await trainee.delete(`${API}/coach-links/${link.id}`)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'עוד אין לך מתאמנים' })).toBeVisible()
})
