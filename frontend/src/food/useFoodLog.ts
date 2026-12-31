import { useCallback, useEffect, useRef, useState } from 'react'
import { newClientId } from '../shared/api'
import type { FoodEntry, FoodPortion, FoodUnitName, UnsentFood } from '../shared/types'

const JSON_HEADERS = { "Content-Type": "application/json" }

// What was eaten, by day. It lives in App and not on the food screen, so an entry that is still
// being sent, or that failed, isn't forgotten when the user moves to another screen
export function useFoodLog(request: (path: string, options?: RequestInit) => Promise<Response>) {
  const [days, setDays] = useState<Record<string, FoodEntry[]>>({})
  const [unsent, setUnsent] = useState<UnsentFood[]>([])
  // Goes up with every change. A day that was read while something changed may miss it, so it is read again
  const changes = useRef(0)
  // Goes up on logout, so a late answer never reaches the next user of this phone
  const session = useRef(0)

  const clear = useCallback(() => {
    session.current++
    setDays({})
    setUnsent([])
  }, [])

  const load = useCallback(async (day: string) => {
    const mine = session.current
    for (;;) {
      const before = changes.current
      const entries: FoodEntry[] = await request(`/food-log?day=${day}`).then((response) => response.json())
      if (session.current !== mine) return
      if (changes.current === before) {
        setDays((current) => ({ ...current, [day]: entries }))
        return
      }
    }
  }, [request])

  // A product was fixed or deleted, and that changes what was eaten of it on any open day
  const reload = useCallback((day: string) => {
    changes.current++
    setDays((current) => (current[day] === undefined ? {} : { [day]: current[day] }))
    return load(day)
  }, [load])

  // Puts a saved entry in its day, instead of the older copy if there is one
  const keep = useCallback((saved: FoodEntry) => {
    changes.current++
    setDays((current) => {
      const day = current[saved.day]
      // A day that wasn't read yet will come from the server with this entry in it
      if (day === undefined) return current
      const known = day.some((entry) => entry.id === saved.id)
      return { ...current, [saved.day]: known ? day.map((entry) => (entry.id === saved.id ? saved : entry)) : [...day, saved] }
    })
  }, [])

  const send = useCallback((food: UnsentFood) => {
    const mine = session.current
    const { client_id, day, food_key, user_food_id, amount, unit } = food
    const setState = (state: UnsentFood["state"]) => setUnsent((current) => (
      current.map((other) => (other.client_id === client_id ? { ...other, state } : other))
    ))
    setState("saving")
    // keepalive: the browser finishes sending even if the site is closed right after the tap
    const post = (keepalive: boolean) => request("/food-log", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ client_id, day, food_key, user_food_id, amount, unit }),
      keepalive,
    })
    post(true)
      // No connection, or a browser that refuses keepalive here. The same client_id, so it can't be saved twice
      .catch((error: Error) => { if (error.name === "TypeError") return post(false); throw error })
      .then((response) => response.json())
      .then((saved: FoodEntry) => {
        if (session.current !== mine) return
        keep(saved)
        setUnsent((current) => current.filter((other) => other.client_id !== client_id))
      })
      .catch(() => {
        if (session.current === mine) setState("failed")
      })
  }, [request, keep])

  // Shows at once, before the server answers
  function add(portion: FoodPortion, day: string) {
    const food: UnsentFood = { ...portion, day, client_id: newClientId(), state: "saving" }
    setUnsent((current) => [...current, food])
    send(food)
    return food.client_id
  }

  // The connection is back: what failed is sent again. The same client_id keeps it from being saved twice
  useEffect(() => {
    const retryAll = () => unsent.filter(({ state }) => state === "failed").forEach(send)
    window.addEventListener("online", retryAll)
    return () => window.removeEventListener("online", retryAll)
  }, [unsent, send])

  function discard(food: UnsentFood) {
    setUnsent((current) => current.filter((other) => other.client_id !== food.client_id))
    // It may have been saved with only the answer lost, and then it has to show up again
    load(food.day).catch(() => {})
  }

  function change(entry: FoodEntry, amount: number, unit: FoodUnitName) {
    const mine = session.current
    return request(`/food-log/${entry.id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ amount, unit }) })
      .then((response) => response.json())
      .then((saved: FoodEntry) => { if (session.current === mine) keep(saved) })
  }

  function remove(entry: FoodEntry) {
    const mine = session.current
    return request(`/food-log/${entry.id}`, { method: "DELETE" })
      // Already deleted, on another phone or by a tap whose answer was lost
      .catch((error: Error) => { if (error.message !== "404") throw error })
      .then(() => {
        if (session.current !== mine) return
        changes.current++
        setDays((current) => ({ ...current, [entry.day]: (current[entry.day] ?? []).filter((other) => other.id !== entry.id) }))
      })
  }

  return { days, unsent, load, reload, add, retry: send, discard, change, remove, clear }
}

export type FoodLog = ReturnType<typeof useFoodLog>
