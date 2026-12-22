// The browser's storage, which can be blocked or full. Everything kept here is a convenience,
// so a failure reads as "nothing saved" and never stops the app

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStored(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Nothing to do, see above
  }
}
