import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import BackLink from './BackLink'
import type { TraineeWorkout } from './types'
import WeekList from './WeekList'

// The list starts with this many days, and grows by as many each time the user asks
const STEP_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

type HistoryProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // Where the back button leads: the workout screen
  backTo: string
}

// The user's own past workouts, by week and day
function History({ request, backTo }: HistoryProps) {
  const { t } = useTranslation()
  const [days, setDays] = useState(STEP_DAYS)
  // Remembers how many days it was asked for, so "show more" can wait for its own answer
  const [loaded, setLoaded] = useState<{ days: number; workouts: TraineeWorkout[] } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    const since = new Date(Date.now() - days * DAY_MS).toISOString()
    request(`/workouts/history?since=${encodeURIComponent(since)}`)
      .then((response) => response.json())
      .then((workouts: TraineeWorkout[]) => setLoaded({ days, workouts }))
      .catch(() => setFailed(true))
  }, [request, days])

  useEffect(load, [load])

  return (
    <section className="trainee-screen">
      <BackLink to={backTo} />
      <h1>{t("navHistory")}</h1>
      {failed ? (
        <>
          <p className="error" role="alert">{t("historyLoadError")}</p>
          <button className="primary-button" onClick={() => { setFailed(false); load() }}>{t("retry")}</button>
        </>
      ) : loaded === null ? (
        <p className="status">{t("loading")}</p>
      ) : (
        <>
          {loaded.workouts.length === 0 ? (
            <p className="empty-state">{t("noWorkoutsYet")}</p>
          ) : (
            <>
              <WeekList workouts={loaded.workouts} dayLink={(key) => `/history/${key}`} />
              <p className="status">{t("workoutsRange", { count: loaded.days })}</p>
              <button className="primary-button" disabled={loaded.days !== days} onClick={() => setDays(days + STEP_DAYS)}>
                {t("showMoreDays", { days: STEP_DAYS })}
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}

export default History
