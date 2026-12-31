// A demo account is known by its address, like on the server (demo_accounts.py)
export const isDemo = (email: string) => email.endsWith("@demo.invalid")

// What the screen shows instead of the made-up address, as a translation key. null for a real account
export function demoNameKey(email: string): "demoTrainee" | "demoCoach" | null {
  if (!isDemo(email)) return null
  return email.startsWith("coach.") ? "demoCoach" : "demoTrainee"
}

// Kept instead of the usual mark of a known browser. A demo that ended leads to the landing page,
// not to a login form that has nothing to log into
export const DEMO_MARK = "demo"
