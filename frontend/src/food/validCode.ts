// The last digit of a barcode is computed from the others, so most typing mistakes show before anything is asked
export function validCode(code: string) {
  if (!/^\d{8,14}$/.test(code)) return false
  // From the right, without the check digit: 3, 1, 3, 1...
  const sum = [...code].reverse().slice(1).reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === Number(code.at(-1))
}
