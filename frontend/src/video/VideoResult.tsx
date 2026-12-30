import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Analysis, Plate } from './analyse'
import { SLOW, slowAtEnd } from './reps'

type Props = {
  url: string
  width: number
  height: number
  plate: Plate
  result: Analysis
}

// The video plays with the plate's path on it, and under it how fast each rep was. A tap on a bar jumps to
// that rep
function VideoResult({ url, width, height, plate, result }: Props) {
  const { t } = useTranslation()
  const { times, path, reps } = result
  const video = useRef<HTMLVideoElement>(null)
  // The picture that is on the screen now, and whether the video stands
  const [frame, setFrame] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    let request = 0
    // Only the set is played, again and again
    const follow = () => {
      const element = video.current!
      if (element.currentTime > times[times.length - 1] || element.ended) {
        element.currentTime = times[0]
        if (element.ended) element.play().catch(() => {})
      }
      const next = times.findIndex((time) => time > element.currentTime)
      setFrame(Math.max((next === -1 ? times.length : next) - 1, 0))
      setPaused(element.paused)
      request = requestAnimationFrame(follow)
    }
    request = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(request)
  }, [times])

  // The rep that started last. -1 before the first one
  const current = reps.findLastIndex((rep) => rep.from <= frame)
  const slow = slowAtEnd(reps)
  const [x, y] = path[frame]

  const toggle = () => {
    const element = video.current!
    if (element.paused) element.play().catch(() => {})
    else element.pause()
  }

  return (
    <>
      <button type="button" className="video-player" aria-label={t(paused ? "videoPlay" : "videoPause")} onClick={toggle}
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${(36 * width) / height}vh)` }}>
        <video ref={video} src={url} muted playsInline autoPlay
          onLoadedMetadata={(event) => { event.currentTarget.currentTime = times[0] }} />
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <polyline className="video-path" points={path.map((point) => point.join(",")).join(" ")} />
          <circle className="video-plate" cx={x} cy={y} r={plate.r} />
        </svg>
        {current >= 0 && <span className="video-count">{t("videoRepNow", { rep: current + 1 })}</span>}
        {paused && <span className="video-paused" aria-hidden="true">▶</span>}
      </button>

      <div className="video-summary">
        <strong>
          {t("videoReps", { count: reps.length })} · {slow > 0 ? t("videoSlowEnd", { count: slow }) : t("videoPaceKept")}
        </strong>
        {slow > 0 && <p>{t("videoSlowFrom", { rep: reps.length - slow + 1 })}</p>}
      </div>

      <div className="video-bars">
        {reps.map((rep, i) => (
          <button key={rep.from} type="button" aria-current={i === current}
            className={rep.speed <= SLOW ? "slow" : undefined}
            aria-label={t("videoBar", { rep: i + 1, percent: Math.round(rep.speed * 100) })}
            onClick={() => { video.current!.currentTime = times[rep.from] }}>
            <i style={{ height: `${Math.round(rep.speed * 56)}px` }} />
            {i + 1}
          </button>
        ))}
      </div>
    </>
  )
}

export default VideoResult
