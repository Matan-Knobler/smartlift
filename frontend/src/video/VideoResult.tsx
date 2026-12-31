import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Analysis, Plate } from './analyse'
import { judgeReps, type Fault } from './reps'

type Props = {
  url: string
  width: number
  height: number
  plate: Plate
  result: Analysis
}

// The word for one rep. A mistake comes before being tired
function word({ short, fastDown, tired }: Fault) {
  if (short && fastDown) return "videoBoth"
  if (short) return "videoShort"
  if (fastDown) return "videoFastDown"
  return tired ? "videoTired" : "videoGood"
}

// The video plays with the plate's path on it and stays on the screen, under it one thing to do in the next
// set and a row for each rep. A tap on a row plays that rep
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

  // A rep includes the way down to it, so it starts at the top of the one before. -1 before the first one
  const next = reps.findIndex((rep) => frame < rep.to)
  const current = frame < reps[0].from ? -1 : next === -1 ? reps.length - 1 : next
  const faults = judgeReps(reps, times)
  const wrong = faults.flatMap((fault, i) => (fault.short || fault.fastDown ? [i + 1] : []))
  const short = faults.some((fault) => fault.short)
  const fastDown = faults.some((fault) => fault.fastDown)
  const advice = short && fastDown ? "Both" : short ? "Short" : fastDown ? "FastDown" : "Good"
  const [x, y] = path[frame]

  const toggle = () => {
    const element = video.current!
    if (element.paused) element.play().catch(() => {})
    else element.pause()
  }

  // Starts the video from where the way down to this rep begins, so the whole rep is seen
  const show = (i: number) => {
    const element = video.current!
    element.currentTime = times[i > 0 ? reps[i - 1].to : reps[i].from]
    element.play().catch(() => {})
  }

  return (
    <>
      <div className="video-stick">
      <button type="button" className="video-player" aria-label={t(paused ? "videoPlay" : "videoPause")} onClick={toggle}
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${(33 * width) / height}vh)` }}>
        <video ref={video} src={url} muted playsInline autoPlay
          onLoadedMetadata={(event) => { event.currentTarget.currentTime = times[0] }} />
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          <polyline className="video-path" points={path.map((point) => point.join(",")).join(" ")} />
          <circle className="video-plate" cx={x} cy={y} r={plate.r} />
        </svg>
        {current >= 0 && <span className="video-count">{t("videoRepNow", { rep: current + 1 })}</span>}
        {paused && <span className="video-paused" aria-hidden="true">▶</span>}
      </button>
      </div>

      <div className="video-summary">
        <strong>{t("videoReps", { count: reps.length })}</strong>
        <p>{wrong.length === 0 ? t("videoAllGood")
          : [reps.length - wrong.length > 0 && t("videoGoodCount", { count: reps.length - wrong.length }),
            t("videoFixCount", { count: wrong.length })].filter(Boolean).join(", ")}</p>
      </div>

      <section className={wrong.length === 0 ? "video-tip ok" : "video-tip"}>
        <h3>{t("videoNextSet")}</h3>
        <strong>{t(`videoAdvice${advice}`)}</strong>
        <p>{wrong.length === 0
          ? `${t("videoWhyGood")}${faults.some((fault) => fault.tired) ? ` ${t("videoWhyTired")}` : ""}`
          : t(`videoWhy${advice}`, { count: wrong.length, reps: wrong.join(", ") })}</p>
      </section>

      <div className="video-list">
        <p className="video-list-head"><span>{t("videoTapRep")}</span><span>{t("videoSpeed")}</span></p>
        {reps.map((rep, i) => {
          const fault = faults[i]
          return (
            <button key={rep.from} type="button" aria-current={i === current}
              className={fault.short || fault.fastDown ? "video-rep bad" : "video-rep"} onClick={() => show(i)}>
              <b>{i + 1}</b>
              <span>{t(word(fault))}</span>
              <i role="img" aria-label={t("videoBar", { percent: Math.round(rep.speed * 100) })}>
                <i className={fault.tired ? "tired" : undefined} style={{ width: `${Math.round(rep.speed * 100)}%` }} />
              </i>
              <span aria-hidden="true">▶</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

export default VideoResult
