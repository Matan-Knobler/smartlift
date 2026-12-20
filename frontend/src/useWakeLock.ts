import { useEffect } from 'react'

// Keeps the screen on while `active` is true (a workout in progress), so the phone doesn't lock between sets.
// The browser drops the lock whenever the tab is hidden, so it is asked for again when the tab comes back.
// Browsers without the feature, or a refused request (low battery), are ignored: the app works the same without it
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) {
      return
    }
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const request = () => {
      navigator.wakeLock.request("screen").then((sentinel) => {
        if (stopped) {
          sentinel.release().catch(() => {})
        } else {
          lock = sentinel
        }
      }).catch(() => {})
    }
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        request()
      }
    }
    request()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      stopped = true
      document.removeEventListener("visibilitychange", onVisible)
      lock?.release().catch(() => {})
    }
  }, [active])
}
