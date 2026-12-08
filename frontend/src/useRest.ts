import { useCallback, useState } from 'react'

// Rest between sets: 90 seconds to start with, and never shorter than 15 or longer than 10 minutes
const DEFAULT_REST_SECONDS = 90
const MIN_REST_SECONDS = 15
const MAX_REST_SECONDS = 600

// The rest length chosen last time, saved in the browser like the language
function savedRestSeconds() {
  const saved = Number(localStorage.getItem("restSeconds"))
  return saved >= MIN_REST_SECONDS && saved <= MAX_REST_SECONDS ? saved : DEFAULT_REST_SECONDS
}

// The rest countdown between sets and the length the user prefers
export function useRest() {
  // When the current rest ends, as a Date.now() time. null when no rest is counting
  const [endsAt, setEndsAt] = useState<number | null>(null)
  // How long a rest is. A function, so the browser storage is read once and not on every redraw
  const [seconds, setSeconds] = useState(savedRestSeconds)

  // The set is saved, so the rest before the next one starts now
  const start = () => setEndsAt(Date.now() + seconds * 1000)
  // useCallback: the same function on every redraw, so effects may list it as a dependency
  const stop = useCallback(() => setEndsAt(null), [])

  // -15 or +15 on the running rest. The new length is also kept for the next sets,
  // since someone who wants 2 minutes today usually wants them after every set
  function adjust(change: number) {
    const next = Math.min(MAX_REST_SECONDS, Math.max(MIN_REST_SECONDS, seconds + change))
    // What really changed after the limits, so the countdown moves by the same amount
    const applied = next - seconds
    setSeconds(next)
    localStorage.setItem("restSeconds", String(next))
    setEndsAt((current) => (current === null ? null : current + applied * 1000))
  }

  return { endsAt, start, stop, adjust }
}
