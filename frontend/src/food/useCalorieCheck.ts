import { useCallback, useEffect, useState } from 'react'
import { problemKey } from '../shared/problem'
import { startOfToday } from '../shared/time'
import type { CalorieCheck } from '../shared/types'

type Request = (path: string, options?: RequestInit) => Promise<Response>

const json = (method: string, body: object) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

// The check of the calorie target, and everything the user can answer to it.
// onTarget: the daily target may be different now
export function useCalorieCheck(request: Request, today: string, shown: boolean, onTarget: () => void) {
  const [check, setCheck] = useState<CalorieCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const path = `/nutrition/calorie-check?today=${today}`

  // Only an extra: when it can't be read, the food screen works without it
  const load = useCallback(() => (
    request(path).then((response) => response.json()).then(setCheck).catch(() => {})
  ), [request, path])

  useEffect(() => { if (shown) load() }, [shown, load])

  function send(sending: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    return sending()
      .then(() => { onTarget(); return true })
      .catch((failed: Error) => {
        // 409: the suggestion changed since it was read, so the new one is shown
        if (failed.message === "409") load()
        else setError(problemKey(failed, "calorieSaveError"))
        return false
      })
      .finally(() => setBusy(false))
  }

  return {
    check: shown ? check : null,
    busy,
    error,
    answer: (accepted: boolean) => send(() => (
      request(path, json("POST", { accepted, change_kcal: check!.change_kcal })).then((response) => response.json()).then(setCheck)
    )),
    undo: () => send(() => request(path, { method: "DELETE" }).then((response) => response.json()).then(setCheck)),
    weigh: (weight_kg: number) => send(() => (
      request(`/weighings?day_started=${startOfToday()}`, json("POST", { weight_kg })).then(load)
    )),
  }
}

export type CalorieCheckState = ReturnType<typeof useCalorieCheck>
