// Three goals above the best lift: the next weight on the bar, about 5% more, and about 10% more.
// Light weights go up by one kilo, the others by 2.5, like the plates and dumbbells of a gym
export function suggestTargets(bestKg: number): number[] {
  const step = bestKg > 0 && bestKg < 20 ? 1 : 2.5
  const roundUp = (kg: number) => Math.ceil(kg / step) * step
  const next = (Math.floor(bestKg / step) + 1) * step
  const middle = Math.max(roundUp(bestKg * 1.05), next + step)
  const far = Math.max(roundUp(bestKg * 1.1), middle + step)
  return [next, middle, far].filter((kg) => kg <= 600)
}
