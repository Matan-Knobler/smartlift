import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import { problemKey } from './problem'
import type { AskedCode } from './resetCode'

const CODE_LENGTH = 8

// The code as the email shows it (1234-5678), also when the whole email was pasted.
// Without a code in it the text stays as it is, so typing works as usual
function findCode(text: string) {
  return text.match(/(?:^|\D)(\d{4}[-\s]?\d{4})(?!\d)/)?.[1] ?? text
}

type EnterCodeProps = {
  asked: AskedCode
  // The password was changed, so the code is worth nothing now
  onUsed: () => void
  onAgain: () => void
  onLogin: () => void
}

// The emailed code and a new password, on one screen
function EnterCode({ asked, onUsed, onAgain, onLogin }: EnterCodeProps) {
  const { t } = useTranslation()
  const [code, setCode] = useState("")
  const [password, setPassword] = useState("")
  const [shown, setShown] = useState(false)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  // A translation key, or null while there is nothing to report
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    // The email shows 1234-5678, and a copied code may come with spaces too
    const digits = code.replace(/\D/g, "")
    // Not sent, so a missing digit doesn't cost one of the attempts
    if (digits.length !== CODE_LENGTH) return setError("codeLength")
    setSending(true)
    setError(null)
    try {
      const response = await apiFetch("/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: asked.requestId, code: digits, new_password: password }),
      })
      if (response.ok) {
        onUsed()
        setDone(true)
      } else if (response.status === 400) setError("codeWrong")
      else if (response.status === 422) setError((await response.text()).includes("too common") ? "passwordCommon" : "passwordHint")
      else setError("serverError")
    } catch (caught) {
      setError(problemKey(caught as Error, "serverError"))
    } finally {
      setSending(false)
    }
  }

  if (done) {
    return (
      <div className="login-form">
        <h2>{t("resetDone")}</h2>
        <p role="status">{t("resetDoneText")}</p>
        <button type="button" className="primary-button" onClick={onLogin}>{t("loginButton")}</button>
      </div>
    )
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("codeTitle")}</h2>
      {/* The server doesn't say whether the email has an account, so the text can't promise one */}
      <p role="status"><Trans i18nKey="codeSent" values={{ email: asked.email }} components={{ b: <bdi className="sent-to" /> }} /></p>
      <p className="spam-note"><Trans i18nKey="codeSpam" components={{ b: <strong /> }} /></p>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {/* Not shown: tells a password manager whose password is being saved */}
      <input type="email" autoComplete="username" value={asked.email} readOnly hidden />
      <input className="code-input" name="code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" required maxLength={1000}
        value={code} onChange={(event) => setCode(findCode(event.target.value))}
        placeholder={t("codePlaceholder")} aria-label={t("codePlaceholder")} />
      <input type={shown ? "text" : "password"} name="password" dir="ltr" autoComplete="new-password"
        autoCapitalize="none" spellCheck={false} required minLength={8} maxLength={128}
        aria-describedby="reset-hint" value={password} onChange={(event) => setPassword(event.target.value)}
        placeholder={t("newPassword")} aria-label={t("newPassword")} />
      <p id="reset-hint" className="form-hint">{t("passwordHint")}</p>
      {/* Instead of typing it twice: a mistake can be seen */}
      <label className="show-password">
        <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
        {t("showPassword")}
      </label>
      <button type="submit" className="primary-button" disabled={sending}>{t(sending ? "resetSaving" : "resetSave")}</button>
      <button type="button" className="switch-form" onClick={onAgain}>{t("codeAgain")}</button>
      <button type="button" className="switch-form" onClick={onLogin}>{t("backToLogin")}</button>
    </form>
  )
}

export default EnterCode
