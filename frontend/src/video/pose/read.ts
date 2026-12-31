// Finds the body in the pictures of a video, on the phone. The model is MediaPipe Pose Landmarker
// (Google, Apache 2.0). Its files come from our own site, and no picture is sent anywhere
import type { PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { readFrames, type Video } from '../readVideo'
import modelPath from './pose_landmarker_full.task?url'
import type { Marks } from './reps'

// Seconds of video with nobody in them, after which the rest isn't searched: a video of the bar alone
const GIVE_UP = 6

let model: Promise<PoseLandmarker> | null = null

async function create() {
  const { PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const make = (delegate: "GPU" | "CPU") => PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { modelAssetPath: modelPath, delegate }, runningMode: "VIDEO", numPoses: 1,
  })
  // Some phones can't run it on the graphics chip
  return make("GPU").catch(() => make("CPU"))
}

// Downloaded once per visit. After a failure the next try starts again
function load() {
  model ??= create().catch((error) => {
    model = null
    throw error
  })
  return model
}

export async function readPose(video: Video, signal: AbortSignal, onReady: () => void,
  onProgress: (part: number) => void): Promise<{ times: number[]; marks: Marks }> {
  const found = await load()
  signal.throwIfAborted()
  onReady()
  const times: number[] = [], marks: Marks = []
  let count = 0, seen = false
  await readFrames(video, 0, video.duration, async (pixels, time) => {
    // Every second picture: 15 a second are enough for a body
    if (count++ % 2) return
    signal.throwIfAborted()
    const image = new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, video.width, video.height)
    // The model wants times that only go up, also between two videos
    const body = found.detectForVideo(image, performance.now()).landmarks[0] ?? null
    seen ||= body !== null
    if (!seen && time >= GIVE_UP) throw new Error("no body in the video")
    marks.push(body)
    times.push(time)
    onProgress(Math.min(time / video.duration, 1))
    // Lets the screen update
    if (times.length % 8 === 0) await new Promise((done) => setTimeout(done))
  })
  return { times, marks }
}
