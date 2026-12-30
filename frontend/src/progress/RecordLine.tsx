import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import type { ProgressPoint } from '../shared/types'
import { weeksSince } from './chartScale'

type Props = {
  // The workout that was touched on the graph
  picked: ProgressPoint | undefined
  // The latest workout that broke a record, in the whole history
  record: ProgressPoint | undefined
  last: ProgressPoint
  now: number
  onClose: () => void
  onShow: (point: ProgressPoint) => void
}

// The line above the graph, always in the same place so it hides nothing. It tells about the touched
// workout, and when none is touched about the last record, or the last workout before there is one
function RecordLine({ picked, record, last, now, onClose, onShow }: Props) {
  const { t, i18n } = useTranslation()
  const point = picked ?? record ?? last
  const day = new Date(point.when)
  const date = day.toLocaleDateString(i18n.language,
    { day: "numeric", month: "short", year: day.getFullYear() === new Date(now).getFullYear() ? undefined : "2-digit" })
  // At rest the set of the record itself is shown. A touched workout shows its best set, the one on the graph
  const set = !picked && point.record ? point.record : point
  const words = describeSet(t, set.weight_kg, set.reps)

  let title = date
  if (!picked && point.record) {
    const weeks = weeksSince(Date.parse(point.when), now)
    title = `${t("chartLastRecord")} · ${weeks === 0 ? t("chartThisWeek") : t("chartWeeksAgo", { count: weeks })}`
  } else if (!picked) {
    title = `${t("chartLastWorkout")} · ${date}`
  } else if (picked.record) {
    // The record is not always the best set. The same set is not written twice
    const same = picked.record.weight_kg === picked.weight_kg && picked.record.reps === picked.reps
    title = `${date} · ${same ? t("chartRecordThis") : t("chartRecordSet", { set: describeSet(t, picked.record.weight_kg, picked.record.reps) })}`
  }

  return (
    <button type="button" className="chart-pick" onClick={() => picked ? onClose() : onShow(point)}>
      <span className={point.record ? "chart-pick-dot chart-pick-record" : "chart-pick-dot"} />
      <span className="chart-pick-text" aria-live="polite">
        <small>{title}</small>
        <strong>{words}</strong>
      </span>
      <span className="chart-pick-sign" aria-hidden="true">{picked ? "×" : i18n.dir() === "rtl" ? "‹" : "›"}</span>
    </button>
  )
}

export default RecordLine
