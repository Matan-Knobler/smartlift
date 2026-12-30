// Where things go on the progress graph. Plain calculations with nothing of React, so they are tested alone

// With fewer training days than this there is no line to draw and no trend to tell
export const MIN_WORKOUTS = 3

export const DAY_MS = 24 * 60 * 60 * 1000

// "Yesterday", "a week ago": the biggest unit that says how long ago, from a number of days
export function howLongAgo(days: number): { value: number; unit: "day" | "week" | "month" | "year" } {
  if (days < 7) return { value: days, unit: "day" }
  if (days < 30) return { value: Math.floor(days / 7), unit: "week" }
  if (days < 365) return { value: Math.min(11, Math.floor(days / 30)), unit: "month" }
  return { value: Math.floor(days / 365), unit: "year" }
}
const MONTH_DAYS = 30
const QUARTER_DAYS = 90
// After a longer break than this the line is broken: nothing is known about what happened in between
const GAP_DAYS = 28
// The height of the graph stands for at least this part of the best result, so a small change doesn't look like a leap
const MIN_SPAN = 0.3
const MAX_MONTH_NAMES = 5

// Times in milliseconds, or heights
export type Range = { from: number; to: number }

// The period buttons above the graph. "dates" is a period that was picked by hand
export type Preset = "month" | "quarter" | "year" | "all" | "dates"

const PRESET_DAYS = { month: MONTH_DAYS, quarter: QUARTER_DAYS, year: 365 }

// The days up to today. Whoever hasn't done the exercise for longer than that sees those days
// before their last workout, up to today, so a button never opens an empty graph
function lastDays(days: number, lastWorkout: number, now: number): Range {
  const stopped = now - lastWorkout > days * DAY_MS
  return { from: (stopped ? lastWorkout : now) - days * DAY_MS, to: now }
}

export function presetRange(preset: Exclude<Preset, "dates">, firstWorkout: number, lastWorkout: number, now: number): Range {
  if (preset === "all") return { from: firstWorkout, to: now }
  return lastDays(PRESET_DAYS[preset], lastWorkout, now)
}

// What the graph opens on, and the small line in the list shows the same: the last 3 months, or only
// the last month when nothing in them is older, so a beginner doesn't get an almost empty graph.
// The times are oldest first
export function openingPreset(times: number[], now: number): "month" | "quarter" {
  const start = (preset: "month" | "quarter") => presetRange(preset, times[0], times[times.length - 1], now).from
  return times.some((time) => time >= start("quarter") && time < start("month")) ? "quarter" : "month"
}

// A longer period gets a button only when there are workouts that the shorter one doesn't show
export function availablePresets(firstWorkout: number, lastWorkout: number, now: number): Preset[] {
  const older = (preset: "quarter" | "year") => firstWorkout < presetRange(preset, firstWorkout, lastWorkout, now).from
  const presets: Preset[] = ["month", "quarter"]
  if (older("quarter")) presets.push("year")
  if (older("year")) presets.push("all")
  presets.push("dates")
  return presets
}

// The value of a date field, "2026-12-30", by the clock of the phone
export function toDateValue(time: number) {
  const day = new Date(time)
  const two = (part: number) => String(part).padStart(2, "0")
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
}

// The dates that were picked, both days included. When one passes the other, the other moves to it
export function pickDates(range: Range, field: "from" | "to", value: string): Range {
  const days = { from: toDateValue(range.from), to: toDateValue(range.to), [field]: value }
  if (days.from > days.to) days[field === "from" ? "to" : "from"] = value
  return { from: new Date(`${days.from}T00:00:00`).getTime(), to: new Date(`${days.to}T23:59:59`).getTime() }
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

// Injuries whose times overlap are one period, so their marks don't land on each other. An injury
// that isn't over lasts until now
export function injuryPeriods<T extends { started_at: string; resolved_at: string | null }>(injuries: T[], now: number) {
  const periods: (Range & { injuries: T[] })[] = []
  const byStart = [...injuries].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))
  for (const injury of byStart) {
    const from = Date.parse(injury.started_at)
    const to = injury.resolved_at === null ? now : Date.parse(injury.resolved_at)
    const previous = periods[periods.length - 1]
    if (previous && from <= previous.to) {
      previous.to = Math.max(previous.to, to)
      previous.injuries.push(injury)
    } else periods.push({ from, to, injuries: [injury] })
  }
  return periods
}

// Marks that would cover each other become one, standing between them
export function joinCloseMarks<T>(marks: { x: number; y: number; width: number; items: T[] }[]) {
  const joined: typeof marks = []
  for (const mark of [...marks].sort((a, b) => a.x - b.x)) {
    const previous = joined[joined.length - 1]
    if (previous && mark.x - previous.x < (mark.width + previous.width) / 2 && Math.abs(mark.y - previous.y) < mark.width) {
      joined[joined.length - 1] = {
        x: (previous.x + mark.x) / 2, y: Math.min(previous.y, mark.y),
        width: Math.max(previous.width, mark.width), items: [...previous.items, ...mark.items],
      }
    } else joined.push(mark)
  }
  return joined
}

// Which of these places is the closest to x. null when none is within reach, so a touch far from all closes
export function nearest(places: number[], x: number, reach: number): number | null {
  let found: number | null = null
  places.forEach((place, index) => {
    const distance = Math.abs(place - x)
    if (distance <= reach && (found === null || distance < Math.abs(places[found] - x))) found = index
  })
  return found
}

// The closest look that two fingers can get
const MIN_VIEW = 7 * DAY_MS

// The range after a gesture. It began as "start", "zoom" says how much closer it looks now (2 shows half
// the time), and the moment that was at the fraction "was" of the width is now at the fraction "is".
// The result never leaves "bounds"
export function moveRange(start: Range, bounds: Range, zoom: number, was: number, is: number): Range {
  const widest = bounds.to - bounds.from
  const span = Math.min(Math.max((start.to - start.from) / zoom, MIN_VIEW), widest)
  const held = start.from + was * (start.to - start.from)
  const from = Math.min(Math.max(held - is * span, bounds.from), bounds.to - span)
  return { from, to: from + span }
}

// Whole weeks that passed
export function weeksSince(time: number, now: number): number {
  return Math.max(Math.floor((now - time) / (7 * DAY_MS)), 0)
}
