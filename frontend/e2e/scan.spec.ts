import { expect, test, type Page } from '@playwright/test'
import { validCode } from '../src/food/validCode'

// Scanning a product. The server's question to Open Food Facts is answered here, so no test touches that site

const API = 'http://localhost:8000'
const ADULT = { birth_year: 1996, height_cm: 180, weight_kg: 80, sex: 'male', goal: 'maintain' }
const CODE = '7290110577254'
const PRODUCT = { name: 'משקה קפה', unit_grams: 350, kcal: 37, protein_g: 7.2, carbs_g: 2.1, fat_g: 0, saturated_fat_g: null, sugars_g: 1.7, fiber_g: null, sodium_mg: 81 }

async function open(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`scan${Date.now()}${Math.floor(Math.random() * 999)}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.request.put(`${API}/profile`, { data: ADULT })
  await page.goto('/nutrition')
}

const scan = (page: Page) => page.getByRole('button', { name: 'סרוק', exact: true })

async function type(page: Page, code: string) {
  await scan(page).click()
  await page.getByRole('textbox', { name: 'או הקלד את המספר' }).fill(code)
  await page.getByRole('button', { name: 'חפש' }).click()
}

test('the check digit', () => {
  for (const good of [CODE, '7290000066783', '96385074', '036000291452']) expect(validCode(good), good).toBe(true)
  for (const bad of ['7290110577255', '123', '']) expect(validCode(bad), bad).toBe(false)
})

test('a scanned product is checked, saved, eaten, and found again without asking', async ({ page }) => {
  let asked = 0
  await page.route('**/foods/barcode/*', (route) => { asked++; return route.fulfill({ json: PRODUCT }) })
  await open(page)
  await type(page, CODE)
  await expect(page.getByRole('textbox', { name: 'שם המוצר' })).toHaveValue('משקה קפה')
  await expect(page.getByRole('link', { name: 'מקור: Open Food Facts' })).toBeVisible()
  await page.getByRole('button', { name: 'שמור והמשך לכמות' }).click()
  // Straight to the amount, one bottle
  await page.getByRole('button', { name: 'הוסף', exact: true }).click()
  await expect(page.locator('.food-day > .food-list li')).toContainText('משקה קפה')
  await expect(page.locator('.food-big')).toHaveText('130')

  await type(page, CODE)
  await page.getByRole('button', { name: 'הוסף', exact: true }).click()
  await expect(page.locator('.food-big')).toHaveText('259')
  expect(asked).toBe(1)
})

test('a product that is not there is typed in, and a wrong number is not sent', async ({ page }) => {
  await open(page)
  await page.route('**/foods/barcode/*', (route) => route.fulfill({ status: 404, json: { detail: 'Not found' } }))
  await type(page, '7290110577255')
  await expect(page.getByRole('alert')).toHaveText('המספר לא תקין. בדוק את הספרות.')
  await page.getByRole('textbox', { name: 'או הקלד את המספר' }).fill(CODE)
  await page.getByRole('button', { name: 'חפש' }).click()
  await expect(page.getByText('המוצר לא במאגר.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'שם המוצר' })).toHaveValue('')
  // Back closes the form, and the day is there
  await page.goBack()
  await expect(scan(page)).toBeVisible()
})

test('a photo of a barcode is read on the phone', async ({ page }) => {
  await page.route('**/foods/barcode/*', (route) => route.fulfill({ json: PRODUCT }))
  await open(page)
  await scan(page).click()
  await page.locator('.scan-photo input').setInputFiles(new URL('barcode.png', import.meta.url).pathname)
  await expect(page.getByRole('textbox', { name: 'שם המוצר' })).toHaveValue('משקה קפה')
})
