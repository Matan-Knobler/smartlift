import { readStored, writeStored } from '../shared/storage'

const KEY = "signUpCode"
// The same as CODE_LIFETIME on the server (password_reset.py)
const LIFETIME_MS = 30 * 60 * 1000

// A sign-up that waits for its code. The password is never kept here
export type WaitingSignUp = { requestId: string; email: string; role: "trainee" | "coach" }

// Kept in the browser, because a phone may reload the page while the user is away reading the email
export function saveWaitingSignUp(waiting: WaitingSignUp | null) {
  writeStored(KEY, waiting && JSON.stringify({ ...waiting, at: Date.now() }))
}

export function readWaitingSignUp(): WaitingSignUp | null {
  try {
    const saved = JSON.parse(readStored(KEY) ?? "null")
    if (saved !== null && Date.now() - saved.at < LIFETIME_MS) {
      return { requestId: saved.requestId, email: saved.email, role: saved.role }
    }
  } catch {
    // Something else wrote there, so it is worth nothing
  }
  saveWaitingSignUp(null)
  return null
}
