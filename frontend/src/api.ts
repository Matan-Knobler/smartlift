// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

// Every request goes through here so none can forget credentials: "include".
// The site and the server are on different ports, and without it the browser
// would neither keep the login cookie nor send it back
export function apiFetch(path: string, options: RequestInit = {}) {
  return fetch(`${API_URL}${path}`, { ...options, credentials: "include" })
}
