import { useTranslation } from 'react-i18next'
import { pickDates, toDateValue, type Preset, type Range } from './chartScale'

type Props = {
  presets: Preset[]
  // The button that is lit. null after a period that none of them stands for
  preset: Preset | null
  range: Range
  firstWorkout: number
  now: number
  onPreset: (preset: Preset) => void
  onDates: (range: Range) => void
}

// The buttons that choose what period the graph shows, and the two date fields of "dates"
function ChartPeriods({ presets, preset, range, firstWorkout, now, onPreset, onDates }: Props) {
  const { t } = useTranslation()
  const labels: Record<Preset, string> = {
    month: t("periodMonth"), quarter: t("periodQuarter"), year: t("periodYear"), all: t("periodAll"), dates: t("periodDates"),
  }

  return (
    <>
      <div className="chart-periods" role="group" aria-label={t("periodLabel")}>
        {presets.map((option) => (
          <button key={option} type="button" aria-pressed={option === preset} onClick={() => onPreset(option)}>
            {labels[option]}
          </button>
        ))}
      </div>
      {preset === "dates" && (
        <div className="chart-dates">
          {(["from", "to"] as const).map((field) => (
            <label key={field}>
              {t(field === "from" ? "periodFrom" : "periodTo")}
              <input type="date" value={toDateValue(range[field])} min={toDateValue(firstWorkout)} max={toDateValue(now)}
                // Empty while the phone's picker is being cleared
                onChange={(event) => event.target.value && onDates(pickDates(range, field, event.target.value))} />
            </label>
          ))}
        </div>
      )}
    </>
  )
}

export default ChartPeriods
