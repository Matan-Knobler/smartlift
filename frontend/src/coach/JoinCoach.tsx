import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import '../shared/join.css'

type JoinCoachProps = {
  // From the address: /join/K7M4-PX2R
  code: string
  request: (path: string, options?: RequestInit) => Promise<Response>
}

// What to tell the trainee for each refusal. Anything else is a problem on our side, worth another try
const REFUSALS: Record<string, string> = {
  "403": "joinOnlyTrainee",
  "404": "joinNotFound",
  "409": "joinAlreadyLinked",
  "422": "joinNotFound",
}

// Where a coach's link leads: whose link it is and what they will see, before anything is sent
function JoinCoach({ code, request }: JoinCoachProps) {
  const { t } = useTranslation()
  // null until the server says whose code this is
  const [coachEmail, setCoachEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  // Off until the trainee turns it on. It can be changed later in "my coach"
  const [shareGoals, setShareGoals] = useState(false)

  const showRefusal = (caught: Error) => setError(REFUSALS[caught.message] ?? "joinError")

  const load = useCallback(() => {
    request(`/coaches/${encodeURIComponent(code)}`)
      .then((response) => response.json())
      .then((coach) => {
        setCoachEmail(coach.email)
        setError(null)
      })
      .catch(showRefusal)
  }, [code, request])

  useEffect(load, [load])

  function send() {
    setSending(true)
    setError(null)
    request("/coach-links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Only when it is on: a server from before this choice refuses a field it doesn't know
      body: JSON.stringify(shareGoals ? { code, share_goals: true } : { code }),
    })
      .then(() => setSent(true))
      .catch(showRefusal)
      .finally(() => setSending(false))
  }

  const toWorkouts = <Link className="join-skip" to="/">{t("toMyWorkouts")}</Link>

  if (coachEmail === null) {
    if (error === null) {
      return <p className="status">{t("loading")}</p>
    }
    return (
      <section className="join">
        <h2 role="alert">{t(error)}</h2>
        {error === "joinError" && <button className="primary-button" onClick={load}>{t("retry")}</button>}
        {toWorkouts}
      </section>
    )
  }

  if (sent) {
    return (
      <section className="join">
        <h2 role="status">{t("joinSent")}</h2>
        <p>{t("joinSentHint")}</p>
        <p className="join-email" dir="ltr">{coachEmail}</p>
        {toWorkouts}
      </section>
    )
  }

  return (
    <section className="join">
      <h2>{t("joinTitle")}</h2>
      <p className="join-email" dir="ltr">{coachEmail}</p>
      <h3>{t("joinWillSee")}</h3>
      <ul>
        <li>{t("joinSeesWorkouts")}<small>{t("joinSeesWorkoutsHint")}</small></li>
        <li>{t("joinSeesReadiness")}<small>{t("joinSeesReadinessHint")}</small></li>
        <li>{t("joinSeesPain")}<small>{t("joinSeesPainHint")}</small></li>
        <li>{t("joinSeesNotes")}<small>{t("joinSeesNotesHint")}</small></li>
      </ul>
      <label className="share-goals">
        <input type="checkbox" checked={shareGoals} onChange={(event) => setShareGoals(event.target.checked)} />
        <span>{t("shareGoals")}<small>{t("joinShareGoalsHint")}</small></span>
      </label>
      <p className="join-leave">
        {t("joinLeave")} <a href={t("privacyUrl")} target="_blank" rel="noopener">{t("privacyLink")}</a>
      </p>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button className="primary-button" onClick={send} disabled={sending}>{t("joinSend")}</button>
      <Link className="join-skip" to="/">{t("joinNotNow")}</Link>
    </section>
  )
}

export default JoinCoach
