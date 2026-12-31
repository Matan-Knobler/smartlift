import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { problemKey } from '../shared/problem'
import type { AnalysisContext, Exercise, WorkoutSet } from '../shared/types'
import { analyse, type Analysis } from './analyse'
import { hasPlates } from './hasPlates'
import MarkPlate, { type Marked } from './MarkPlate'
import { familyOf } from './pose/family'
import PoseResult from './pose/PoseResult'
import { readPose } from './pose/read'
import { buildReport, type Report } from './pose/report'
import type { Marks } from './pose/reps'
import { openVideo, type Video } from './readVideo'
import VideoResult from './VideoResult'
import '../shared/join.css'
import './video.css'

type Props = {
  set: WorkoutSet
  exercise: Exercise
  name: string
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Corrects the reps of the set. Done when the server saved it
  onUpdate: (reps: number) => Promise<void>
  onClose: () => void
}

type Step =
  | { at: "pick"; problem?: string }
  | { at: "body"; loaded: boolean; part: number }
  | { at: "pose"; report: Report; times: number[]; marks: Marks }
  | { at: "mark"; noBody?: boolean }
  | { at: "working"; part: number }
  | { at: "failed" }
  | { at: "result"; result: Analysis }

// The longest video that the body is looked for in, in seconds
const LONGEST_VIDEO = 90

// Looks at a video of one set, on the phone. The video is never sent or saved: only what was found in
// each rep. First the body is followed. When that doesn't work and there is a bar, the plate is
function VideoCheck({ set, exercise, name, request, onUpdate, onClose }: Props) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [step, setStep] = useState<Step>({ at: "pick" })
  const [chosen, setChosen] = useState<{ video: Video; url: string } | null>(null)
  const [marked, setMarked] = useState<Marked | null>(null)
  const [context, setContext] = useState<AnalysisContext | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [notSaved, setNotSaved] = useState(false)
  const work = useRef<AbortController | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
    title.current?.focus()
    // Closing in the middle stops the work
    return () => work.current?.abort()
  }, [])

  // What was found before. Without it the screen still works, only without the history
  useEffect(() => {
    let gone = false
    request(`/sets/${set.id}/analysis`)
      .then((response) => response.json())
      .then((found: AnalysisContext) => { if (!gone) setContext(found) })
      .catch((caught) => console.warn(caught))
    return () => { gone = true }
    // Only when the window opens. "request" is a new function on every render of the app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id])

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
        setNotSaved(false)
        followBody(video)
      })
      .catch((caught) => {
        // The reason is only for whoever fixes it
        console.warn(caught)
        setStep({ at: "pick", problem: "videoCannotOpen" })
      })
  }

  function save(report: Report) {
    request(`/sets/${set.id}/analysis`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reps: report.reps.map((rep) => rep.faults), checked: report.checked }),
    }).catch((caught) => {
      console.warn(caught)
      setNotSaved(true)
    })
  }

  // Runs "job" with the screen kept on, because a screen that turns off would stop it in the middle
  async function keepAwake(job: (signal: AbortSignal) => Promise<void>) {
    work.current?.abort()
    const controller = new AbortController()
    work.current = controller
    const awake = await navigator.wakeLock?.request("screen").catch(() => undefined)
    try {
      await job(controller.signal)
    } finally {
      awake?.release().catch(() => {})
    }
  }

  // Where to go when the body gave no answer
  function noBody() {
    setStep(hasPlates(exercise) ? { at: "mark", noBody: true } : { at: "pick", problem: "poseNoAnswer" })
  }

  function followBody(video: Video) {
    if (video.duration > LONGEST_VIDEO) return noBody()
    keepAwake(async (signal) => {
      setStep({ at: "body", loaded: false, part: 0 })
      try {
        const { times, marks } = await readPose(video, signal,
          () => setStep({ at: "body", loaded: true, part: 0 }),
          (part) => setStep({ at: "body", loaded: true, part }))
        const report = buildReport(times, marks, video.width, video.height, familyOf(exercise))
        if (signal.aborted) return
        if (!report) return noBody()
        setStep({ at: "pose", report, times, marks })
        save(report)
      } catch (caught) {
        if (signal.aborted) return
        console.warn(caught)
        noBody()
      }
    })
  }

  function count(video: Video, next: Marked) {
    setMarked(next)
    keepAwake(async (signal) => {
      setStep({ at: "working", part: 0 })
      try {
        const result = await analyse(video, next.from, next.to, next.plate, signal,
          (part) => setStep({ at: "working", part }))
        setStep(result ? { at: "result", result } : { at: "failed" })
      } catch (caught) {
        if (signal.aborted) return
        console.warn(caught)
        setStep({ at: "pick", problem: "videoFailed" })
      }
    })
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

  const found = step.at === "result" ? step.result.reps.length : step.at === "pose" ? step.report.reps.length : null

  // Offering to correct the set, or saying that it already matches
  // After following the weight, correcting the set is the main thing to do. After the body analysis it is second to the technique
  const correct = found !== null && (
    <>
      {problem !== null && <p className="error" role="alert">{t(problem)}</p>}
      {found === set.reps
        ? <p className="video-same">✓ {t("videoSame")}</p>
        : (
          <button type="button" className={step.at === "result" ? "primary-button" : "video-update"} disabled={saving} onClick={() => update(found)}>
            {t("videoUpdate", { count: found })}
          </button>
        )}
      <button type="button" className="video-wrong"
        onClick={() => setStep(hasPlates(exercise) ? { at: "mark" } : { at: "pick" })}>{t("videoWrong")}</button>
    </>
  )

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
            {context !== null && context.previous.length > 0 && (
              <div className="video-previous">
                <b>{t("posePrevious")}</b>
                <ul>{context.previous.map((fault) => <li key={fault}>{t(`poseHow_${fault}`)}</li>)}</ul>
              </div>
            )}
            <p>{t("videoHow")}</p>
            <label className="primary-button video-pick">
              {t("videoPick")}
              <input type="file" accept="video/*" onChange={pick} />
            </label>
            <p className="video-private">{t("videoStays")}</p>
          </>
        )}

        {step.at === "body" && (
          <>
            <p role="status">{t(step.loaded ? "poseWorking" : "poseLoading")}</p>
            <progress value={step.loaded ? step.part : undefined} max="1" />
            <p className="video-private">{t("videoStays")}</p>
            {hasPlates(exercise) && (
              <button type="button" className="video-wrong"
                onClick={() => { work.current?.abort(); setStep({ at: "mark" }) }}>{t("poseUsePlate")}</button>
            )}
          </>
        )}

        {step.at === "pose" && chosen && (
          <>
            <PoseResult url={chosen.url} video={chosen.video} times={step.times} marks={step.marks} report={step.report}
              setId={set.id} context={context} />
            {notSaved && <p className="error" role="alert">{t("poseNotSaved")}</p>}
            {correct}
          </>
        )}

        {step.at === "mark" && chosen && (
          <>
            <MarkPlate video={chosen.video} url={chosen.url} before={marked}
              note={step.noBody ? t("poseNoBodyPlate") : undefined} onDone={(next) => count(chosen.video, next)} />
          </>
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
            {correct}
          </>
        )}
      </div>
    </dialog>
  )
}

export default VideoCheck
