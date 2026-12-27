import { useEffect } from 'react'
import { apiFetch } from './api'

const CHECK_MS = 10000

// While a "no connection" message shows, keeps asking the server if it can be reached, and calls onBack when it can.
// The browser's own "online" event is not enough: on a weak signal requests fail while the phone still says it is
// online, so no event ever comes. Asks only when the screen is seen, so nothing is announced to a phone in a pocket
export function useBackOnline(lost: boolean, onBack: () => void) {
  useEffect(() => {
    if (!lost) return
    let over = false
    const ask = () => {
      if (document.visibilityState !== "visible") return
      apiFetch("/")
        .then((response) => {
          if (over || !response.ok) return
          over = true
          onBack()
        })
        .catch(() => {})
    }
    const timer = setInterval(ask, CHECK_MS)
    window.addEventListener("online", ask)
    document.addEventListener("visibilitychange", ask)
    return () => {
      over = true
      clearInterval(timer)
      window.removeEventListener("online", ask)
      document.removeEventListener("visibilitychange", ask)
    }
  }, [lost, onBack])
}
