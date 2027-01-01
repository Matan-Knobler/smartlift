export const CODE_LENGTH = 8

// Shows the code as the email does, 1234-5678: the number keyboard of a phone has no dash, so it is added here.
// When the whole email was pasted, only the code in it stays
export function formatCode(text: string) {
  const code = text.match(/(?:^|\D)(\d{4}[-\s]?\d{4})(?!\d)/)?.[1] ?? text
  const digits = code.replace(/\D/g, "")
  // Too many digits stay as they were typed, so the mistake can be seen
  if (digits.length > CODE_LENGTH) return text
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits
}
