import { readFileSync, statSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { impossible, kcalLooksWrong, numberFrom, per100 } from '../src/product'
import type { FoodValues } from '../src/types'

const API = 'http://localhost:8000'
const POWDER: FoodValues = { kcal: 120, protein_g: 24, carbs_g: 3, fat_g: 1.5, saturated_fat_g: null, sugars_g: null, fiber_g: null, sodium_mg: null }

async function open(page: Page, birth_year = 1996) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`product${Date.now()}${Math.floor(Math.random() * 999)}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
  await page.request.put(`${API}/profile`, { data: { birth_year, height_cm: 180, weight_kg: 80, sex: 'male', goal: 'maintain' } })
  await page.goto('/nutrition')
}

async function openForm(page: Page, typed = '') {
  await page.getByRole('button', { name: '+ הוסף אוכל' }).click()
  await page.getByRole('searchbox').fill(typed)
  await page.getByRole('button', { name: /הקלד מוצר מהאריזה/ }).click()
}

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label, { exact: true }).fill(value)
}

const BAR = { 'שם המוצר': 'חטיף', 'קלוריות': '380', 'חלבון': '33', 'פחמימות': '35', 'שומן': '12' }
const saveNew = (page: Page) => page.getByRole('button', { name: 'שמור והמשך לכמות' })
const add = (page: Page) => page.getByRole('button', { name: 'הוסף', exact: true })
const kcal = (page: Page) => page.locator('.food-big')

test('numbers from the package', () => {
  expect(per100(POWDER, 30)).toMatchObject({ kcal: 400, protein_g: 80, carbs_g: 10, fat_g: 5, sugars_g: null })
  expect(['3,5', ' 7 ', '', '1.2.3', '.', '-4', 'abc'].map(numberFrom)).toEqual([3.5, 7, null, NaN, NaN, NaN, NaN])
  expect(kcalLooksWrong({ ...POWDER, kcal: 12 })).toBe(true)
  expect(kcalLooksWrong(POWDER)).toBe(false)
  // Cola without sugar, and a bar with sweeteners
  expect(kcalLooksWrong({ ...POWDER, kcal: 1, protein_g: 0, carbs_g: 0, fat_g: 0 })).toBe(false)
  expect(kcalLooksWrong({ ...POWDER, kcal: 350, protein_g: 33, carbs_g: 38, fat_g: 12 })).toBe(false)
  // Kilojoules
  expect(impossible({ ...POWDER, kcal: 1590 })).toBe('productTooMuchKcal')
})

test('every food in the list has a picture', () => {
  const foods: { key: string; picture: string | null }[] = JSON.parse(readFileSync(new URL('../../backend/data/foods.json', import.meta.url), 'utf8'))
  // Every basic food has one, and every name that a dish points to is a real file
  expect(foods.filter(({ key, picture }) => !key.startsWith('moh-') && picture !== key)).toEqual([])
  for (const picture of new Set(foods.flatMap(({ picture }) => picture ?? []))) {
    const { size } = statSync(new URL(`../public/assets/foods-1/${picture}.webp`, import.meta.url))
    expect(size, picture).toBeLessThan(20_000)
  }
})

test('protein powder by the serving, and then it is in the search', async ({ page }) => {
  await open(page)
  await openForm(page, 'אבקת חלבון')
  await page.getByRole('button', { name: 'מנה', exact: true }).click()
  await fill(page, { 'כמה גרם במנה': '30', 'קלוריות': '120', 'חלבון': '24', 'פחמימות': '3', 'שומן': '1,5' })
  await expect(page.getByText('ב-100 גרם: 400 קלוריות, 80 ג׳ חלבון')).toBeVisible()
  await page.screenshot({ path: 'test-results/product-form.png' })
  await saveNew(page).click()
  await expect(page.getByRole('heading', { name: 'אבקת חלבון' })).toBeVisible()
  await expect(page.locator('.food-eaten b').first()).toHaveText('120')
  await add(page).click()
  await expect(kcal(page)).toHaveText('120')
  await page.reload()
  await page.getByRole('button', { name: '+ הוסף אוכל' }).click()
  await page.getByRole('searchbox').fill('חלבון')
  await expect(page.locator('.picker .food-row').first()).toContainText('אבקת חלבון')
})

test('a wrong number is questioned, and fixing it later fixes today', async ({ page }) => {
  await open(page)
  await openForm(page)
  await saveNew(page).click()
  await expect(page.getByRole('alert')).toContainText('חסר')
  await fill(page, { ...BAR, 'קלוריות': '38' })
  await saveNew(page).click()
  await expect(page.getByRole('alert')).toContainText('380 קלוריות')
  await page.screenshot({ path: 'test-results/product-warning.png' })
  await page.getByRole('button', { name: 'הכול נכון, שמור' }).click()
  await page.getByLabel('כמות', { exact: true }).fill('100')
  await add(page).click()
  await expect(kcal(page)).toHaveText('38')

  await page.locator('.food-day > .food-list .food-row').click()
  await page.getByRole('button', { name: 'תיקון המוצר' }).click()
  await fill(page, { 'קלוריות': '380' })
  await page.getByRole('button', { name: 'שמור', exact: true }).last().click()
  await expect(kcal(page)).toHaveText('380')
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('the answer is lost, and trying again makes one product', async ({ page }) => {
  await open(page)
  await openForm(page)
  await fill(page, BAR)
  await page.route('**/foods/mine', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await saveNew(page).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.unroute('**/foods/mine')
  await saveNew(page).dblclick()
  await expect(page.getByRole('heading', { name: 'חטיף' })).toBeVisible()
  expect(await (await page.request.get(`${API}/foods/mine`)).json()).toHaveLength(1)
})

test('back asks before what was typed is lost, and deleting keeps the day', async ({ page }) => {
  await open(page)
  await openForm(page)
  await fill(page, BAR)
  await page.goBack()
  await page.getByRole('button', { name: 'ביטול' }).click()
  // Not by role: a closed dialog is hidden at once, but the app only removes it a moment later,
  // and going back in between would not bring the question up again
  await expect(page.locator('.confirm-dialog')).toHaveCount(0)
  await expect(page.getByLabel('חלבון', { exact: true })).toHaveValue('33')
  await page.goBack()
  await page.getByRole('button', { name: 'צא בלי לשמור' }).click()
  await expect(page.getByRole('searchbox')).toBeVisible()
  await page.getByRole('button', { name: /הקלד מוצר מהאריזה/ }).click()
  await fill(page, BAR)
  await saveNew(page).click()
  await add(page).click()
  await expect(kcal(page)).toHaveText('380')
  await expect(page.getByText('שומר')).toHaveCount(0)
  await page.locator('.food-day > .food-list .food-row').click()
  await page.getByRole('button', { name: 'תיקון המוצר' }).click()
  await page.getByRole('button', { name: 'מחק את המוצר' }).click()
  await page.getByRole('dialog', { name: 'מחק את המוצר' }).getByRole('button', { name: 'מחק את המוצר' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(kcal(page)).toHaveText('380')
  await page.getByRole('button', { name: '+ הוסף אוכל' }).click()
  await expect(page.getByText('בפעם הבאה הוא יחכה לך כאן')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.food-day')).toBeVisible()
})

test('under 18 the form doesn\'t ask for calories', async ({ page }) => {
  await open(page, new Date().getFullYear() - 16)
  await openForm(page)
  await expect(page.getByLabel('קלוריות', { exact: true })).toHaveCount(0)
  await fill(page, { 'שם המוצר': 'חטיף', 'חלבון': '33', 'פחמימות': '35', 'שומן': '12' })
  await saveNew(page).click()
  await expect(add(page)).toBeVisible()
  expect((await (await page.request.get(`${API}/foods/mine`)).json())[0].kcal).toBe(380)
})
