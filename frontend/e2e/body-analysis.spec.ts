import { expect, test, type Page } from '@playwright/test'

// The analysis of a set by the body. Needs the server running, like workout.spec.ts.
// The skeletons here are calculated, not filmed

test('a squat is judged from the skeleton: deep reps are good, half reps are not deep enough', async ({ page }) => {
  await page.goto('/')
  const found = await page.evaluate(async () => {
    const { buildReport } = await import('/src/video/pose/report.ts' as string)
    // Seen from the side, in a square picture. 15 pictures a second, 3 seconds a rep
    const set = (depths: number[]) => {
      const times: number[] = [], marks: unknown[] = []
      const frames = 15 + depths.length * 45
      for (let f = 0; f < frames; f++) {
        const rep = Math.floor((f - 7) / 45)
        const down = f < 7 || rep >= depths.length ? 0 : depths[rep] * (1 - Math.cos((((f - 7) % 45) / 45) * 2 * Math.PI)) / 2
        const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 1 }))
        const put = (ids: number[], x: number, y: number) => ids.forEach((i) => { points[i] = { x, y, visibility: 1 } })
        put([11, 12], 0.5 - 0.02 * down, 0.3 + 0.25 * down)
        put([23, 24], 0.5 - 0.18 * down, 0.5 + 0.22 * down)
        put([25, 26], 0.5 + 0.14 * down, 0.7 + 0.01 * down)
        put([27, 28], 0.5, 0.9)
        times.push(f / 15)
        marks.push(points)
      }
      return { times, marks }
    }
    const judge = (depths: number[]) => {
      const { times, marks } = set(depths)
      return buildReport(times, marks, 1000, 1000, 'squat')!.reps.map((rep: { faults: string[] }) => rep.faults)
    }
    // Nothing that moves at all gives no answer
    const still = set([0, 0])
    return { deep: judge([1, 1, 1]), half: judge([1, 0.55, 1]), still: buildReport(still.times, still.marks, 1000, 1000, 'squat') }
  })
  expect(found.deep).toEqual([[], [], []])
  expect(found.half).toEqual([[], ['depth'], []])
  expect(found.still).toBeNull()
})

test('the rules are chosen only for exercises they fit', async ({ page }) => {
  await page.goto('/')
  const families = await page.evaluate(async () => {
    const { familyOf } = await import('/src/video/pose/family.ts' as string)
    const one = (name: string, primary_muscle: string) => familyOf({ name, primary_muscle })
    return [
      one('Barbell Squat', 'quadriceps'), one('Barbell Curl', 'biceps'), one('Dumbbell Bench Press', 'chest'),
      one('Romanian Deadlift', 'hamstrings'),
      // These move differently, so no rules
      one('Barbell Deadlift', 'lower back'), one('Box Squat', 'quadriceps'), one('Lying Leg Curls', 'hamstrings'),
      one('Leg Press', 'quadriceps'), one('Push Press', 'shoulders'),
    ]
  })
  expect(families).toEqual(['squat', 'curl', 'press', 'hinge', null, null, null, null, null])
})

async function training(page: Page) {
  await page.goto('/?auth=signup')
  await page.locator('input[type=email]').fill(`body${Date.now()}${Math.random()}@example.com`)
  await page.locator('input[type=password]').fill('lift-test-pass-9')
  await page.locator('button[type=submit]').click()
  await page.getByRole('button', { name: 'דלג' }).click()
  await expect(page.locator('.workout-start')).toBeVisible()
}

test('what was found last time is shown before filming again', async ({ page }) => {
  await training(page)
  await page.evaluate(async () => {
    const api = (await import('/src/shared/api.ts' as string)).apiFetch
    const send = (path: string, method: string, body?: unknown) => api(path, {
      method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    })
    const set = { exercise_id: 44, weight_kg: 60, reps: 5 }
    const old = await (await send('/sets', 'POST', set)).json()
    await send(`/sets/${old.id}/analysis`, 'PUT', { reps: [[], ['depth']], checked: true })
    await send(`/workouts/${old.workout_id}/end`, 'POST')
    await send('/sets', 'POST', set)
  })
  await page.reload()
  await page.locator('.plan-item.done').click()
  await page.locator('.film-button').click()
  const dialog = page.getByRole('dialog', { name: 'ניתוח סרטון' })
  await expect(dialog.locator('.video-previous')).toContainText('מהפעם הקודמת')
  await expect(dialog.locator('.video-previous li')).toHaveCount(1)
})
