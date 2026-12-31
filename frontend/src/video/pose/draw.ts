// Drawing the skeleton over a picture. Positions are in the pixels of the video
import type { Fault } from './report'
import type { Mark } from './reps'

// arm: drawn only where the arms do the work, so a squat isn't covered in lines
export type Look = { tone: "good" | "bad" | "plain"; fault: Fault | null; arm: boolean }

const COLORS = { good: "#3fbf6f", bad: "#f08c1e", plain: "#ffffff" }

// The arm, body and leg of the side that the camera sees better
export function side(marks: Mark[]) {
  const seen = (ids: number[]) => ids.reduce((sum, i) => sum + marks[i].visibility, 0)
  const left = [11, 13, 15, 23, 25, 27], right = [12, 14, 16, 24, 26, 28]
  const [shoulder, elbow, wrist, hip, knee, ankle] = seen(left) >= seen(right) ? left : right
  return { shoulder, elbow, wrist, hip, knee, ankle }
}

// The middle of the body in a picture, and how much room it needs
export function bodyBox(marks: Mark[], width: number, height: number) {
  const ids = [0, ...Object.values(side(marks))].filter((i) => marks[i].visibility > 0.3)
  const used = ids.length > 1 ? ids : Object.values(side(marks))
  const xs = used.map((i) => marks[i].x * width), ys = used.map((i) => marks[i].y * height)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  return { x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top }
}

// The height that both pictures are cut to: room for the head, the feet and the weight around them
export function cutHeight(boxes: { width: number; height: number }[], aspect: number) {
  return Math.max(...boxes.map((box) => Math.max(box.height * 1.35, (box.width * 1.3) / aspect, 80)))
}

// "pixel" is one pixel of the canvas in the video's pixels, so lines have the same width at every size
export function drawBody(pen: CanvasRenderingContext2D, marks: Mark[], width: number, height: number, look: Look,
  pixel: number) {
  const ids = side(marks)
  const at = (i: number): [number, number] => [marks[i].x * width, marks[i].y * height]
  const line = (points: [number, number][], color: string, size: number) => {
    pen.strokeStyle = color
    pen.lineWidth = size * pixel
    pen.lineCap = "round"
    pen.lineJoin = "round"
    pen.beginPath()
    points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)))
    pen.stroke()
  }
  const color = COLORS[look.tone]
  const chains = [[ids.shoulder, ids.hip, ids.knee, ids.ankle]]
  if (look.arm) chains.push([ids.shoulder, ids.elbow, ids.wrist])
  for (const chain of chains) {
    const seen = chain.filter((i) => marks[i].visibility > 0.3)
    if (seen.length < 2) continue
    line(seen.map(at), color, 7)
    for (const i of seen) {
      pen.fillStyle = color
      pen.beginPath()
      pen.arc(...at(i), 8 * pixel, 0, Math.PI * 2)
      pen.fill()
    }
  }

  const ring: Partial<Record<Fault, number>> = {
    depth: ids.hip, lockout: ids.knee, lean: ids.shoulder, fastDown: ids.hip, short: ids.hip,
    curlDrift: ids.elbow, curlTop: ids.elbow, curlBottom: ids.elbow, pressBottom: ids.elbow, pressTop: ids.elbow,
    hingeKnees: ids.knee, hingeDepth: ids.hip,
  }
  if (look.fault) {
    pen.strokeStyle = "#ffffff"
    pen.lineWidth = 3 * pixel
    pen.beginPath()
    pen.arc(...at(ring[look.fault]!), 17 * pixel, 0, Math.PI * 2)
    pen.stroke()
  }

  // For depth: a line at the height of the knee, and how far the hips still have to go
  if (look.fault === "depth") {
    const [kneeX, kneeY] = at(ids.knee), [hipX, hipY] = at(ids.hip)
    pen.setLineDash([14 * pixel, 10 * pixel])
    line([[Math.min(kneeX, hipX) - 40 * pixel, kneeY], [Math.max(kneeX, hipX) + 40 * pixel, kneeY]], "#ffffff", 5)
    pen.setLineDash([])
    const x = hipX + (hipX >= kneeX ? 32 : -32) * pixel
    if (look.tone === "bad" && kneeY - hipY > 30 * pixel) {
      line([[x, hipY], [x, kneeY - 8 * pixel]], "#ffffff", 7)
      pen.fillStyle = "#ffffff"
      pen.beginPath()
      pen.moveTo(x - 15 * pixel, kneeY - 20 * pixel)
      pen.lineTo(x + 15 * pixel, kneeY - 20 * pixel)
      pen.lineTo(x, kneeY - 2 * pixel)
      pen.fill()
    }
  }
}
