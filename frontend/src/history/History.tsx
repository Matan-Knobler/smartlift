import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import type { TraineeWorkout } from '../shared/types'
import BackLink from '../shared/BackLink'
import WeekList from './WeekList'

// The list starts with this many days, and grows by as many each time the user asks
const STEP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

type HistoryProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Goes up after each delete on the server, which can finish after this screen was already read
  version: number
}

// The user's own past workouts, by week and day
function History({ request, version }: HistoryProps) {
  const { t } = useTranslation()
  // Back to the summary when it was opened from there, otherwise to the progress screen
  const { state } = useLocation()
  const fromSummary = state?.backTo === "/summary"
  const [days, setDays] = useState(STEP_DAYS)
  // Remembers how many days it was asked for, so "show more" can wait for its own answer
  const [loaded, setLoaded] = useState<{ days: number; workouts: TraineeWorkout[] } | null>(null)
  const [failed, setFailed] = useState(false)

  // The older of two answers may arrive last, so only the newest read is used
  const newestRead = useRef(0)

  const load = useCallback(() => {
    const read = ++newestRead.current
    const since = new Date(Date.now() - days * DAY_MS).toISOString()
    request(`/workouts/history?since=${encodeURIComponent(since)}`)
      .then((response) => response.json())
      .then((workouts: TraineeWorkout[]) => { if (read === newestRead.current) setLoaded({ days, workouts }) })
      .catch(() => { if (read === newestRead.current) setFailed(true) })
  }, [request, days])

  useEffect(load, [load, version])

  return (
    <section className="trainee-screen">
      <BackLink to={fromSummary ? "/summary" : "/progress"} label={t(fromSummary ? "summaryTitle" : "tabProgress")} />
      <h1>{t("navHistory")}</h1>
      {/* A read after a delete that fails keeps the list that is already on the screen */}
      {failed && loaded?.days !== days ? (
        <>
          <p className="error" role="alert">{t("historyLoadError")}</p>
          <button className="primary-button" onClick={() => { setFailed(false); load() }}>{t("retry")}</button>
        </>
      ) : loaded === null ? (
        <p className="status">{t("loading")}</p>
      ) : (
        <>
          {loaded.workouts.length === 0 && <p className="status">{t("noWorkoutsYet")}</p>}
          <WeekList workouts={loaded.workouts} dayLink={(key) => `/history/${key}`} />
          <p className="status">{t("workoutsRange", { count: loaded.days })}</p>
          <button className="more-button" disabled={loaded.days !== days} onClick={() => setDays(days + STEP_DAYS)}>
            {t("showMoreDays", { days: STEP_DAYS })}
          </button>
        </>
      )}
    </section>
  )
}

export default History
