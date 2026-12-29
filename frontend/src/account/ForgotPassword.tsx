import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import EnterCode from './EnterCode'
import { problemKey } from '../shared/problem'
import { readAskedCode, saveAskedCode, type AskedCode } from './resetCode'

const CONTACT = "matanknobler.dev@gmail.com"

type ForgotPasswordProps = {
  // What was already typed on the login form
  email: string
  onEmail: (email: string) => void
  onBack: () => void
}

// Asks for an email with a code, and then for the code and a new password (EnterCode.tsx)
function ForgotPassword({ email, onEmail, onBack }: ForgotPasswordProps) {
  const { t, i18n } = useTranslation()
  const [sending, setSending] = useState(false)
  // Someone who left to read the email comes back to the same place
  const [asked, setAsked] = useState<AskedCode | null>(readAskedCode)
  // A translation key, or null while there is nothing to report
  const [error, setError] = useState<string | null>(null)

  function keepAsked(next: AskedCode | null) {
    saveAskedCode(next)
    setAsked(next)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    apiFetch("/password-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, language: i18n.language }),
    })
      .then((response) => {
        // Both mean no email will come today, so the screen says who to write to
        if (response.status === 429 || response.status === 501) throw new Error("forgotUnavailable")
        if (!response.ok) throw new Error(String(response.status))
        return response.json()
      })
      .then((body) => keepAsked({ requestId: body.request_id, email }))
      .catch((caught: Error) => setError(caught.message === "forgotUnavailable" ? caught.message : problemKey(caught, "forgotError")))
      .finally(() => setSending(false))
  }

  if (asked !== null) {
    return (
      <EnterCode asked={asked} onUsed={() => saveAskedCode(null)}
        onAgain={() => { onEmail(asked.email); keepAsked(null) }}
        onLogin={() => { onEmail(asked.email); onBack() }} />
    )
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("forgotTitle")}</h2>
      <p className="form-hint">{t("forgotIntro")}</p>
      {error && (
        <p className="error" role="alert">
          <Trans i18nKey={error} components={{ a: <a href={`mailto:${CONTACT}`} dir="ltr">{CONTACT}</a> }} />
        </p>
      )}
      <input type="email" name="email" dir="ltr" autoComplete="email" required autoFocus maxLength={254}
        value={email} onChange={(event) => onEmail(event.target.value)}
        placeholder={t("emailPlaceholder")} aria-label={t("emailPlaceholder")} />
      <button type="submit" className="primary-button" disabled={sending}>
        {sending ? t("forgotSending") : t("forgotSend")}
      </button>
      <button type="button" className="switch-form" onClick={onBack}>{t("backToLogin")}</button>
    </form>
  )
}

export default ForgotPassword
