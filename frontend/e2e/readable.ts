import { expect, type Page } from '@playwright/test'

// Text in the color of its own button is there for every other check, but nobody can read it
export async function expectReadableButtons(page: Page) {
  const unreadable = await page.locator('button:visible').evaluateAll((buttons) => {
    const luminance = (color: string) => {
      const [r, g, b] = color.match(/[\d.]+/g)!.map((part) => {
        const value = Number(part) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // A see-through button shows whatever is behind it
    const background = (element: Element | null): string => {
      if (element === null) return 'rgb(255, 255, 255)'
      const color = getComputedStyle(element).backgroundColor
      return color === 'rgba(0, 0, 0, 0)' ? background(element.parentElement) : color
    }
    return buttons
      .filter((button) => {
        const [light, dark] = [luminance(getComputedStyle(button).color), luminance(background(button))].sort((a, b) => b - a)
        return (light + 0.05) / (dark + 0.05) < 4.5
      })
      .map((button) => button.textContent)
  })
  expect(unreadable).toEqual([])
}
