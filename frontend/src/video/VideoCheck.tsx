import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { problemKey } from '../shared/problem'
import type { WorkoutSet } from '../shared/types'
import { analyse, type Analysis } from './analyse'
import MarkPlate, { type Marked } from './MarkPlate'
import { openVideo, type Video } from './readVideo'
import VideoResult from './VideoResult'
import '../shared/join.css'
import './video.css'

type Props = {
  set: WorkoutSet
  name: string
  // Corrects the reps of the set. Done when the server saved it
  onUpdate: (reps: number) => Promise<void>
  onClose: () => void
}

type Step =
  | { at: "pick"; problem?: string }
  | { at: "mark" }
  | { at: "working"; part: number }
  | { at: "failed" }
  | { at: "result"; result: Analysis }

// Counts the reps of one set from a video of it, on the phone. The video is never sent or saved
function VideoCheck({ set, name, onUpdate, onClose }: Props) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [step, setStep] = useState<Step>({ at: "pick" })
  const [chosen, setChosen] = useState<{ video: Video; url: string } | null>(null)
  const [marked, setMarked] = useState<Marked | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const work = useRef<AbortController | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
    title.current?.focus()
    // Closing in the middle stops the work
    return () => work.current?.abort()
  }, [])

  // Every step starts from the top of the window
  useEffect(() => { dialog.current?.scrollTo(0, 0) }, [step.at])

  // The memory of the video is given back when another one is chosen, and when the window closes
  const url = chosen?.url
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // So the same file can be chosen again
    event.target.value = ""
    if (!file) return
    openVideo(file)
      .then((video) => {
        setChosen({ video, url: URL.createObjectURL(file) })
        setMarked(null)
        setStep({ at: "mark" })
      })
      .catch((caught) => {
        // The reason is only for whoever fixes it
        console.warn(caught)
        setStep({ at: "pick", problem: "videoCannotOpen" })
      })
  }

  async function count(video: Video, next: Marked) {
    setMarked(next)
    setStep({ at: "working", part: 0 })
    const controller = new AbortController()
    work.current = controller
    // A screen that turns off would stop the work in the middle
    const awake = await navigator.wakeLock?.request("screen").catch(() => undefined)
    try {
      const result = await analyse(video, next.from, next.to, next.plate, controller.signal,
        (part) => setStep({ at: "working", part }))
      setStep(result ? { at: "result", result } : { at: "failed" })
    } catch (caught) {
      if (controller.signal.aborted) return
      console.warn(caught)
      setStep({ at: "pick", problem: "videoFailed" })
    } finally {
      awake?.release().catch(() => {})
    }
  }

  function update(reps: number) {
    setSaving(true)
    setProblem(null)
    onUpdate(reps)
      .then(onClose)
      .catch((caught: Error) => {
        setProblem(problemKey(caught, "setEditError"))
        setSaving(false)
      })
  }

  const found = step.at === "result" ? step.result.reps.length : null

  return (
    <dialog ref={dialog} className="confirm-dialog video-check" aria-label={t("videoTitle")} onClose={onClose}>
      <div className="confirm-body">
        <header className="video-head">
          <div>
            <h2 ref={title} tabIndex={-1}>{t("videoTitle")}</h2>
            <p><bdi>{name}</bdi></p>
          </div>
          <button type="button" className="video-close" aria-label={t("videoClose")} onClick={onClose}>×</button>
        </header>

        {step.at === "pick" && (
          <>
            {step.problem && <p className="error" role="alert">{t(step.problem)}</p>}
            <p>{t("videoHow")}</p>
            <label className="primary-button video-pick">
              {t("videoPick")}
              <input type="file" accept="video/*" onChange={pick} />
            </label>
            <p className="video-private">{t("videoStays")}</p>
          </>
        )}

        {step.at === "mark" && chosen && (
          <MarkPlate video={chosen.video} url={chosen.url} before={marked} onDone={(next) => count(chosen.video, next)} />
        )}

        {step.at === "working" && (
          <>
            <p role="status">{t("videoWorking")}</p>
            <progress value={step.part} max="1" />
            <p className="video-private">{t("videoStays")}</p>
          </>
        )}

        {step.at === "failed" && (
          <>
            <p role="alert">{t("videoNoAnswer")}</p>
            <button type="button" className="primary-button" onClick={() => setStep({ at: "mark" })}>{t("videoAgain")}</button>
          </>
        )}

        {step.at === "result" && chosen && marked && (
          <>
            <VideoResult url={chosen.url} width={chosen.video.width} height={chosen.video.height}
              plate={marked.plate} result={step.result} />
            {problem !== null && <p className="error" role="alert">{t(problem)}</p>}
            {found === set.reps
              ? <p className="video-same">✓ {t("videoSame")}</p>
              : (
                <button type="button" className="primary-button" disabled={saving} onClick={() => update(found!)}>
                  {t("videoUpdate", { count: found! })}
                </button>
              )}
            <button type="button" className="video-wrong" onClick={() => setStep({ at: "mark" })}>{t("videoWrong")}</button>
          </>
        )}
      </div>
    </dialog>
  )
}

export default VideoCheck
