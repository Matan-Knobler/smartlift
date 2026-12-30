import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { AREAS, inArea } from '../exercises/areas'
import BackLink from '../shared/BackLink'
import { describeSet } from '../shared/describeSet'
import Forward from '../shared/Forward'
import { dayKey, thisWeek } from '../shared/time'
import Trophy from '../shared/Trophy'
import type { Exercise, Summary as SummaryData } from '../shared/types'
import { readSummary } from './useSummary'
import './summary.css'

type Period = "week" | "month"

type SummaryProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  exerciseName: (id: number) => string
  version: number
}

// Records shown before "show all"
const FIRST_RECORDS = 3

// The first day of the current week or month, and of the one before it
function periodStarts(period: Period) {
  if (period === "week") {
    const current = thisWeek()[0]
    const previous = new Date(current)
    previous.setDate(current.getDate() - 7)
    return { current, previous }
  }
  const today = new Date()
  return {
    current: new Date(today.getFullYear(), today.getMonth(), 1),
    previous: new Date(today.getFullYear(), today.getMonth() - 1, 1),
  }
}

// What was done this week or month. An empty period shows the one before it, and says so
function Summary({ request, exercises, exerciseName, version }: SummaryProps) {
  const { t, i18n } = useTranslation()
  const { state } = useLocation()
  const [period, setPeriod] = useState<Period>("week")
  const [showAll, setShowAll] = useState(false)
  // Remembers which period the answer is for, so a week is never shown under "month"
  const [loaded, setLoaded] = useState<{ period: Period; old: boolean; data: SummaryData; from: Date; to: Date } | null>(null)
  const [failed, setFailed] = useState(false)
  // Goes up on "try again", which runs the read once more
  const [attempt, setAttempt] = useState(0)

  const read = useCallback(async () => {
    const { current, previous } = periodStarts(period)
    const data = await readSummary(request, current)
    if (data.starts.length > 0) return { period, old: false, data, from: current, to: new Date() }
    // Only an empty period costs a second request
    const before = await readSummary(request, previous, current)
    return { period, old: true, data: before, from: previous, to: new Date(current.getTime() - 1) }
  }, [request, period])

  useEffect(() => {
    let newest = true
    read()
      .then((answer) => { if (newest) { setLoaded(answer); setFailed(false) } })
      .catch(() => { if (newest) setFailed(true) })
    return () => { newest = false }
  }, [read, version, attempt])

  const date = (day: Date) => day.toLocaleDateString(i18n.language, { day: "numeric", month: "numeric" })
  // Where the user came from: the first screen or the progress screen
  const backTo: string = state?.backTo ?? "/"
  const shown = loaded?.period === period ? loaded : null
  const data = shown?.data

  const sets = data?.exercises.reduce((total, one) => total + one.sets, 0) ?? 0
  const days = new Set(data?.starts.map(dayKey)).size
  // Sets per body area, by the main muscle only. Stretching and cardio have areas of their own,
  // so the lines always add up to the number of sets
  const areas = AREAS.map((area) => ({
    key: area.key,
    sets: (data?.exercises ?? [])
      .filter((one) => {
        const exercise = exercises.find((item) => item.id === one.exercise_id)
        return exercise !== undefined && inArea(exercise, area)
      })
      .reduce((total, one) => total + one.sets, 0),
  })).filter((area) => area.sets > 0).sort((a, b) => b.sets - a.sets)

  const records = data?.records ?? []
  const title = period === "week"
    ? t(shown?.old ? "lastWeek" : "thisWeek")
    : t(shown?.old ? "lastMonth" : "thisMonth")

  return (
    <section className="trainee-screen summary-screen">
      <BackLink to={backTo} label={t(backTo === "/progress" ? "tabProgress" : "tabWorkout")} />
      <h1>{t("summaryTitle")}</h1>
      <div className="summary-periods" role="group" aria-label={t("periodLabel")}>
        {(["week", "month"] as const).map((option) => (
          <button key={option} type="button" aria-pressed={option === period}
            onClick={() => { setPeriod(option); setShowAll(false); setFailed(false) }}>
            {t(option === "week" ? "summaryWeek" : "periodMonth")}
          </button>
        ))}
      </div>

      {failed ? (
        <>
          <p className="error" role="alert">{t("summaryLoadError")}</p>
          <button className="primary-button" onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>{t("retry")}</button>
        </>
      ) : !shown || !data ? (
        <p className="status">{t("loading")}</p>
      ) : data.starts.length === 0 ? (
        <p className="status">{t("summaryEmpty")}</p>
      ) : (
        <div className="summary-card">
          <h2>{title}<span>{date(shown.from)} – {date(shown.to)}</span></h2>
          <ul className="summary-numbers">
            <li className="days"><b>{days}</b>{t("trainingDays", { count: days })}</li>
            <li><b>{sets}</b>{t("summarySets", { count: sets })}</li>
            <li className="records"><b>{records.length}</b>{t("summaryRecords", { count: records.length })}</li>
          </ul>
          {records.length > 0 && (
            <ul className="summary-records">
              {records.slice(0, showAll ? records.length : FIRST_RECORDS).map((record) => (
                <li key={record.exercise_id}>
                  <Trophy />
                  <span>{exerciseName(record.exercise_id)}</span>
                  <b>{describeSet(t, record.weight_kg, record.reps)}</b>
                </li>
              ))}
            </ul>
          )}
          {!showAll && records.length > FIRST_RECORDS && (
            <button type="button" className="more-button" onClick={() => setShowAll(true)}>{t("summaryShowAll")}</button>
          )}
          {/* The browser opens and closes a <details> by itself, so it needs no state */}
          {areas.length > 0 && (
            <details className="summary-areas">
              <summary>{t("summaryAreas")}</summary>
              <ul>
                {areas.map((area) => (
                  <li key={area.key}>
                    <span>{t(`area_${area.key}`)}</span>
                    {/* The biggest area is a full bar; the rest are measured against it */}
                    <i aria-hidden="true"><i style={{ width: `${(area.sets / areas[0].sets) * 100}%` }} /></i>
                    <b>{area.sets}</b>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      <Link className="summary-all" to="/history" state={{ backTo: "/summary" }}>{t("allWorkouts")}<Forward /></Link>
    </section>
  )
}

export default Summary
