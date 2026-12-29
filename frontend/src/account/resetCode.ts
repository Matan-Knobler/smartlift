import { readStored, writeStored } from '../shared/storage'

const KEY = "resetCode"
// The same as CODE_LIFETIME on the server (password_reset.py)
const LIFETIME_MS = 30 * 60 * 1000

// A code that was asked for in this browser. requestId is what makes the emailed code work here and nowhere else
export type AskedCode = { requestId: string; email: string }

// Kept in the browser, because a phone may reload the page while the user is away reading the email
export function saveAskedCode(asked: AskedCode | null) {
  writeStored(KEY, asked && JSON.stringify({ ...asked, at: Date.now() }))
}

export function readAskedCode(): AskedCode | null {
  try {
    const saved = JSON.parse(readStored(KEY) ?? "null")
    if (saved !== null && Date.now() - saved.at < LIFETIME_MS) return { requestId: saved.requestId, email: saved.email }
  } catch {
    // Something else wrote there, so it is worth nothing
  }
  saveAskedCode(null)
  return null
}
