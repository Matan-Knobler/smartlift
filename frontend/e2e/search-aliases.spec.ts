import { expect, test } from '@playwright/test'

// Gym slang in Hebrew letters finds the exercise, though its shown name is different.
// Needs the server running. It signs up a new user each time, so runs never collide

test('the picker finds exercises by what people call them in the gym', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`alias${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()

  const search = page.locator('.search-input')
  const names = page.locator('.picker-option-name')

  // The shown name starts with the gym word and has the plain Hebrew in brackets
  await search.fill('לג פרס')
  await expect(names.filter({ hasText: 'מכונת רגליים' }).first()).toBeVisible()

  // A hyphen or a quote mark in what they type doesn't stop the match
  await search.fill('לג-פרס')
  await expect(names.filter({ hasText: 'מכונת רגליים' }).first()).toBeVisible()

  await search.fill('סקוט קרל')
  await expect(names.filter({ hasText: 'סקוט' }).first()).toBeVisible()

  // English still works, with a space where the name has a hyphen
  await search.fill('pull up')
  await expect(page.locator('.picker-option').first()).toBeVisible()

  // A word that isn't in the shown name is shown under it, so it's clear why the exercise is in the list
  await search.fill('לט פולדאון')
  await expect(page.locator('.picker-option-found').first()).toContainText('לט פולדאון')

  // Nonsense finds nothing
  await search.fill('xqzzv')
  await expect(page.locator('.picker-option')).toHaveCount(0)
})

test('an area opens with the common exercises first', async ({ page }) => {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`popular${Date.now()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await page.locator('.workout-start').click()
  await page.locator('.start-answer').last().click()

  await page.locator('.area-card', { hasText: 'חזה' }).click()
  await expect(page.locator('.picker-option-name').first()).toContainText("בנץ' פרס עם מוט")
})
