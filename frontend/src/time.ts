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

// Which greeting fits the hour, as a translation key: morning 5–12, noon 12–17, evening 17–22, night
export function greetingKey(hour: number) {
  if (hour >= 5 && hour < 12) return "greetingMorning"
  if (hour >= 12 && hour < 17) return "greetingNoon"
  if (hour >= 17 && hour < 22) return "greetingEvening"
  return "greetingNight"
}

// The seven days of this week, Sunday first, as local midnights
export function thisWeek() {
  const sunday = new Date()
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
