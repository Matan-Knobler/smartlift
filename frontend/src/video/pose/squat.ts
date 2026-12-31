// Squat reps from the hips. Plain calculations, so they are tested alone
import type { Rise } from '../reps'

// The hips have to go down and up by this part of the thigh to count. Small on purpose: a half squat
// is a rep too, and it has to be counted before it can be marked as not deep enough
const MOVE = 0.22
// Nobody stands up from a squat faster than this, in seconds
const FASTEST_UP = 0.4

export function squatReps(hipY: number[], times: number[], thigh: number): Rise[] {
  // On a screen y grows downward, so height is -y. Smoothed over 5 pictures
  const last = hipY.length - 1
  const h = hipY.map((_, i) => {
    let sum = 0
    for (let o = -2; o <= 2; o++) sum -= hipY[Math.min(last, Math.max(0, i + o))]
    return sum / 5
  })
  const move = MOVE * thigh
  const rises: Rise[] = []
  // A rep ends standing. A rise that stops well below that is a jump of the skeleton, not a rep
  const standing = [...h].sort((a, b) => a - b)[Math.floor(h.length * 0.8)]
  const close = (low: number, high: number) => {
    if (h[high] < standing - 0.35 * thigh) return
    const height = h[high] - h[low]
    let to = low
    while (to < high && h[to] < h[low] + 0.95 * height) to++
    let from = to
    while (from > low && h[from] > h[low] + 0.05 * height) from--
    if (times[to] - times[from] >= FASTEST_UP) rises.push({ from, to, height: 0.9 * height })
  }
  let low = 0, high = 0, state = "top" as "top" | "down" | "up"
  h.forEach((value, i) => {
    if (state === "top") {
      if (value > h[high]) high = i
      if (h[high] - value > move) { state = "down"; low = i }
    } else if (state === "down") {
      if (value < h[low]) low = i
      if (value - h[low] > move) { state = "up"; high = i }
    } else {
      if (value > h[high]) high = i
      if (h[high] - value > move) { close(low, high); state = "down"; low = i }
    }
  })
  if (state === "up") close(low, high)
  return rises
}
