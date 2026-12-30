// Reads pictures from a video on the phone. Nothing is sent anywhere. Only the kinds of files that phones
// make are known, which keeps the download small
import { BlobSource, Input, MP4, QTFF, VideoSampleSink, WEBM } from 'mediabunny'

// The longer side of the pictures that are worked on
const LONGEST = 480
// A video can have 60 pictures a second. Only 30 are used
const PER_SECOND = 30
// Pictures that are copied together. Copying out of the graphics memory is slow, and costs about the same
// for one picture or for eight
const TOGETHER = 8

export type Video = { width: number; height: number; duration: number; sink: VideoSampleSink }

// Fails when this browser can't read the video
export async function openVideo(file: Blob): Promise<Video> {
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] })
  const track = await input.getPrimaryVideoTrack()
  if (!track || !(await track.canDecode())) throw new Error("cannot decode")
  // The size as it is shown, after the phone's rotation
  const shownWidth = await track.getDisplayWidth(), shownHeight = await track.getDisplayHeight()
  const scale = LONGEST / Math.max(shownWidth, shownHeight)
  return {
    width: Math.round(shownWidth * scale),
    height: Math.round(shownHeight * scale),
    duration: await input.computeDuration(),
    sink: new VideoSampleSink(track),
  }
}

// Draws the picture of one moment
export async function drawAt(video: Video, time: number, canvas: HTMLCanvasElement) {
  const sample = await video.sink.getSample(time) ?? await video.sink.getSample(0)
  if (!sample) return
  canvas.width = video.width
  canvas.height = video.height
  sample.draw(canvas.getContext("2d")!, 0, 0, video.width, video.height)
  sample.close()
}

// Hands every picture between the two times to "give", and returns their times
export async function readFrames(video: Video, from: number, to: number,
  give: (pixels: Uint8ClampedArray, time: number) => Promise<void>): Promise<number[]> {
  const { width, height } = video
  // Side by side, to be copied together
  const sheet = document.createElement("canvas")
  sheet.width = width * TOGETHER
  sheet.height = height
  const pen = sheet.getContext("2d", { willReadFrequently: false })!
  const times: number[] = []
  let held = 0
  let next = from

  const send = async () => {
    const { data } = pen.getImageData(0, 0, width * TOGETHER, height)
    const row = width * 4
    for (let f = 0; f < held; f++) {
      const one = new Uint8ClampedArray(row * height)
      for (let y = 0; y < height; y++) {
        const start = (y * TOGETHER + f) * row
        one.set(data.subarray(start, start + row), y * row)
      }
      await give(one, times[times.length - held + f])
    }
    held = 0
  }

  for await (const sample of video.sink.samples(from, to)) {
    const time = sample.timestamp
    if (time < next - 0.002) {
      sample.close()
      continue
    }
    next = Math.max(next + 1 / PER_SECOND, time)
    sample.draw(pen, held * width, 0, width, height)
    sample.close()
    times.push(time)
    if (++held === TOGETHER) await send()
  }
  if (held) await send()
  return times
}
