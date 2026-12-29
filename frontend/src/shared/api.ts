// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

// Every request goes through here so none can forget credentials: "include".
// The site and the server are on different ports, and without it the browser
// would neither keep the login cookie nor send it back
// A request that gets no answer in this long is given up, so a button doesn't stay grayed out for minutes
// on a weak connection (a gym basement). The user taps again, and client_id (below) keeps a set from being saved twice
const REQUEST_TIMEOUT_MS = 15000

// The free server goes to sleep after 15 minutes without requests, and waking it takes about a minute.
// So the first request, and the first after a long break, waits much longer
const WAKE_TIMEOUT_MS = 90000
const SLEEPS_AFTER_MS = 14 * 60 * 1000
// A request to a sleeping server that takes this long gets a message on screen
const SLOW_AFTER_MS = 4000

let lastAnswerAt: number | null = null
let slowRequests = 0
const listeners = new Set<() => void>()

function countSlow(change: number) {
  slowRequests += change
  listeners.forEach((listener) => listener())
}

// Read by ServerWaking, in the shape useSyncExternalStore expects
export const waking = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  now: () => slowRequests > 0,
}

// A busy server turns a password request away before doing anything with it (turns.py), so it is
// safe to send again. The user only sees the button wait a little longer
const BUSY_RETRIES = 3

async function fetchWhenFree(url: string, options: RequestInit, timeout: number, retries = BUSY_RETRIES): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout), ...options })
  if (response.status !== 503 || retries === 0) return response
  // Any other 503 (the proxy, a deploy) is left as it is
  const body = await response.clone().json().catch(() => null)
  if (body?.detail !== "busy") return response
  // A random wait, so the ones turned away together don't all come back together
  await new Promise((resume) => setTimeout(resume, 1000 + Math.random() * 2000))
  return fetchWhenFree(url, options, timeout, retries - 1)
}

export function apiFetch(path: string, options: RequestInit = {}) {
  const maybeAsleep = lastAnswerAt === null || Date.now() - lastAnswerAt > SLEEPS_AFTER_MS
  let slow = false
  const timer = maybeAsleep ? setTimeout(() => { slow = true; countSlow(1) }, SLOW_AFTER_MS) : undefined
  const timeout = maybeAsleep ? WAKE_TIMEOUT_MS : REQUEST_TIMEOUT_MS
  return fetchWhenFree(`${API_URL}${path}`, { ...options, credentials: "include" }, timeout)
    .then((response) => {
      // An error from the proxy in front of a sleeping server doesn't mean it is awake
      if (response.status < 500) lastAnswerAt = Date.now()
      return response
    })
    .finally(() => {
      clearTimeout(timer)
      if (slow) countSlow(-1)
    })
}

// A random id for one tap on "add". randomUUID exists only on HTTPS and localhost,
// so a phone opening the dev site over plain Wi-Fi uses the fallback
export function newClientId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}