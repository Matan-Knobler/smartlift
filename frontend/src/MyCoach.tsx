import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import BackLink from './BackLink'
import type { CoachLink } from './types'
import ConfirmDialog from './ConfirmDialog'
import './join.css'

type MyCoachProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
}

// The trainee's side of the link: who the coach is, or that a request is still waiting
function MyCoach({ request }: MyCoachProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // undefined until the server answers. null means no coach and no waiting request
  const [link, setLink] = useState<CoachLink | null | undefined>(undefined)
  const [failed, setFailed] = useState(false)
  const [asking, setAsking] = useState(false)
  const [endFailed, setEndFailed] = useState(false)
  const [shareFailed, setShareFailed] = useState(false)
  const [code, setCode] = useState("")

  const load = useCallback(() => {
    request("/coach-links")
      .then((response) => response.json())
      // The server allows one open link per trainee, so the list has at most one item
      .then((links: CoachLink[]) => setLink(links[0] ?? null))
      .catch(() => setFailed(true))
  }, [request])

  useEffect(load, [load])

  // The same call cancels a waiting request and disconnects an active coach
  function end(id: number) {
    setAsking(false)
    setEndFailed(false)
    request(`/coach-links/${id}`, { method: "DELETE" })
      .then(() => setLink(null))
      .catch(() => setEndFailed(true))
  }

  // The box follows what the server saved, so a failed request leaves it as it was
  function share(id: number, shareGoals: boolean) {
    setShareFailed(false)
    request(`/coach-links/${id}/sharing`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ share_goals: shareGoals }),
    })
      .then(load)
      .catch(() => setShareFailed(true))
  }

  // The coach's link opens the same screen, which shows who the coach is and asks before anything is sent
  function openJoin(event: FormEvent) {
    event.preventDefault()
    navigate(`/join/${encodeURIComponent(code.trim())}`)
  }

  if (failed) {
    return (
      <section className="join">
        <BackLink />
        <h2 role="alert">{t("joinError")}</h2>
        <button className="primary-button" onClick={() => { setFailed(false); load() }}>{t("retry")}</button>
      </section>
    )
  }

  if (link === undefined) {
    return <p className="status">{t("loading")}</p>
  }

  if (link === null) {
    return (
      <section className="join">
        <BackLink />
        <h2>{t("noCoach")}</h2>
        <p>{t("noCoachHint")}</p>
        <form className="join-code" onSubmit={openJoin}>
          <label htmlFor="coach-code">{t("coachCodeLabel")}</label>
          <input
            id="coach-code"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <button className="primary-button" disabled={code.trim() === ""}>{t("coachCodeContinue")}</button>
        </form>
      </section>
    )
  }

  return (
    <section className="join">
      <BackLink />
      {/* accepted_at is empty until the coach answers */}
      <h2>{link.accepted_at === null ? t("coachPending") : t("coachActive")}</h2>
      <p className="join-email" dir="ltr">{link.email}</p>
      {endFailed && <p role="alert" className="error">{t("endFailed")}</p>}
      {link.accepted_at !== null && (
        <label className="share-goals">
          <span>
            {t("shareGoals")}
            <small>{t("shareGoalsHint")}</small>
          </span>
          <input type="checkbox" role="switch" checked={link.goals_shared_at !== null}
            onChange={(event) => share(link.id, event.target.checked)} />
        </label>
      )}
      {shareFailed && <p role="alert" className="error">{t("shareGoalsError")}</p>}
      {link.accepted_at === null ? (
        // Nothing was shared yet, so cancelling needs no question
        <button className="leave-button" onClick={() => end(link.id)}>{t("cancelRequest")}</button>
      ) : (
        <button className="leave-button" onClick={() => setAsking(true)}>{t("disconnect")}</button>
      )}
      {asking && (
        <ConfirmDialog
          text={t("disconnectWarning")}
          confirmLabel={t("disconnect")}
          onConfirm={() => end(link.id)}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  )
}

export default MyCoach
