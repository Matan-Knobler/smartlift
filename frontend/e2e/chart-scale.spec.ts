import { expect, test } from '@playwright/test'
import { DAY_MS, heightRange, monthStarts, openingRange, scale, splitAtGaps } from '../src/progress/chartScale'

// The calculations of the progress graph. No browser is opened

const NOW = new Date(2026, 11, 30, 12).getTime()

test('the graph opens on 3 months, and further back for someone who stopped', () => {
  expect(openingRange(NOW - DAY_MS, NOW)).toEqual({ from: NOW - 90 * DAY_MS, to: NOW })
  const last = NOW - 200 * DAY_MS
  expect(openingRange(last, NOW)).toEqual({ from: last - 90 * DAY_MS, to: NOW })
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
  expect(monthStarts(openingRange(NOW, NOW)).map((time) => new Date(time).getMonth())).toEqual([10, 11])
  expect(monthStarts({ from: NOW - 900 * DAY_MS, to: NOW }).length).toBeLessThanOrEqual(5)
})
