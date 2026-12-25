import type { KeyboardEvent } from 'react'

// A radiogroup promises that the arrow keys move the choice. Buttons don't do that by themselves, so a group
// puts this on its onKeyDown, and gives tabIndex -1 to the buttons that aren't chosen: Tab enters at the chosen one
export function moveChoice(event: KeyboardEvent<HTMLElement>) {
  if (!event.key.startsWith("Arrow")) return
  event.preventDefault()
  const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')]
  // In Hebrew the next button is on the left
  const rtl = getComputedStyle(event.currentTarget).direction === "rtl"
  const forward = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight")
  const from = options.indexOf(event.target as HTMLButtonElement)
  const next = options[(from + (forward ? 1 : options.length - 1)) % options.length]
  next.focus()
  next.click()
}
