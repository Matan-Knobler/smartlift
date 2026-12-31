// From the skeleton of a set to its reps and what was wrong in each one. Plain calculations, so they
// are tested alone. The limits are first guesses from a few videos, to be checked against research
import { judgeReps, type Rep } from '../reps'
import type { Family } from './family'
import { around, countReps, jointAngles, mainJoint, percentile, type JointName, type Marks } from './reps'
import { squatReps } from './squat'

export type Fault = "depth" | "lockout" | "lean" | "fastDown" | "short" | "curlDrift" | "curlTop" |
  "curlBottom" | "pressBottom" | "pressTop" | "hingeKnees" | "hingeDepth"

export type RepReport = {
  // Times in seconds, where the rep starts and ends in the video
  start: number
  end: number
  faults: Fault[]
  // The picture that shows each fault best, and the one of the rep's far point
  at: Partial<Record<Fault, number>>
  far: number
}

// checked: there are technique rules for this exercise, so a rep with no faults is a good one
// arm: whether the arms are worth drawing
export type Report = { reps: RepReport[]; checked: boolean; tired: boolean; arm: boolean }

const DEEP = 0.35     // hips this much of the thigh above the knees, or lower, is deep enough
const LOCKED = 155    // knee angle at the top
const LEAN = 55       // the back's angle from upright
const SHORT = 0.85    // of the second longest rep

// The pictures of one rep, and the one with the largest score
function best(from: number, to: number, score: (i: number) => number) {
  let found = from
  for (let i = from + 1; i <= to; i++) if (score(i) > score(found)) found = i
  return found
}

// The shoulder, hip, knee and ankle of the side that the camera sees better, with the gaps filled
function legs(marks: Marks, width: number, height: number) {
  const seen = (ids: number[]) =>
    marks.reduce((sum, m) => sum + (m ? Math.min(...ids.map((i) => m[i].visibility)) : 0), 0) / marks.length
  const left = [11, 23, 25, 27], right = [12, 24, 26, 28]
  const side = seen(left) >= seen(right) ? left : right
  const first = marks.find((m) => m)!
  const [shoulder, hip, knee, ankle] = side.map((id) => {
    let last: [number, number] | null = null
    const raw = marks.map((m): [number, number] => {
      if (m && (m[id].visibility > 0.3 || !last)) last = [m[id].x * width, m[id].y * height]
      return last ?? [first[id].x * width, first[id].y * height]
    })
    // A median over 5 pictures removes single jumps
    return raw.map((_, i): [number, number] => {
      const near = around(raw, i)
      return [percentile(near.map((p) => p[0]), 0.5), percentile(near.map((p) => p[1]), 0.5)]
    })
  })
  return { shoulder, hip, knee, ankle, seen: seen(side) }
}

function squat(times: number[], marks: Marks, width: number, height: number): Report | null {
  const { shoulder, hip, knee, seen } = legs(marks, width, height)
  // The thigh looks shortest at the bottom when filmed at an angle, so its length is taken high up
  const thigh = percentile(hip.map((p, i) => Math.hypot(p[0] - knee[i][0], p[1] - knee[i][1])), 0.8)
  const rises = squatReps(hip.map((p) => p[1]), times, thigh)
  if (seen < 0.5 || !rises.length) return null
  const reps: Rep[] = rises.map((rise) => ({ ...rise, speed: rise.height / Math.max(times[rise.to] - times[rise.from], 0.01) }))
  const fastest = Math.max(...reps.map((rep) => rep.speed))
  reps.forEach((rep) => { rep.speed /= fastest })
  const judged = judgeReps(reps, times)
  const knees = jointAngles("knee", marks, width, height)
  const lean = shoulder.map((s, i) => Math.atan2(Math.abs(s[0] - hip[i][0]), hip[i][1] - s[1]) * 180 / Math.PI)

  return {
    checked: true,
    arm: false,
    tired: judged.some((one) => one.tired),
    reps: reps.map((rep, i) => {
      const start = i ? reps[i - 1].to : 0
      // The bottom is where the hips are lowest, somewhere before the way up
      const bottom = best(start, rep.to, (k) => hip[k][1])
      const top = best(rep.from, Math.min(times.length - 1, rep.to + 3), (k) => knees[k])
      const worstLean = best(rep.from, rep.to, (k) => lean[k])
      const faults: Fault[] = []
      const at: RepReport["at"] = {}
      const add = (fault: Fault, picture: number) => { faults.push(fault); at[fault] = picture }
      if ((knee[bottom][1] - hip[bottom][1]) / thigh > DEEP) add("depth", bottom)
      if (knees[top] < LOCKED) add("lockout", top)
      if (lean[worstLean] > LEAN) add("lean", worstLean)
      if (judged[i].fastDown) add("fastDown", bottom)
      return { start: times[start], end: times[rep.to], faults, at, far: bottom }
    }),
  }
}

