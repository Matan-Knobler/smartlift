import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import AreaTag from './AreaTag'
import CoachCode from './CoachCode'
import Email from './Email'
import RequestsDialog from './RequestsDialog'
import WeekBar from './WeekBar'
import { thisWeek } from '../shared/time'
import { sortTrainees } from './trainees'
import type { CoachLink, User } from '../shared/types'
import './coach.css'

type CoachHomeProps = {
  code: string | null
  // Sends a request as the logged-in user. Fails when the server refuses or doesn't answer
  request: (path: string, options?: RequestInit) => Promise<Response>
  onUserChange: (user: User) => void
  // A demo has no code: nobody real can join it
  demo: boolean
}

// The coach's first screen: who to contact, and how everyone's last week looks
function CoachHome({ code, request, onUserChange, demo }: CoachHomeProps) {
  const { t, i18n } = useTranslation()
  // null until the first answer. The time is read together with the list,
  // so "days ago" is never counted from before the newest workout
  const [loaded, setLoaded] = useState<{ links: CoachLink[]; now: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [requestsOpen, setRequestsOpen] = useState(false)

  const load = useCallback(() => {
    return request("/coach-links")
      .then((response) => response.json())
      .then((links) => {
        setLoaded({ links, now: Date.now() })
        setError(null)
      })
      .catch(() => setError("coachLoadError"))
  }, [request])

  // When the screen opens, and again when the coach comes back to the tab
  useEffect(() => {
    load()
    const onVisible = () => { if (document.visibilityState === "visible") load() }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [load])

  // The request leaves the list at once. Loading again afterwards brings the new trainee's week,
  // or puts the request back if the server refused
  function answer(link: CoachLink, path: string, method: string) {
    setLoaded((current) => current && { ...current, links: current.links.filter((other) => other.id !== link.id) })
    request(path, { method })
      .then(load)
      // Loading clears the last error, so this one is shown after it
      .catch(() => load().then(() => setError("coachActionError")))
  }

  function replaceCode() {
    request("/coach-code", { method: "POST" })
      .then((response) => response.json())
      .then(onUserChange)
      .catch(() => setError("coachActionError"))
  }

  const errorMessage = error && (
    <p className="error coach-error" role="alert">
      {t(error)} <button className="text-button strong" onClick={load}>{t("retry")}</button>
    </p>
  )
  if (loaded === null) {
    return errorMessage ?? <p className="status">{t("loading")}</p>
  }

  const { links, now } = loaded
  const { requests, contacts, active } = sortTrainees(links, now)
  const shortDate = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric" })

  return (
    <div className="coach-home">
      {errorMessage}
      {requests.length > 0 && (
        <button className="requests-bar" onClick={() => setRequestsOpen(true)}>
          <b>{t("joinRequests", { count: requests.length })}</b>
          <span dir="ltr">{requests.map((link) => link.email.split("@")[0]).join(", ")}</span>
          <em>{t("show")}</em>
        </button>
      )}
      {/* Closes by itself after the last answer */}
      {requestsOpen && requests.length > 0 && (
        <RequestsDialog
          requests={requests}
          onAccept={(link) => answer(link, `/coach-links/${link.id}/accept`, "POST")}
          onDecline={(link) => answer(link, `/coach-links/${link.id}`, "DELETE")}
          onClose={() => setRequestsOpen(false)}
        />
      )}
      {contacts.length + active.length === 0 ? (
        <section className="coach-empty">
          <h1>{t("noTrainees")}</h1>
          <p>{t(code === null ? "noCodeHint" : "noTraineesHint")}</p>
          {!demo && <CoachCode code={code} onReplace={replaceCode} />}
        </section>
      ) : (
        <div className="coach-columns">
          <section aria-labelledby="contact-title">
            <h1 id="contact-title">{t("toContact")}</h1>
            {contacts.length === 0 && <p className="status">{t("everyoneTrained")}</p>}
            <ul className="coach-list">
              {contacts.map(({ link, days }) => (
                <li key={link.id} className="contact">
                  <div>
                    <Link className="trainee-link" to={`/trainee/${link.trainee_id}`}><Email address={link.email} /></Link>
                    {/* The tag shares the line of the date, so a row with an injury is no taller than the others */}
                    <span className="contact-meta">
                      {link.injuries.map((area) => <AreaTag key={area} area={area} />)}
                      <small>
                        {link.last_workout_at === null
                          ? t("noWorkoutsYet")
                          : t("lastWorkoutOn", { date: shortDate.format(new Date(link.last_workout_at)) })}
                      </small>
                    </span>
                  </div>
                  <strong>{t("daysWithoutWorkout", { count: days })}</strong>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="week-title">
            <h1 id="week-title">{t("thisWeek")}</h1>
            <div className="coach-list">
              {active.length > 0 && (
                <div className="trainee-days" aria-hidden="true">
                  <div>
                    {thisWeek(now).map((day) => (
                      // Today is bold, and a day that hasn't come yet is faded
                      <span key={day.getDay()} className={day.getDay() === new Date(now).getDay() ? "today" : day.getTime() > now ? "ahead" : undefined}>
                        {t(`weekday_${day.getDay()}`)}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <ul>
                {active.map((link) => (
                  <li key={link.id} className="trainee">
                    <Link className="trainee-link" to={`/trainee/${link.trainee_id}`}><Email address={link.email} /></Link>
                    <WeekBar workouts={link.recent_workouts} now={now} />
                  </li>
                ))}
              </ul>
            </div>
            {!demo && <CoachCode code={code} onReplace={replaceCode} />}
          </section>
        </div>
      )}
    </div>
  )
}

export default CoachHome
