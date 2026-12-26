import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import Logo from './Logo'
import { problemKey } from './problem'

// The page the emailed link opens, /reset#<token>. Opening it changes nothing, so a mail program that
// checks links before the user does can't use the link up. Only saving a new password does
function ResetPassword() {
  const { t } = useTranslation()
  // After the #, which browsers never send to a server
  const [token] = useState(() => window.location.hash.slice(1))
  const [password, setPassword] = useState("")
  const [shown, setShown] = useState(false)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  const [linkDead, setLinkDead] = useState(token === "")
  // A translation key, or null while there is nothing to report
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      const response = await apiFetch("/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: password }),
      })
      if (response.ok) setDone(true)
      else if (response.status === 400) setLinkDead(true)
      else if (response.status === 422) setError((await response.text()).includes("too common") ? "passwordCommon" : "passwordHint")
      else setError("serverError")
    } catch (caught) {
      setError(problemKey(caught as Error, "serverError"))
    } finally {
      setSending(false)
    }
  }

  return (
    <main className="auth-page">
      <header className="header"><h1><Logo /></h1></header>
      <section className="auth">
        {done || linkDead ? (
          <div className="login-form">
            <h2>{t(done ? "resetDone" : "resetDead")}</h2>
            <p role="status">{t(done ? "resetDoneText" : "resetDeadText")}</p>
            {/* A full load, so the app starts clean without the login that was just ended */}
            <a className="primary-button reset-link" href={done ? "/?auth=login" : "/?auth=forgot"}>
              {t(done ? "loginButton" : "resetAgain")}
            </a>
          </div>
        ) : (
          <form className="login-form" onSubmit={handleSubmit}>
            <h2>{t("resetTitle")}</h2>
            {error && <p className="error" role="alert">{t(error)}</p>}
            <input type={shown ? "text" : "password"} name="password" dir="ltr" autoComplete="new-password"
              autoCapitalize="none" spellCheck={false} required autoFocus minLength={8} maxLength={128}
              aria-describedby="reset-hint" value={password} onChange={(event) => setPassword(event.target.value)}
              placeholder={t("newPassword")} aria-label={t("newPassword")} />
            <p id="reset-hint" className="form-hint">{t("passwordHint")}</p>
            {/* Instead of typing it twice: a mistake can be seen */}
            <label className="show-password">
              <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
              {t("showPassword")}
            </label>
            <button type="submit" className="primary-button" disabled={sending}>{t(sending ? "resetSaving" : "resetSave")}</button>
          </form>
        )}
      </section>
    </main>
  )
}

export default ResetPassword
