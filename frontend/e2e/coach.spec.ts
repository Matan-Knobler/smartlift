import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// A coach's first day: make a code, get a request, accept it, and see the trainee's week.
// The trainee has no screen for this yet, so their side goes straight to the server
const API = 'http://localhost:8000'

async function signUpTrainee(request: APIRequestContext, name: string) {
  const email = `${name}${Date.now()}@example.com`
  const credentials = { email, password: 'password123' }
  await request.post(`${API}/users`, { data: { ...credentials, role: 'trainee' } })
  await request.post(`${API}/login`, { data: credentials })
  return email
}

// Text in the color of its own button is there for every other check, but nobody can read it
async function expectReadableButtons(page: Page) {
  const unreadable = await page.locator('button:visible').evaluateAll((buttons) => {
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/[\d.]+/g)!.map((part) => {
        const value = Number(part) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // A see-through button shows whatever is behind it
    const background = (element: Element | null): string => {
      if (element === null) return 'rgb(255, 255, 255)'
      const color = getComputedStyle(element).backgroundColor
      return color === 'rgba(0, 0, 0, 0)' ? background(element.parentElement) : color
    }
    return buttons
      .filter((button) => {
        const [light, dark] = [luminance(getComputedStyle(button).color), luminance(background(button))].sort((a, b) => b - a)
        return (light + 0.05) / (dark + 0.05) < 4.5
      })
      .map((button) => button.textContent)
  })
  expect(unreadable).toEqual([])
}

test('a coach accepts a trainee and sees their week', async ({ page, playwright }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`coach${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('password123')
  await page.getByRole('radio', { name: 'מאמן' }).click()
  await page.locator('button[type=submit]').click()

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
  expect((await trainee.post(`${API}/coach-links`, { data: { code } })).status()).toBe(201)

  await page.reload()
  await page.getByRole('button', { name: /מבקש אחד להצטרף/ }).click()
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
  await expect(page.getByRole('img', { name: 'יום אימון אחד ב-7 הימים האחרונים' })).toBeVisible()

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
