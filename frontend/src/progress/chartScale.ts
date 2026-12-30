// Where things go on the progress graph. Plain calculations with nothing of React, so they are tested alone

export const DAY_MS = 24 * 60 * 60 * 1000
// The graph opens on the last 3 months
const OPENING_DAYS = 90
// After a longer break than this the line is broken: nothing is known about what happened in between
const GAP_DAYS = 28
// The height of the graph stands for at least this part of the best result, so a small change doesn't look like a leap
const MIN_SPAN = 0.3
const MAX_MONTH_NAMES = 5

// Times in milliseconds, or heights
export type Range = { from: number; to: number }

// The last 3 months. Whoever hasn't done the exercise for longer sees the 3 months before their last workout, up to today
export function openingRange(lastWorkout: number, now: number): Range {
  const stopped = now - lastWorkout > OPENING_DAYS * DAY_MS
  return { from: (stopped ? lastWorkout : now) - OPENING_DAYS * DAY_MS, to: now }
}

// From the lowest to the highest height that the graph shows, with the results in the middle
export function heightRange(heights: number[]): Range {
  const lowest = Math.min(...heights)
  const highest = Math.max(...heights)
  // 1 only when everything is 0, so that nothing is divided by 0
  const span = Math.max(highest - lowest, highest * MIN_SPAN) || 1
  const middle = (highest + lowest) / 2
  return { from: middle - span / 2, to: middle + span / 2 }
}

// Turns a value into a place on the screen: range.from lands on start, and range.to on end.
// For heights start is the bottom, which has the bigger number on a screen
export function scale(range: Range, start: number, end: number) {
  return (value: number) => start + ((value - range.from) / (range.to - range.from)) * (end - start)
}

// The points in groups, a new group after each long break
export function splitAtGaps<T extends { when: string }>(points: T[]): T[][] {
  const groups: T[][] = []
  let previous = -Infinity
  for (const point of points) {
    const time = Date.parse(point.when)
    if (time - previous > GAP_DAYS * DAY_MS) groups.push([])
    groups[groups.length - 1].push(point)
    previous = time
  }
  return groups
}

// The first day of each month in the range. In a long range only some of them, so the names don't overlap
export function monthStarts({ from, to }: Range): number[] {
  const starts: number[] = []
  const day = new Date(from)
  const month = new Date(day.getFullYear(), day.getMonth() + 1, 1)
  while (month.getTime() <= to) {
    starts.push(month.getTime())
    month.setMonth(month.getMonth() + 1)
  }
  const step = Math.ceil(starts.length / MAX_MONTH_NAMES)
  return starts.filter((_, index) => index % step === 0)
}
