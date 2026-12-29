import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { calendarDaysAgo } from '../shared/time'

type RecordSet = {
  weight_kg: number
  reps: number
  created_at: string
}

type RecordTileProps = {
  // The latest record, or null if none was broken yet
  record: RecordSet | null
  // The record's exercise, in the current language
  name: string
}

// The orange tile: the last record broken, in which exercise, and how long ago
function RecordTile({ record, name }: RecordTileProps) {
  const { t } = useTranslation()
  // The time is read once, when the tile appears. A component must draw the same way every time,
  // and Date.now() during drawing would give a different answer on each redraw
  const [now] = useState(() => Date.now())
  if (record === null) {
    return null
  }
  const days = calendarDaysAgo(record.created_at, now)

  return (
    <section className="record-tile">
      <span className="record-tile-label">{t("lastRecord")}</span>
      <span className="record-tile-number">
        {record.weight_kg === 0 ? record.reps : record.weight_kg}{" "}
        <small>{record.weight_kg === 0 ? t("repsShort") : t("kg")}</small>
      </span>
      <span className="record-tile-meta">
        {name} · {days === 0 ? t("today") : t("daysAgo", { count: days })}
      </span>
    </section>
  )
}

export default RecordTile
