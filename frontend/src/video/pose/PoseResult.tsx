// What the video of a set showed: which reps to fix, what it looked like, why and how
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AnalysisContext } from '../../shared/types'
import type { Video } from '../readVideo'
import { bodyBox, cutHeight, type Look } from './draw'
import Replay from './Replay'
import type { Fault, Report } from './report'
import type { Marks, Mark } from './reps'
import Shot from './Shot'

type Props = {
  url: string
  video: Video
  times: number[]
  marks: Marks
  report: Report
  setId: number
  // The other sets of the exercise in this workout, and last time. null while it isn't known
  context: AnalysisContext | null
}

type Status = "good" | "fix" | "seen" | "none"

function statusOf(reps: string[][] | null, checked: boolean): Status {
  if (!reps) return "none"
  if (reps.some((faults) => faults.length)) return "fix"
  return checked ? "good" : "seen"
}

// The picture that is nearest to the wanted one and has a body in it
function withBody(marks: Marks, i: number): number {
  for (let off = 0; off < marks.length; off++) {
    if (marks[i - off]) return i - off
    if (marks[i + off]) return i + off
  }
  return i
}

function PoseResult({ url, video, times, marks, report, setId, context }: Props) {
  const { t } = useTranslation()
  const { reps, checked } = report
  const firstBad = reps.findIndex((rep) => rep.faults.length)
  const [chosen, setChosen] = useState(Math.max(firstBad, 0))
  const [replay, setReplay] = useState(false)

  const rep = reps[chosen]
  const fault: Fault | null = rep.faults[0] ?? null
  const badCount = reps.filter((one) => one.faults.length).length
  // The reps with the same mistake as the chosen one
  const same = fault ? reps.flatMap((one, i) => (one.faults.includes(fault) ? [i + 1] : [])) : []
  const goodIndex = reps.findIndex((one) => !one.faults.length)

  const picture = withBody(marks, (fault && rep.at[fault]) ?? rep.far)
  // The same moment in a good rep, to compare with
  const other = fault && goodIndex >= 0 ? withBody(marks, reps[goodIndex].far) : null
  const aspect = other === null ? 320 / 300 : 320 / 520
  const boxHeight = cutHeight([picture, other].flatMap((i) => (i === null ? [] : [bodyBox(marks[i] as Mark[], video.width, video.height)])), aspect)
  // The same object while nothing changes, so the pictures aren't read again on every render
  const looks = useMemo(() => ({
    mine: { tone: fault ? "bad" : checked ? "good" : "plain", fault, arm: report.arm } as Look,
    good: { tone: "good", fault, arm: report.arm } as Look,
  }), [fault, checked, report.arm])

  const sets = context?.sets ?? []
  const found = reps.map((one) => one.faults)
  const previous = context?.previous ?? []
  const again = rep.faults.some((one) => previous.includes(one))
  const fixed = checked && previous.filter((one) => !found.some((faults) => faults.includes(one as Fault)))

  return (
    <div className="pose">
      {sets.length > 1 && (
        <ol className="pose-sets">
          {sets.map((one, i) => {
            const status = one.set_id === setId ? statusOf(found, checked) : statusOf(one.reps, one.checked)
            return (
              <li key={one.set_id} className={`${status}${one.set_id === setId ? " current" : ""}`}>
                <span>{t("setNumber", { number: i + 1 })}</span>
                <b>{t(`poseSet_${status}`)}</b>
              </li>
            )
          })}
        </ol>
      )}

      {badCount === 0 && checked ? (
        <div className="pose-ok" role="status">
          <b>{t("poseAllGood", { count: reps.length })}</b>
          <p>{t("poseAllGoodMore")}</p>
        </div>
      ) : (
        <div role="status">
          <h3 className="pose-title">
            {fault ? `${t("poseInReps", { count: same.length, reps: same.join(", ") })}: ${t(`poseTitle_${fault}`)}`
              : t("videoReps", { count: reps.length })}
          </h3>
          <p className="pose-sub">
            {!checked && <>{t("poseNotChecked")} </>}
            {badCount > 0 && checked && t("poseGoodOf", { good: reps.length - badCount, count: reps.length })}
          </p>
        </div>
      )}

      <div className="pose-dots" role="group" aria-label={t("poseReps")}>
        {reps.map((one, i) => (
          <button key={one.start} type="button" aria-pressed={i === chosen}
            className={one.faults.length ? "fix" : checked ? "good" : "seen"}
            aria-label={`${t("videoRepNow", { rep: i + 1 })}: ${one.faults.length ? t(`poseTitle_${one.faults[0]}`) : t(checked ? "videoGood" : "poseCounted")}`}
            onClick={() => setChosen(i)}>
            {i + 1}
          </button>
        ))}
      </div>

      {replay ? (
        <Replay url={url} video={video} times={times} marks={marks} start={rep.start} end={rep.end} look={looks.mine} />
      ) : (
        <div className={other === null ? "pose-shots one" : "pose-shots"}>
          <figure className={fault ? "fix" : checked ? "good" : "seen"}>
            <Shot video={video} time={times[picture]} marks={marks[picture]!} boxHeight={boxHeight} look={looks.mine}
              wide={other === null} label={t("videoRepNow", { rep: chosen + 1 })} />
            <figcaption>{t("videoRepNow", { rep: chosen + 1 })}</figcaption>
          </figure>
          {other !== null && (
            <figure className="good">
              <Shot video={video} time={times[other]} marks={marks[other]!} boxHeight={boxHeight} look={looks.good}
                label={t("poseYourGood", { rep: goodIndex + 1 })} />
              <figcaption>{t("poseYourGood", { rep: goodIndex + 1 })}</figcaption>
            </figure>
          )}
        </div>
      )}

      {fault && (
        <dl className="pose-why">
          {rep.faults.map((one) => (
            <div key={one}>
              {rep.faults.length > 1 && <h4>{t(`poseTitle_${one}`)}</h4>}
              <div><dt>{t("poseWhy")}</dt><dd>{t(`poseWhy_${one}`)}</dd></div>
              <div><dt>{t("poseHow")}</dt><dd><b>{t(`poseHow_${one}`)}</b></dd></div>
            </div>
          ))}
        </dl>
      )}
      {again && <p className="pose-again">{t("poseAgain")}</p>}
      {fixed && fixed.length > 0 && (
        <p className="pose-fixed">✓ {t("poseFixed", { what: fixed.map((one) => t(`poseShort_${one}`)).join(", ") })}</p>
      )}
      {report.tired && <p className="pose-sub">{t("videoWhyTired")}</p>}

      <button type="button" className="primary-button" aria-pressed={replay} onClick={() => setReplay(!replay)}>
        {replay ? t("poseBack") : `▶ ${t("poseShow", { rep: chosen + 1 })}`}
      </button>
      <p className="video-private">{t("poseFirstFeedback")}</p>
    </div>
  )
}

export default PoseResult
