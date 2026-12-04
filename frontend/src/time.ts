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
