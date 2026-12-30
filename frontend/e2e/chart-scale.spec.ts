import { expect, test } from '@playwright/test'
import { availablePresets, DAY_MS, heightRange, injuryPeriods, joinCloseMarks, monthStarts, pickDates, presetRange, scale, splitAtGaps, toDateValue, nearest, openingPreset, weeksSince, howLongAgo, moveRange } from '../src/progress/chartScale'

// The calculations of the progress graph. No browser is opened

const NOW = new Date(2026, 11, 30, 12).getTime()

test('the graph opens on 3 months, and further back for someone who stopped', () => {
  const first = NOW - 500 * DAY_MS
  expect(presetRange("quarter", first, NOW - DAY_MS, NOW)).toEqual({ from: NOW - 90 * DAY_MS, to: NOW })
  const last = NOW - 200 * DAY_MS
  expect(presetRange("quarter", first, last, NOW)).toEqual({ from: last - 90 * DAY_MS, to: NOW })
  expect(presetRange("all", first, last, NOW)).toEqual({ from: first, to: NOW })
})

test('the graph opens on a month for a beginner, and on 3 months when there is more to show', () => {
  const daysAgo = (...days: number[]) => days.map((ago) => NOW - ago * DAY_MS)
  expect(openingPreset(daysAgo(14, 7, 0), NOW)).toBe("month")
  expect(openingPreset(daysAgo(45, 7, 0), NOW)).toBe("quarter")
  // The older ones are before the 3 months, so 3 months would show the same workouts in less room
  expect(openingPreset(daysAgo(200, 7, 0), NOW)).toBe("month")
  // Stopped for half a year: the days are counted back from the last workout
  expect(openingPreset(daysAgo(230, 180), NOW)).toBe("quarter")
})

test('a small change stays small, and equal results sit in the middle', () => {
  expect(heightRange([100, 102])).toEqual({ from: 101 - 15.3, to: 101 + 15.3 })
  const equal = heightRange([50, 50, 50])
  expect(scale(equal, 200, 0)(50)).toBe(100)
  expect(scale(heightRange([0, 0]), 200, 0)(0)).toBe(100)
})

test('time goes from left to right, and a higher result is higher on the screen', () => {
  const x = scale({ from: 0, to: 10 }, 20, 120)
  expect([x(0), x(5), x(10)]).toEqual([20, 70, 120])
  const y = scale({ from: 0, to: 10 }, 200, 0)
  expect(y(10)).toBeLessThan(y(1))
})

test('the line breaks after more than 4 weeks without the exercise', () => {
  const at = (day: number) => ({ when: new Date(NOW + day * DAY_MS).toISOString() })
  expect(splitAtGaps([at(0), at(28), at(57), at(60)]).map((group) => group.length)).toEqual([2, 2])
  expect(splitAtGaps([])).toEqual([])
})

test('month names thin out in a long range', () => {
  expect(monthStarts(presetRange("quarter", NOW, NOW, NOW)).map((time) => new Date(time).getMonth())).toEqual([10, 11])
  expect(monthStarts({ from: NOW - 900 * DAY_MS, to: NOW }).length).toBeLessThanOrEqual(5)
})

test('longer periods get a button only when there is something older to show', () => {
  const since = (days: number) => availablePresets(NOW - days * DAY_MS, NOW - DAY_MS, NOW)
  expect(since(40)).toEqual(['month', 'quarter', 'dates'])
  expect(since(200)).toEqual(['month', 'quarter', 'year', 'dates'])
  expect(since(400)).toEqual(['month', 'quarter', 'year', 'all', 'dates'])
})

test('picked dates include both days, and a date that passes the other takes it along', () => {
  const range = { from: new Date(2026, 9, 1).getTime(), to: new Date(2026, 10, 1).getTime() }
  const days = (picked: { from: number; to: number }) => [toDateValue(picked.from), toDateValue(picked.to)]
  expect(days(pickDates(range, 'from', '2026-10-15'))).toEqual(['2026-10-15', '2026-11-01'])
  expect(days(pickDates(range, 'from', '2026-12-05'))).toEqual(['2026-12-05', '2026-12-05'])
  expect(days(pickDates(range, 'to', '2026-09-05'))).toEqual(['2026-09-05', '2026-09-05'])
  const oneDay = pickDates(range, 'to', '2026-10-01')
  expect(oneDay.to - oneDay.from).toBeGreaterThan(23 * 60 * 60 * 1000)
})

test('overlapping injuries are one period, and an open one lasts until now', () => {
  const day = (days: number) => new Date(NOW - days * DAY_MS).toISOString()
  const periods = injuryPeriods([
    { started_at: day(50), resolved_at: day(30) },
    { started_at: day(100), resolved_at: day(90) },
    { started_at: day(40), resolved_at: null },
  ], NOW)
  expect(periods.map((period) => period.injuries.length)).toEqual([1, 2])
  expect(periods[1]).toMatchObject({ from: NOW - 50 * DAY_MS, to: NOW })
})

test('marks that would cover each other are one', () => {
  const mark = (x: number, name: string) => ({ x, y: 50, width: 34, items: [name] })
  const joined = joinCloseMarks([mark(300, 'c'), mark(100, 'a'), mark(290, 'b')])
  expect(joined.map((one) => one.items)).toEqual([['a'], ['b', 'c']])
})

test("a touch picks the closest workout, and nothing when all are far", () => {
  expect(nearest([10, 30, 40], 34, 16)).toBe(1)
  expect(nearest([10, 30, 40], 36, 16)).toBe(2)
  expect(nearest([10, 30, 40], 100, 16)).toBeNull()
  expect(nearest([], 5, 16)).toBeNull()
})

test("whole weeks since a record", () => {
  const now = Date.parse("2026-12-30T12:00:00Z")
  expect(weeksSince(now - 6 * DAY_MS, now)).toBe(0)
  expect(weeksSince(now - 7 * DAY_MS, now)).toBe(1)
  expect(weeksSince(now - 20 * DAY_MS, now)).toBe(2)
})

test('how long ago is said in the biggest unit that fits', () => {
  expect([0, 6, 7, 29, 30, 364, 800].map(howLongAgo)).toEqual([
    { value: 0, unit: "day" }, { value: 6, unit: "day" }, { value: 1, unit: "week" }, { value: 4, unit: "week" },
    { value: 1, unit: "month" }, { value: 11, unit: "month" }, { value: 2, unit: "year" },
  ])
})

test('two fingers zoom around the place they hold, and a drag moves in time, inside the history', () => {
  const bounds = { from: NOW - 400 * DAY_MS, to: NOW }
  const quarter = { from: NOW - 90 * DAY_MS, to: NOW }
  const days = (range: { from: number; to: number }) => [(NOW - range.from) / DAY_MS, (NOW - range.to) / DAY_MS]
  // Twice closer, holding the middle
  expect(days(moveRange(quarter, bounds, 2, 0.5, 0.5))).toEqual([67.5, 22.5])
  // A drag to the right, by half of the width, shows older days
  expect(days(moveRange(quarter, bounds, 1, 0.25, 0.75))).toEqual([135, 45])
  // Not past today, not before the first workout, and between a week and all of it
  expect(days(moveRange(quarter, bounds, 1, 0.75, 0.25))).toEqual([90, 0])
  expect(days(moveRange(quarter, bounds, 1, 0, 100))).toEqual([400, 310])
  expect(days(moveRange(quarter, bounds, 1000, 1, 1))).toEqual([7, 0])
  expect(days(moveRange(quarter, bounds, 0.001, 0.5, 0.5))).toEqual([400, 0])
})
