import { expect, test } from '@playwright/test'
import { availablePresets, DAY_MS, heightRange, monthStarts, pickDates, presetRange, scale, splitAtGaps, toDateValue } from '../src/progress/chartScale'

// The calculations of the progress graph. No browser is opened

const NOW = new Date(2026, 11, 30, 12).getTime()

test('the graph opens on 3 months, and further back for someone who stopped', () => {
  const first = NOW - 500 * DAY_MS
  expect(presetRange("quarter", first, NOW - DAY_MS, NOW)).toEqual({ from: NOW - 90 * DAY_MS, to: NOW })
  const last = NOW - 200 * DAY_MS
  expect(presetRange("quarter", first, last, NOW)).toEqual({ from: last - 90 * DAY_MS, to: NOW })
  expect(presetRange("all", first, last, NOW)).toEqual({ from: first, to: NOW })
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
