// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

// The exercise library's pictures are served from its GitHub repository
export const IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"

// Every request goes through here so none can forget credentials: "include".
// The site and the server are on different ports, and without it the browser
// would neither keep the login cookie nor send it back
// A request that gets no answer in this long is given up, so a button doesn't stay grayed out for minutes
// on a weak connection (a gym basement). The user taps again, and client_id (below) keeps a set from being saved twice
const REQUEST_TIMEOUT_MS = 15000

export function apiFetch(path: string, options: RequestInit = {}) {
  return fetch(`${API_URL}${path}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    ...options,
    credentials: "include",
  })
}

// A random id for one tap on "add". randomUUID exists only on HTTPS and localhost,
// so a phone opening the dev site over plain Wi-Fi uses the fallback
export function newClientId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}