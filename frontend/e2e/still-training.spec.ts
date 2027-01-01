import { expect, test, type Page } from '@playwright/test'

// "Still training?" after 20 quiet minutes. Needs the server running, like workout.spec.ts

async function workoutLeftQuiet(page: Page) {
  // The browser's clock is ours, so 20 minutes pass at once. The server's clock stays real
  await page.clock.install()
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`quiet${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  // A workout without a program starts on the "how to start?" screen, itself a dialog.
  // The question has to come out on top of it
  await expect(page.getByRole('dialog', { name: 'איך מתחילים?' })).toBeVisible()
  await page.clock.fastForward('21:00')
}

const question = (page: Page) => page.getByRole('dialog', { name: 'עדיין מתאמן?' })

test('the question takes the focus, and Escape means still going', async ({ page }) => {
  await workoutLeftQuiet(page)
  await expect(question(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'כן, ממשיך' })).toBeFocused()

  // The server is told, so it doesn't end the workout by itself
  const told = page.waitForRequest((request) => request.url().endsWith('/workouts/current/ping'))
  await page.keyboard.press('Escape')
  await told
  await expect(question(page)).toBeHidden()
  await expect(page.locator('.workout-start')).toBeHidden()

  // And it asks again after another 20 quiet minutes
  await page.clock.fastForward('21:00')
  await expect(question(page)).toBeVisible()
  await page.getByRole('button', { name: 'כן, ממשיך' }).click()
  await expect(question(page)).toBeHidden()
})

test('"I am done" ends the workout', async ({ page }) => {
  await workoutLeftQuiet(page)
  await question(page).getByRole('button').nth(1).click()
  await expect(question(page)).toBeHidden()
  await expect(page.locator('.workout-start')).toBeVisible()
})
