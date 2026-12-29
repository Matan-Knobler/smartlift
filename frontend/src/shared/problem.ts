// Which message fits a failed request. A refusal ("404", "422") keeps the screen's own message, because the
// screen knows what was asked. No answer at all, or a fault on our side, is the same everywhere
export function problemKey(error: Error, refusedKey: string) {
  if (/^5\d\d$/.test(error.message)) return "serverError"
  // The browser names a lost connection TypeError and a request that took too long TimeoutError
  if (error.name === "TypeError" || error.name === "TimeoutError" || error.name === "AbortError") return "noConnection"
  return refusedKey
}
