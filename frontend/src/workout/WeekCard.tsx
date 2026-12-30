import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { WorkoutDay } from '../history/WeekStrip'
import Forward from '../shared/Forward'
import { calendarDaysAgo, dayKey } from '../shared/time'
import Trophy from '../shared/Trophy'
import type { Summary, WorkoutSet } from '../shared/types'

type WeekCardProps = {
  weekWorkouts: WorkoutDay[]
  // null until the server answers
  summary: Summary | null
  // The latest record of all time, or null if none was broken yet
  record: WorkoutSet | null
  // The record's exercise, in the current language
  recordName: string
}

// "This week" on the first screen: three numbers and the last record. A tap opens the summary
function WeekCard({ weekWorkouts, summary, record, recordName }: WeekCardProps) {
  const { t } = useTranslation()
  // The time is read once, when the card appears, so every redraw gives the same answer
  const [now] = useState(() => Date.now())
  // Known right away, because the week strip already asked for these workouts
  const days = new Set(weekWorkouts.map((workout) => dayKey(workout.started_at))).size
  const sets = summary?.exercises.reduce((total, one) => total + one.sets, 0)
  const records = summary?.records.length
  const daysAgo = record ? calendarDaysAgo(record.created_at, now) : 0

  return (
    <Link className="week-card" to="/summary">
      <span className="week-card-title">{t("thisWeek")}<Forward /></span>
      <span className="week-card-numbers">
        <span className="days"><b>{days}</b> {t("trainingDays", { count: days })}</span>
        {/* A dash until the number arrives, so nothing on the card moves */}
        <span><b>{sets ?? "–"}</b> {t("summarySets", { count: sets ?? 0 })}</span>
        <span className="records"><b>{records ?? "–"}</b> {t("summaryRecords", { count: records ?? 0 })}</span>
      </span>
      {record && (
        <span className="week-card-record">
          <Trophy />
          <span className="record-tile-meta">
            {recordName} · {daysAgo === 0 ? t("today") : t("daysAgo", { count: daysAgo })}
          </span>
          <b className="record-tile-number">
            {record.weight_kg === 0
              ? t("bodyweightDetails", { count: record.reps })
              : t("setDetails", { weight: record.weight_kg, count: record.reps })}
          </b>
        </span>
      )}
    </Link>
  )
}

export default WeekCard
