import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { problemKey } from '../shared/problem'
import type { AskedCode } from './resetCode'

const CODE_LENGTH = 8

// Shows the code as the email does, 1234-5678: the number keyboard of a phone has no dash, so it is added here.
// When the whole email was pasted, only the code in it stays
function formatCode(text: string) {
  const code = text.match(/(?:^|\D)(\d{4}[-\s]?\d{4})(?!\d)/)?.[1] ?? text
  const digits = code.replace(/\D/g, "")
  // Too many digits stay as they were typed, so the mistake can be seen
  if (digits.length > CODE_LENGTH) return text
  return digits.length > 4 ? `${digits.slice(0, 4)}-${digits.slice(4)}` : digits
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

  function changeCode(box: HTMLInputElement) {
    // While a digit in the middle is corrected nothing moves, because that would send the cursor to the end
    const atEnd = box.selectionStart === box.value.length
    setCode(atEnd ? formatCode(box.value) : box.value)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const digits = formatCode(code).replace("-", "")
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
        value={code} onChange={(event) => changeCode(event.target)}
        placeholder={t("codePlaceholder")} aria-label={t("codePlaceholder")} />
      {/* The key makes a new box when it is shown or hidden. After Safari offers a strong password, the old box
          can stay visible whatever its type is */}
      <input key={shown ? "shown" : "hidden"} type={shown ? "text" : "password"} name="password" dir="ltr" autoComplete="new-password"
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
