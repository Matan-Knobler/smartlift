import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Plate } from './analyse'
import type { Video } from './readVideo'

// A set that is longer than this is not analysed, so a phone doesn't run out of memory
export const MAX_SECONDS = 60
// The size of the circle, in percent of the longer side of the picture
// A very small circle would make the small pictures big, and fill the phone's memory
const SIZE = { min: 5, max: 40, first: 12 }

export type Marked = { from: number; to: number; plate: Plate }

type Props = {
  video: Video
  url: string
  // What was marked before, when marking again
  before: Marked | null
  // Why the plate has to be marked, when the body couldn't be followed
  note?: string
  onDone: (marked: Marked) => void
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, "0")}`

// Where the set begins and ends, and where the plate is in its first picture
function MarkPlate({ video, url, before, note, onDone }: Props) {
  const { t } = useTranslation()
  const longer = Math.max(video.width, video.height)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [from, setFrom] = useState(before?.from ?? 0)
  const [to, setTo] = useState(before?.to ?? Math.min(video.duration, MAX_SECONDS))
  const [place, setPlace] = useState(before && { x: before.plate.x, y: before.plate.y })
  const [size, setSize] = useState(before ? (before.plate.r / longer) * 100 : SIZE.first)
  // The time whose picture is shown: the beginning, or the end while it is being chosen
  const [shown, setShown] = useState(from)
  const radius = (size / 100) * longer
  const length = to - from

  // The picture is taken from a video element. The phone's own player shows every file it has filmed
  const film = useRef<HTMLVideoElement>(null)
  // A moment later, because on iPhone the picture is not always ready when the event arrives
  const draw = () => setTimeout(() => {
    const picture = canvas.current
    if (picture && film.current) picture.getContext("2d")!.drawImage(film.current, 0, 0, picture.width, picture.height)
  }, 60)
  useEffect(() => {
    // Not 0: iPhone shows nothing until it is moved a little
    film.current!.currentTime = Math.max(0.01, shown)
  }, [shown])

  return (
    <>
      {/* Gone after the tap, so the button stays on a small screen */}
      {note && !place && <p role="status">{note}</p>}
      <p className="video-ask">{t(place ? "videoFitCircle" : "videoTapPlate")}</p>
      <div className="video-frame" style={{ aspectRatio: `${video.width} / ${video.height}`, width: `min(100%, ${(36 * video.width) / video.height}vh)` }}>
        <video ref={film} className="video-source" src={url} muted playsInline preload="auto" onLoadedData={draw} onSeeked={draw} />
        {/* Twice the size, so it is sharp on a phone */}
        <canvas ref={canvas} width={video.width * 2} height={video.height * 2} />
        <svg viewBox={`0 0 ${video.width} ${video.height}`} role="img" aria-label={t("videoTapPlate")}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            setPlace({
              x: ((event.clientX - box.left) / box.width) * video.width,
              y: ((event.clientY - box.top) / box.height) * video.height,
            })
            setShown(from)
          }}>
          {place && shown === from && (
            <>
              <circle className="video-plate" cx={place.x} cy={place.y} r={radius} />
              <circle className="video-middle" cx={place.x} cy={place.y} r="4" />
            </>
          )}
        </svg>
      </div>

      {place && (
        <label className="video-slider">
          {t("videoCircleSize")}
          <input type="range" min={SIZE.min} max={SIZE.max} step="0.5" value={size}
            onChange={(event) => { setSize(Number(event.target.value)); setShown(from) }} />
        </label>
      )}
      {/* Most videos need no cutting, so it is folded away. A long one has to be cut, so there it is open */}
      <details className="video-trim" open={video.duration > MAX_SECONDS || undefined}>
        <summary>{t("videoTrim")}</summary>
        <label className="video-slider">
          <span>{t("videoFrom")} <bdi>{clock(from)}</bdi></span>
          <input type="range" min="0" max={video.duration} step="0.1" value={from}
            onChange={(event) => {
              const value = Number(event.target.value)
              setFrom(value)
              setShown(value)
              // The circle belonged to the old first picture
              setPlace(null)
            }} />
        </label>
        <label className="video-slider">
          <span>{t("videoTo")} <bdi>{clock(to)}</bdi></span>
          <input type="range" min="0" max={video.duration} step="0.1" value={to}
            onChange={(event) => { setTo(Number(event.target.value)); setShown(Number(event.target.value)) }} />
        </label>
      </details>

      {(length < 1 || length > MAX_SECONDS) && <p className="form-hint">{t("videoLength")}</p>}
      <button type="button" className="primary-button" disabled={!place || length < 1 || length > MAX_SECONDS}
        onClick={() => place && onDone({ from, to, plate: { ...place, r: radius } })}>
        {t("videoCount")}
      </button>
    </>
  )
}

export default MarkPlate
