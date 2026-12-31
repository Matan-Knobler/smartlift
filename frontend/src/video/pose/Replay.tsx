// Plays one rep of the video again and again, with the skeleton on it
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { Video } from '../readVideo'
import { drawBody, type Look } from './draw'
import type { Marks } from './reps'

type Props = { url: string; video: Video; times: number[]; marks: Marks; start: number; end: number; look: Look }

function Replay({ url, video, times, marks, start, end, look }: Props) {
  const { t } = useTranslation()
  const player = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let request = 0
    const follow = () => {
      const element = player.current!
      if (element.currentTime > end + 0.2 || element.currentTime < start - 0.2 || element.ended) {
        element.currentTime = start
        element.play().catch(() => {})
      }
      const pen = canvas.current!.getContext("2d")!
      pen.clearRect(0, 0, video.width, video.height)
      const next = times.findIndex((time) => time > element.currentTime)
      const found = marks[Math.max((next === -1 ? times.length : next) - 1, 0)]
      // No joint is marked while it moves, only the skeleton
      if (found) drawBody(pen, found, video.width, video.height, { ...look, fault: null }, video.width / 640)
      request = requestAnimationFrame(follow)
    }
    request = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(request)
  }, [video, times, marks, start, end, look])

  const toggle = () => {
    const element = player.current!
    if (element.paused) element.play().catch(() => {})
    else element.pause()
  }

  return (
    <button type="button" className="video-player" aria-label={t("videoPause")} onClick={toggle}
      style={{ aspectRatio: `${video.width} / ${video.height}`, width: `min(100%, ${(50 * video.width) / video.height}vh)` }}>
      <video ref={player} src={url} muted playsInline autoPlay
        onLoadedMetadata={(event) => { event.currentTarget.currentTime = start }} />
      <canvas ref={canvas} width={video.width} height={video.height} aria-hidden="true" />
    </button>
  )
}

export default Replay
