import { useCallback, useEffect, useState } from 'react'
import { keepScreenOn, playSignal, prepareSound } from './restSignal'
import { readStored, writeStored } from '../shared/storage'

// Rest between sets: always 90 seconds. +15 and -15 only change the rest that is running now,
// and never push it past 10 minutes
const DEFAULT_REST_SECONDS = 90
const MAX_REST_SECONDS = 600
// The screen stays on a little after the end, to be seen from the bench
const SCREEN_ON_AFTER_MS = 10000
// A phone that was locked wakes up late. Later than this, a beep would only confuse
const TOO_LATE_MS = 3000

// When the running rest ends, kept in the browser so a reload (or a phone discarding the tab) does not lose it
const REST_ENDS_KEY = "restEndsAt"

// The saved end time, but only if it is still ahead and no further away than the longest rest
function savedEndsAt(): number | null {
  const saved = Number(readStored(REST_ENDS_KEY))
  const now = Date.now()
  return saved > now && saved <= now + MAX_REST_SECONDS * 1000 ? saved : null
}

// Saves the end time, or forgets it when there is no rest
function saveEndsAt(value: number | null) {
  if (value === null) {
    writeStored(REST_ENDS_KEY, null)
  } else {
    writeStored(REST_ENDS_KEY, String(value))
  }
}

// The rest countdown between sets
export function useRest() {
  // When the current rest ends, as a Date.now() time. null when no rest is counting
  const [endsAt, setEndsAt] = useState<number | null>(savedEndsAt)

  // Here and not in the timer on the screen, so the end is heard on every screen of the app, and only once
  useEffect(() => {
    if (endsAt === null || endsAt <= Date.now()) return
    const left = endsAt - Date.now()
    const release = keepScreenOn()
    // A reload or a trip to another app leaves no sound ready, so the next tap anywhere prepares it.
    // pointerup, because a browser doesn't count a finger that only touched down. click is what a keyboard sends
    window.addEventListener('pointerup', prepareSound, true)
    window.addEventListener('click', prepareSound, true)
    const signal = setTimeout(() => {
      if (Date.now() - endsAt > TOO_LATE_MS) return
      playSignal("sound")
      playSignal("vibration")
    }, left)
    const dim = setTimeout(release, left + SCREEN_ON_AFTER_MS)
    return () => {
      window.removeEventListener('pointerup', prepareSound, true)
      window.removeEventListener('click', prepareSound, true)
      clearTimeout(signal)
      clearTimeout(dim)
      release()
    }
  }, [endsAt])

  // The set is saved, so the rest before the next one starts now
  const start = () => {
    prepareSound()
    const next = Date.now() + DEFAULT_REST_SECONDS * 1000
    saveEndsAt(next)
    setEndsAt(next)
  }
  // useCallback: the same function on every redraw, so effects may list it as a dependency
  const stop = useCallback(() => {
    saveEndsAt(null)
    setEndsAt(null)
  }, [])

  // -15 or +15 on the running rest. Only this rest changes: the next set starts at the usual length again,
  // so a few quick taps on +15 can never turn into a rest of several minutes after every set
  function adjust(change: number) {
    prepareSound()
    const now = Date.now()
    // The rest is already over: +15 is just "a bit more this time", counted from now.
    // -15 has nothing left to take away
    if (endsAt !== null && endsAt <= now) {
      if (change > 0) {
        const next = now + change * 1000
        saveEndsAt(next)
        setEndsAt(next)
      }
      return
    }
    // Moves the end by the change, but never into the past and never more than 10 minutes ahead
    setEndsAt((current) => {
      if (current === null) {
        return null
      }
      const moved = Math.min(now + MAX_REST_SECONDS * 1000, Math.max(now, current + change * 1000))
      saveEndsAt(moved)
      return moved
    })
  }

  return { endsAt, start, stop, adjust }
}
