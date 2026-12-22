// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

// The exercise library's pictures are served from its GitHub repository. One fixed version of it,
// so a picture that is changed or deleted there doesn't change here
export const IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/a304abf2afcf2d2e89db658431f2a1ae52b5ebf1/exercises/"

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

export function apiFetch(path: string, options: RequestInit = {}) {
  const maybeAsleep = lastAnswerAt === null || Date.now() - lastAnswerAt > SLEEPS_AFTER_MS
  let slow = false
  const timer = maybeAsleep ? setTimeout(() => { slow = true; countSlow(1) }, SLOW_AFTER_MS) : undefined
  return fetch(`${API_URL}${path}`, {
    signal: AbortSignal.timeout(maybeAsleep ? WAKE_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
    ...options,
    credentials: "include",
  })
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