// The whole work on one set: reading the video, tracking in four workers and judging the answer
import type { FromWorker, ToWorker } from './plate.worker'
import { readFrames, type Video } from './readVideo'
import { judge, type Result } from './reps'
import { TAPS, type Point } from './tracker'

// Two of the taps have the same size, so one worker takes both and shrinks the pictures once
const GROUPS = [[TAPS[0], TAPS[1]], [TAPS[2]], [TAPS[3]], [TAPS[4]]]
// Reading is not faster than the workers, so pictures don't pile up in memory
const MOST_WAITING = 64
// Reading the video is about this part of the whole wait
const READING = 0.3
// Nothing moved for this long, so something is stuck and the wait would never end
const STUCK_MS = 60_000

export type Plate = { x: number; y: number; r: number }
export type Analysis = Result & { times: number[] }

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

// null when the plate couldn't be followed. "signal" stops the work when the window is closed
export async function analyse(video: Video, from: number, to: number, plate: Plate, signal: AbortSignal,
  onProgress: (part: number) => void): Promise<Analysis | null> {
  const workers = GROUPS.map(() => new Worker(new URL('./plate.worker.ts', import.meta.url), { type: 'module' }))
  const send = (worker: Worker, message: ToWorker, move?: Transferable[]) => worker.postMessage(message, move ?? [])
  const stop = () => workers.forEach((worker) => worker.terminate())
  signal.addEventListener("abort", stop)
  // When the last picture was read or the last tap was tracked
  let moved = performance.now()
  let watch = 0
  const stuck = new Promise<never>((_, reject) => {
    watch = window.setInterval(() => {
      if (performance.now() - moved > STUCK_MS) reject(new Error("stuck"))
    }, 1000)
  })
  const work = async () => {
    let waiting = 0
    let failed = false
    let tracked = 0
    const paths: Point[][][] = GROUPS.map(() => [])
    workers.forEach((worker, i) => {
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if ("got" in data) waiting--
        else {
          paths[i].push(data.path)
          moved = performance.now()
          onProgress(READING + (1 - READING) * (++tracked / TAPS.length))
        }
      }
      worker.onerror = () => { failed = true }
      send(worker, { job: { W: video.width, H: video.height, ...plate, taps: GROUPS[i] } })
    })
    const check = () => {
      signal.throwIfAborted()
      if (failed) throw new Error("worker failed")
    }

    const times = await readFrames(video, from, to, async (pixels, time) => {
      check()
      moved = performance.now()
      workers.forEach((worker) => {
        const copy = pixels.slice().buffer
        waiting++
        send(worker, { frame: copy }, [copy])
      })
      onProgress(READING * Math.min((time - from) / (to - from), 1))
      while (waiting > MOST_WAITING) {
        await wait(2)
        check()
      }
    })
    workers.forEach((worker) => send(worker, { track: true }))
    while (tracked < TAPS.length) {
      await wait(50)
      check()
    }
    const result = judge(paths.flat(), times, plate.r)
    return result && { ...result, times }
  }
  try {
    return await Promise.race([work(), stuck])
  } finally {
    clearInterval(watch)
    signal.removeEventListener("abort", stop)
    stop()
  }
}
