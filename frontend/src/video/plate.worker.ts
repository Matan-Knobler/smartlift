// Runs the tracker away from the screen, so the page doesn't freeze. It keeps only the small pictures
import { EDGE, shrink, SMALL_RADIUS, trackPlate, type Point } from './tracker'

// x, y and r: the circle that was put on the plate, in pixels of the W by H pictures that will be sent
export type Job = { W: number; H: number; x: number; y: number; r: number; taps: [number, number, number][] }
export type ToWorker = { job: Job } | { frame: ArrayBuffer } | { track: true }
export type FromWorker = { got: true } | { path: Point[] }

let job: Job
let scale = 1
let small = { w: 0, h: 0 }
let frames: Uint8Array[] = []

const answer = (message: FromWorker) => postMessage(message)

onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if ("job" in data) {
    job = data.job
    frames = []
    // Taps of one worker have the same size, so the pictures are shrunk once
    scale = SMALL_RADIUS / (job.r * job.taps[0][2])
    small = { w: Math.round(job.W * scale), h: Math.round(job.H * scale) }
  } else if ("frame" in data) {
    frames.push(shrink(new Uint8ClampedArray(data.frame), job.W, job.H, scale, small.w, small.h))
    answer({ got: true })
  } else {
    for (const [dx, dy] of job.taps) {
      const path = trackPlate(frames, small.w + 2 * EDGE, small.h + 2 * EDGE,
        (job.x + dx * job.r) * scale, (job.y + dy * job.r) * scale)
      // One answer for each tap, which also moves the progress bar
      answer({ path: path.map(([x, y]): Point => [x / scale, y / scale]) })
    }
    frames = []
  }
}
