// From the path of the plate to reps, and how fast each one went. Plain calculations, so they are tested alone
import type { Point } from './tracker'

// A rep that is at least this much slower than the fastest one counts as slow. A common limit in
// training by speed
export const SLOW = 0.8

// One way up: from which picture to which, and how far
export type Rise = { from: number; to: number; height: number }

function percentile(values: number[], percent: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  const i = ((sorted.length - 1) * percent) / 100, k = Math.floor(i)
  return sorted[k] + (sorted[Math.min(k + 1, sorted.length - 1)] - sorted[k]) * (i - k)
}

// A rep is a rise of at least half of the whole range of the set
export function findReps(path: Point[]): { rises: Rise[]; range: number } {
  // How high the plate is in each picture, smoothed over 7 of them. On a screen y grows downward
  const last = path.length - 1
  const heights = path.map((_, i) => {
    let sum = 0
    for (let o = -3; o <= 3; o++) sum -= path[Math.min(last, Math.max(0, i + o))][1]
    return sum / 7
  })
  const range = percentile(heights, 98) - percentile(heights, 2)
  const rises: Rise[] = []
  // The way up is measured between 5% and 95% of it, so a wait at the bottom or at the top isn't counted
  const close = (low: number, high: number) => {
    const height = heights[high] - heights[low]
    let to = low
    while (to < high && heights[to] < heights[low] + 0.95 * height) to++
    let from = to
    while (from > low && heights[from] > heights[low] + 0.05 * height) from--
    rises.push({ from, to, height: 0.9 * height })
  }
  let low = 0, high = 0
  // null until the first big move
  let rising: boolean | null = null
  heights.forEach((value, i) => {
    if (rising) {
      if (value > heights[high]) high = i
      if (heights[high] - value > range / 2) {
        close(low, high)
        rising = false
        low = i
      }
      return
    }
    if (value < heights[low]) low = i
    if (rising === null && value > heights[high]) high = i
    if (value - heights[low] > range / 2) {
      rising = true
      high = i
    } else if (rising === null && heights[high] - value > range / 2) {
      rising = false
      low = i
    }
  })
  if (rising) close(low, high)
  return { rises, range }
}

export type Rep = Rise & {
  // Its speed compared with the fastest rep of the set, 0 to 1
  speed: number
}

export type Result = { reps: Rep[]; path: Point[] }

// An answer only when at least four of the five taps agree on the count and on the path, and the plate
// really moved. null means that there is no answer, which is better than a wrong number.
// "times" is the time of each picture in seconds, and "radius" the plate's
export function judge(paths: Point[][], times: number[], radius: number): Result | null {
  const found = paths.map(findReps)
  const counts = found.map((one) => one.rises.length)
  const votes = (count: number) => counts.filter((other) => other === count).length
  const top = counts.reduce((best, count) => (votes(count) > votes(best) ? count : best))
  // The middle of the five paths, and how far each one goes from it
  const middle = paths[0].map((_, i): Point => [
    percentile(paths.map((path) => path[i][0]), 50),
    percentile(paths.map((path) => path[i][1]), 50),
  ])
  const close = paths.filter((path) =>
    percentile(path.map(([x, y], i) => Math.hypot(x - middle[i][0], y - middle[i][1])), 90) < 0.5 * radius)
  const range = percentile(found.map((one) => one.range), 50)
  if (votes(top) < 4 || close.length < 4 || range <= 0.8 * radius || top === 0) return null

  const own = findReps(middle)
  const rises = own.rises.length === top ? own.rises : found[counts.indexOf(top)].rises
  const speeds = rises.map((rise) => rise.height / Math.max(times[rise.to] - times[rise.from], 0.01))
  const fastest = Math.max(...speeds)
  return { reps: rises.map((rise, i) => ({ ...rise, speed: speeds[i] / fastest })), path: middle }
}

// How many reps at the end of the set were slow, one after the other
export function slowAtEnd(reps: Rep[]): number {
  let count = 0
  while (count < reps.length && reps[reps.length - 1 - count].speed <= SLOW) count++
  return count
}

// Our first guesses, to be tuned on real videos. A rep is short below this part of the longest one, and
// its way down was too fast under this many seconds, from the previous top to its own bottom
const SHORT = 0.85
const FAST_DOWN = 0.7

export type Fault = { short: boolean; fastDown: boolean; tired: boolean }

// What was wrong in each rep. Being tired is not a mistake, so the screen shows it differently
export function judgeReps(reps: Rep[], times: number[]): Fault[] {
  const longest = Math.max(...reps.map((rep) => rep.height))
  // Only slow reps at the end of the set mean fatigue
  const firstTired = reps.length - slowAtEnd(reps)
  return reps.map((rep, i) => ({
    short: rep.height < SHORT * longest,
    fastDown: i > 0 && times[rep.from] - times[reps[i - 1].to] < FAST_DOWN,
    tired: i >= firstTired,
  }))
}
