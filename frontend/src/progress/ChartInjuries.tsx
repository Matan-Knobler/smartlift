import { useTranslation } from 'react-i18next'
import type { ProgressInjury } from '../shared/types'
import Plaster from './Plaster'
import useInjuryName from './useInjuryName'

// One mark on the graph: where it stands, in percent of the drawing, and the injuries it stands for
export type InjuryMark = {
  key: number
  left: number
  top: number
  // There is room for the words. Otherwise only the plaster is shown
  wide: boolean
  injuries: ProgressInjury[]
}

type Props = {
  marks: InjuryMark[]
  open: number | null
  onOpen: (key: number | null) => void
}

// The marks over the drawing, and the bubble of the one that was touched. They are real buttons and
// text, so they can be reached by a screen reader and don't shrink with the drawing
function ChartInjuries({ marks, open, onOpen }: Props) {
  const { t, i18n } = useTranslation()
  const injuryName = useInjuryName()
  const date = (when: string) => {
    const day = new Date(when)
    const year = day.getFullYear() === new Date().getFullYear() ? undefined : "2-digit"
    return day.toLocaleDateString(i18n.language, { day: "numeric", month: "short", year })
  }
  const touched = marks.find((mark) => mark.key === open)

  return (
    <>
      {marks.map((mark) => (
        <button key={mark.key} type="button" className="chart-injury" style={{ left: `${mark.left}%`, top: `${mark.top}%` }}
          aria-label={injuryName(mark.injuries)} aria-expanded={mark.key === open}
          onClick={() => onOpen(mark.key === open ? null : mark.key)}>
          <span dir={i18n.dir()}>
            <Plaster />
            {mark.wide && injuryName(mark.injuries)}
          </span>
        </button>
      ))}
      {touched && (
        // Below the mark in the upper half and above it in the lower, and never past the sides
        <div className={touched.top < 50 ? "chart-bubble" : "chart-bubble chart-bubble-above"} role="status" dir={i18n.dir()}
          style={{ left: `${Math.min(Math.max(touched.left, 30), 70)}%`, top: `${touched.top}%` }}>
          {touched.injuries.map((injury) => (
            <p key={injury.area + injury.started_at}>
              <b>{injuryName([injury])}</b>
              {injury.resolved_at === null
                ? t("chartInjurySince", { from: date(injury.started_at) })
                : t("chartInjuryPeriod", { from: date(injury.started_at), to: date(injury.resolved_at) })}
            </p>
          ))}
        </div>
      )}
    </>
  )
}

export default ChartInjuries
