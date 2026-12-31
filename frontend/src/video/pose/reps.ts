// Reps from the skeleton, for any exercise: find the joint that moves back and forth the most, and
// count its movement. Plain calculations, so they are tested alone

export type Mark = { x: number; y: number; visibility: number }
// One entry per picture, null when no body was found in it
export type Marks = (Mark[] | null)[]

export type JointName = "elbow" | "shoulder" | "hip" | "knee" | "ankle"

// Each joint is the angle between three points of the skeleton, for the left and the right side
const JOINTS: Record<JointName, number[][]> = {
  elbow: [[11, 13, 15], [12, 14, 16]],
  shoulder: [[13, 11, 23], [14, 12, 24]],
  hip: [[11, 23, 25], [12, 24, 26]],
  knee: [[23, 25, 27], [24, 26, 28]],
  ankle: [[25, 27, 31], [26, 28, 32]],
}

// First guesses, to be tuned on real videos
const MIN_RANGE = 25      // degrees: less than this is not a repeated movement
const MIN_SEEN = 0.5      // how well the joint has to be seen
const MOVE = 0.3          // a turn counts after this part of the whole range
const MIN_SECONDS = 0.6   // no rep is faster than this

export type Joint = { name: JointName; angles: number[]; range: number; seen: number; score: number }
// The pictures where a rep starts, turns back and ends
export type BodyRep = { from: number; turn: number; to: number; range: number }

export const percentile = (values: number[], part: number) =>
  [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * part)]
export const around = <T>(values: T[], i: number) => values.slice(Math.max(0, i - 2), i + 3)

function angle(marks: Mark[], [a, b, c]: number[], width: number, height: number) {
  const at = (i: number) => [marks[i].x * width, marks[i].y * height]
  const [ax, ay] = at(a), [bx, by] = at(b), [cx, cy] = at(c)
  const degrees = Math.abs(Math.atan2(ay - by, ax - bx) - Math.atan2(cy - by, cx - bx)) * 180 / Math.PI
  return degrees > 180 ? 360 - degrees : degrees
}

function track(name: JointName, ids: number[], marks: Marks, width: number, height: number): Joint {
  let seenSum = 0, last: number | null = null
  const raw = marks.map((m) => {
    const visibility = m ? Math.min(...ids.map((i) => m[i].visibility)) : 0
    seenSum += visibility
    if (m && (visibility > 0.3 || last === null)) last = angle(m, ids, width, height)
    return last
  })
  const first = raw.find((value) => value !== null) ?? 0
  const filled = raw.map((value) => value ?? first)
  // A median removes single jumps, then a mean removes the trembling
  const median = filled.map((_, i) => percentile(around(filled, i), 0.5))
  const angles = median.map((_, i) => {
    const near = around(median, i)
    return near.reduce((sum, value) => sum + value, 0) / near.length
  })
  const range = percentile(angles, 0.95) - percentile(angles, 0.05)
  const jitter = filled.reduce((sum, value, i) => sum + Math.abs(value - angles[i]), 0) / filled.length
  const seen = seenSum / marks.length
  // A hidden joint jumps around and looks like it moves a lot, so seeing and steadiness count too
  return { name, angles, range, seen, score: (range - 4 * jitter) * seen * seen }
}

// One joint, on the side that the camera sees better
export function jointAngles(name: JointName, marks: Marks, width: number, height: number): number[] {
  const [left, right] = JOINTS[name].map((ids) => track(name, ids, marks, width, height))
  return (left.seen >= right.seen ? left : right).angles
}

// The joint to count by. "only" is for a known exercise: we know which joint it is
export function mainJoint(marks: Marks, width: number, height: number, only?: JointName): Joint | null {
  const all = (Object.keys(JOINTS) as JointName[])
    .filter((name) => !only || name === only)
    .flatMap((name) => JOINTS[name].map((ids) => track(name, ids, marks, width, height)))
  const good = all.filter((joint) => joint.range >= MIN_RANGE && joint.seen >= MIN_SEEN)
  return good.sort((a, b) => b.score - a.score)[0] ?? null
}

// A rep leaves the resting position and comes back to it
export function countReps(angles: number[], times: number[]): BodyRep[] {
  const low = percentile(angles, 0.05), high = percentile(angles, 0.95)
  const range = high - low
  // People start and finish a set resting, so the two ends of the video tell which side that is
  const edge = Math.max(1, Math.floor(angles.length * 0.1))
  const ends = (percentile(angles.slice(0, edge), 0.5) + percentile(angles.slice(-edge), 0.5)) / 2
  const restHigh = ends > (low + high) / 2
  // s is 0 at rest and grows while working
  const s = angles.map((value) => (restHigh ? high - value : value - low))
  const move = MOVE * range
  const reps: BodyRep[] = []
  const close = (start: number, turn: number, end: number) => {
    if (s[turn] < 0.45 * range || s[start] > 0.4 * range || s[end] > 0.4 * range) return
    let from = turn
    while (from > start && s[from] > s[start] + 0.08 * (s[turn] - s[start])) from--
    let to = turn
    while (to < end && s[to] > s[end] + 0.08 * (s[turn] - s[end])) to++
    if (times[to] - times[from] >= MIN_SECONDS) reps.push({ from, turn, to, range: s[turn] - Math.min(s[start], s[end]) })
  }
  let start = 0, turn = 0, end = 0, state = "rest" as "rest" | "out" | "back"
  s.forEach((value, i) => {
    if (state === "rest") {
      if (value < s[start]) start = i
      if (value - s[start] > move) { state = "out"; turn = i }
    } else if (state === "out") {
      if (value > s[turn]) turn = i
      if (s[turn] - value > move) { state = "back"; end = i }
    } else {
      if (value < s[end]) end = i
      if (value - s[end] > move) {
        // Turning back before reaching rest is a stop in the middle of one rep, not a new one
        if (s[end] > 0.4 * range) { turn = value > s[turn] ? i : turn; state = "out"; return }
        close(start, turn, end); start = end; turn = i; state = "out"
      }
    }
  })
  if (state === "back") close(start, turn, end)
  return reps
}
