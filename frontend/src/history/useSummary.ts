import { useCallback, useEffect, useState } from 'react'
import type { Summary } from '../shared/types'

type Request = (path: string, options?: RequestInit) => Promise<Response>

export async function readSummary(request: Request, since: Date, until?: Date): Promise<Summary> {
  const params = new URLSearchParams({ since: since.toISOString() })
  if (until) params.set("until", until.toISOString())
  const response = await request(`/summary?${params}`)
  return response.json()
}

// The summary from `since` until now. null until it arrives, and it stays null if it can't be read:
// the card on the first screen then shows without the numbers, and the workout can still start
export function useSummary(request: Request, since: Date, version: string, enabled: boolean) {
  const [summary, setSummary] = useState<Summary | null>(null)
  // A number and not a Date, so the effect runs again only when the day really changes
  const from = since.getTime()

  const load = useCallback(() => readSummary(request, new Date(from)), [request, from])

  useEffect(() => {
    if (!enabled) return
    // An older answer that arrives late is ignored
    let newest = true
    load().then((fresh) => { if (newest) setSummary(fresh) }).catch(() => {})
    return () => { newest = false }
  }, [load, version, enabled])

  return summary
}