// Which joint a family is counted by
const COUNTED: Record<Exclude<Family, "squat">, JointName> = { curl: "elbow", press: "elbow", hinge: "hip" }

export function buildReport(times: number[], marks: Marks, width: number, height: number, family: Family | null): Report | null {
  if (!marks.some((m) => m)) return null
  if (family === "squat") return squat(times, marks, width, height)
  const joint = mainJoint(marks, width, height, family ? COUNTED[family] : undefined)
  const reps = joint ? countReps(joint.angles, times) : []
  if (!joint || !reps.length) return null
  // The second longest rep, so one jump of the skeleton doesn't make all the others look short
  const ranges = reps.map((rep) => rep.range).sort((a, b) => b - a)
  const full = ranges[Math.min(1, ranges.length - 1)]
  const lengths = reps.map((rep) => times[rep.to] - times[rep.from])
  const fastest = Math.min(...lengths)
  const angles = {
    elbow: jointAngles("elbow", marks, width, height),
    shoulder: jointAngles("shoulder", marks, width, height),
    hip: jointAngles("hip", marks, width, height),
    knee: jointAngles("knee", marks, width, height),
  }

  return {
    checked: family !== null,
    arm: family !== "hinge",
    // The last rep was clearly slower than the fastest one
    tired: reps.length > 1 && lengths[lengths.length - 1] >= 1.25 * fastest,
    reps: reps.map(({ from, turn, to, range }) => {
      // The 5th and 95th percentiles, so one jump of the skeleton doesn't decide
      const low = (name: keyof typeof angles) => percentile(angles[name].slice(from, to + 1), 0.05)
      const high = (name: keyof typeof angles) => percentile(angles[name].slice(from, to + 1), 0.95)
      const lowest = (name: keyof typeof angles) => best(from, to, (i) => -angles[name][i])
      const highest = (name: keyof typeof angles) => best(from, to, (i) => angles[name][i])
      const faults: Fault[] = []
      const at: RepReport["at"] = {}
      const add = (fault: Fault, picture: number) => { faults.push(fault); at[fault] = picture }
      if (family === "curl") {
        if (high("shoulder") - low("shoulder") > 22) add("curlDrift", highest("shoulder"))
        if (low("elbow") > 70) add("curlTop", lowest("elbow"))
        if (high("elbow") < 140) add("curlBottom", highest("elbow"))
      } else if (family === "press") {
        if (low("elbow") > 70) add("pressBottom", lowest("elbow"))
        if (high("elbow") < 135) add("pressTop", highest("elbow"))
      } else if (family === "hinge") {
        if (low("knee") < 105) add("hingeKnees", lowest("knee"))
        if (low("hip") > 100) add("hingeDepth", lowest("hip"))
      }
      // Shorter than the other reps: that can be said about any exercise
      if (!faults.length && range < SHORT * full) add("short", turn)
      return { start: times[from], end: times[to], faults, at, far: turn }
    }),
  }
}
