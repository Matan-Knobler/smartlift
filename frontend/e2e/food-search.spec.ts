import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { firstPortion } from '../src/food/portions'
import { searchFoods } from '../src/food/searchFoods'
import type { Food } from '../src/shared/types'

// No browser here: the search on the real list of foods
const foods: Food[] = JSON.parse(readFileSync(new URL('../../backend/data/foods.json', import.meta.url), 'utf8'))
const names = (query: string) => searchFoods(foods, query).foods.map((food) => food.name_he)

test('everything with oil in it comes up, the oils themselves first', () => {
  expect(names('שמן').slice(0, 2)).toEqual(['שמן זית', 'שמן חמניות'])
  expect(names('שמן')).toContain('טונה בשמן, מסוננת')
  expect(names('שמן').indexOf('ביצת עין בלי שמן')).toBeGreaterThan(names('שמן').indexOf('טונה בשמן, מסוננת'))
  expect(names('טונה שמן')[0]).toBe('טונה בשמן, מסוננת')
})

test('part of a word in the middle finds nothing, and the start of a word does', () => {
  // Tea, and nothing with תה inside a word, like פיתה
  expect(names('תה').filter((name) => !/(^|[ ,(/])[בהולמכש]?תה/.test(name))).toEqual([])
  expect(names('קוט').slice(0, 2)).toEqual(["קוטג' 5%", "קוטג' 3%"])
})

test('the words people really type', () => {
  for (const [typed, first] of [
    ['קוטג׳', "קוטג' 5%"], ['ביצת עין', 'ביצת עין בשמן זית'], ['חביתה', 'חביתה בשמן זית'], ['מקושקשת', 'ביצה מקושקשת בשמן זית'],
    ['מלח', 'מלח'], ['זעתר', 'זעתר'], ['שקשוקה', 'שקשוקה בשמן זית (בערך)'],
    ['נודלס', 'אטריות ביצים, מבושלות'], ['סטייק', 'סטייק בקר מטוגן'], ['עגבניות', 'עגבנייה'],
    ['תפוחי אדמה', 'תפוח אדמה, לא מבושל'], ['תפוחים', 'תפוח עץ'], ['חלב', 'חלב 3%'], ['עוף חזה', 'חזה עוף, לא מבושל'],
    ['קולה זירו', 'קולה בלי סוכר (זירו)'], ['COTTAGE', "קוטג' 5%"], ['דנונה', 'יוגורט 3%'], ['חלב שקדים', 'משקה שקדים'],
    ['קפה הפוך', "קפוצ'ינו"], ["צ'ולנט", 'חמין עוף'], ['סלט קצוץ', 'סלט ירקות עם שמן זית'], ['לבנה', 'לבנה (לאבנה) 9%'],
  ]) {
    expect(searchFoods(foods, typed).guess, typed).toBe(false)
    expect(names(typed)[0], typed).toBe(first)
  }
  expect(names('גבינה')).toEqual(expect.arrayContaining(["קוטג' 5%", 'מוצרלה', 'גבינה לבנה 5%']))
})

test('what is on the plate comes first', () => {
  for (const [typed, first] of [
    ['אורז', 'אורז לבן, מבושל'], ['פסטה', 'פסטה, מבושלת'], ['קוסקוס', 'קוסקוס, מבושל'], ['עדשים', 'עדשים, מבושלות'],
    ['חומוס', 'חומוס ביתי'], ['המבורגר', 'המבורגר ביתי, קציצה בלי לחמנייה'], ['תפוח', 'תפוח עץ'], ['בצל', 'בצל'],
  ]) expect(names(typed)[0], typed).toBe(first)
  expect(names('אורז יבש')[0]).toBe('אורז לבן, יבש')
  // One, many, or the word before another one
  expect(names('נקניקיה')[0]).toMatch(/^נקניקיות/)
  expect(names('קציצה')[0]).toBe('קציצות בקר')
  expect(names('גלידה')[0]).toBe('גלידת וניל')
  expect(names('פירות')[0]).toBe('פירות יער')
  // Two ways to write it
  expect(names('לחמניה')[0]).toMatch(/^לחמנייה/)
  expect(names('מרק עוף')[0]).toMatch(/^מרק עוף/)
})

test('in English the food itself comes first', () => {
  const first = (query: string) => searchFoods(foods, query).foods[0].name_en
  expect(['rice', 'eggs', 'oil', 'bread'].map(first)).toEqual(['White rice, cooked', 'Egg', 'Olive oil', 'White bread'])
})

test('one line for each dish', () => {
  // The same words in another order, or with another sign between them, are the same dish
  const same = foods.map(({ name_he }) => name_he.replace(/[^א-תA-Za-z0-9%. ]/g, ' ').split(/ +/).filter(Boolean).sort().join(' '))
  expect(same.filter((name, i) => same.indexOf(name) !== i)).toEqual([])
  expect(names('שניצל').length).toBeLessThan(20)
})

test('a basic food brings a short list, and what it is only a part of comes last', () => {
  for (const typed of ['בצל', 'גזר', 'מלפפון', 'בננה', 'טונה', 'סלמון', 'חזה עוף', "קוטג'", 'פלפל', 'בטטה', 'שניצל']) {
    expect(names(typed).length, typed).toBeLessThanOrEqual(12)
  }
  const onions = names('בצל')
  expect(onions.indexOf('כבד עוף מטוגן עם בצל')).toBeGreaterThan(onions.indexOf('מרק בצל'))
})

test('a mistake or an extra word brings a guess, and it is marked as one', () => {
  for (const [typed, first] of [['קורונפלקס אלופים', 'קורנפלקס'], ['בננהה', 'בננה'], ['אבוקוד', 'אבוקדו'], ['חזה עוף 200 גרם', 'חזה עוף, לא מבושל']]) {
    expect(searchFoods(foods, typed).guess, typed).toBe(true)
    expect(names(typed)[0], typed).toBe(first)
  }
})

test('nothing typed, signs and nonsense', () => {
  for (const typed of ['', '   ', '%', '(', '.*', 'קקקקקק', "'"]) expect(names(typed).length, typed).toBeLessThan(5)
  expect(names('   ')).toEqual([])
})

test('the amount starts from something a person eats', () => {
  const start = (key: string) => {
    const { amount, unit } = firstPortion(foods.find((food) => food.key === key)!)
    return `${amount} ${unit}`
  }
  expect(['egg', 'olive-oil', 'butter', 'almonds', 'cola', 'white-rice-cooked', 'sour-cream-15', 'cottage-cheese-5', 'honey', 'moh-4497'].map(start))
    .toEqual(['1 unit', '1 tbsp', '1 tbsp', '30 gram', '1 cup', '100 gram', '1 tbsp', '100 gram', '1 tbsp', '1 tsp'])
  // No first tap puts in a whole package or a family loaf
  for (const food of foods) {
    const { amount, unit_grams } = firstPortion(food)
    expect((food.kcal * amount * unit_grams) / 100, food.key).toBeLessThanOrEqual(600)
  }
})
