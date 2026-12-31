// One picture of a rep, cut around the body, with the skeleton and what to look at drawn on it
import { useEffect, useRef } from 'react'
import { readFrames, type Video } from '../readVideo'
import { bodyBox, drawBody, type Look } from './draw'
import type { Mark } from './reps'

type Props = {
  video: Video
  time: number
  marks: Mark[]
  // Shared by two pictures that are compared, so both have the same scale
  boxHeight: number
  look: Look
  wide?: boolean
  label: string
}

function Shot({ video, time, marks, boxHeight, look, wide, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  // Drawn at twice the size on the screen, so it stays sharp
  const width = wide ? 640 : 320, height = wide ? 600 : 520

  useEffect(() => {
    let gone = false
    let drawn = false
    readFrames(video, time - 0.001, time + 0.05, async (pixels) => {
      if (gone || drawn) return
      drawn = true
      const full = document.createElement("canvas")
      full.width = video.width
      full.height = video.height
      full.getContext("2d")!.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, video.width, video.height), 0, 0)
      const box = bodyBox(marks, video.width, video.height)
      const scale = height / boxHeight
      const pen = canvas.current!.getContext("2d")!
      pen.fillStyle = "#0d1a1c"
      pen.fillRect(0, 0, width, height)
      pen.save()
      // The body in the middle of the picture
      pen.translate(width / 2 - box.x * scale, height / 2 - box.y * scale)
      pen.scale(scale, scale)
      pen.drawImage(full, 0, 0)
      drawBody(pen, marks, video.width, video.height, look, 1 / scale)
      pen.restore()
    }).catch((caught) => console.warn(caught))
    return () => { gone = true }
  }, [video, time, marks, boxHeight, look, width, height])

  return <canvas ref={canvas} width={width} height={height} role="img" aria-label={label} />
}

export default Shot
