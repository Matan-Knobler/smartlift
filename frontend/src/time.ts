// Turns seconds into 12:05, or 1:02:05 once past an hour.
// In its own file, shared by the workout timer and the rest timer.
// (A file that exports React components should export only components,
// or Vite can't swap it in place while you edit)
export function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const twoDigits = (value: number) => String(value).padStart(2, "0")
  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}`
    : `${minutes}:${twoDigits(seconds)}`
}

// The youngest who may use the site turn 14 this year. The same rule as the server (schemas.py)
export const LATEST_BIRTH_YEAR = new Date().getFullYear() - 14

// The seven days of this week, Sunday first, as local midnights
export function thisWeek(now = Date.now()) {
  const sunday = new Date(now)
  sunday.setHours(0, 0, 0, 0)
  sunday.setDate(sunday.getDate() - sunday.getDay())
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(sunday)
    day.setDate(sunday.getDate() + index)
    return day
  })
}

// Sunday at midnight, in UTC, for asking the server for this week's workouts
export function startOfWeek() {
  return thisWeek()[0].toISOString()
}

// Midnight at the start of today, in UTC, for telling the server when the user's day began
export function startOfToday() {
  return new Date(new Date().setHours(0, 0, 0, 0)).toISOString()
}

// A local day as 2026-12-11, the form the day screen has in its address
export function dayKey(moment: string | Date) {
  const day = new Date(moment)
  const twoDigits = (value: number) => String(value).padStart(2, "0")
  return `${day.getFullYear()}-${twoDigits(day.getMonth() + 1)}-${twoDigits(day.getDate())}`
}

// The address back to the local midnight that day starts at. null for anything that isn't a real day,
// 2026-02-31 included, because a typed address can say anything
export function dayFromKey(key: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (match === null) {
    return null
  }
  const [year, month, date] = match.slice(1).map(Number)
  const day = new Date(year, month - 1, date)
  return dayKey(day) === key ? day : null
}

const DAY_MS = 24 * 60 * 60 * 1000

// How many calendar days ago a moment was: 0 for any time today, 1 for yesterday, and so on.
// Counted from midnight to midnight, not in blocks of 24 hours, so 23:00 last night is "yesterday"
// even when it was only two hours ago. Never negative: a moment a few seconds ahead of `now`
// (the clock was read before the set was saved) still counts as today
export function calendarDaysAgo(moment: string, now: number) {
  const startOfDay = (time: number) => {
    const day = new Date(time)
    day.setHours(0, 0, 0, 0)
    return day.getTime()
  }
  // round: a day with a clock change is 23 or 25 hours long, so the division isn't a whole number
  const days = Math.round((startOfDay(now) - startOfDay(new Date(moment).getTime())) / DAY_MS)
  return Math.max(0, days)
}
