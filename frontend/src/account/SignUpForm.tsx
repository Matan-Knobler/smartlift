import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { problemKey } from '../shared/problem'
import type { User } from '../shared/types'
import { moveChoice } from '../shared/radioKeys'
import CodeInput from './CodeInput'
import { CODE_LENGTH, formatCode } from './code'
import { readWaitingSignUp, saveWaitingSignUp, type WaitingSignUp } from './signUpCode'

type Role = "trainee" | "coach"

type SignUpFormProps = {
  // Called with the new user once the account exists and the login cookie is set
  onLogin: (user: User) => void
}

function SignUpForm({ onLogin }: SignUpFormProps) {
  const { t, i18n } = useTranslation()
  // Someone who left to read the email comes back to the same place
  const [waiting, setWaiting] = useState<WaitingSignUp | null>(readWaitingSignUp)
  const [email, setEmail] = useState(waiting?.email ?? "")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<Role>(waiting?.role ?? "trainee")
  const [code, setCode] = useState("")
  // True when the page was reloaded on the code screen, which forgets the password
  const [askPassword] = useState(waiting !== null)
  // A translation key, so the message follows a language switch
  const [error, setError] = useState<string | null>(null)
  // True from sending until the account exists and the login is done
  const [sending, setSending] = useState(false)

  function keepWaiting(next: WaitingSignUp | null) {
    saveWaitingSignUp(next)
    setWaiting(next)
    setCode("")
  }

  function post(path: string, body: object) {
    return apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  }

  // The refusals that both steps can get, as the text key to show
  async function refusal(response: Response) {
    // 429: too many new accounts on the whole site
    if (response.status === 429) return "signUpBusy"
    // 422 with "too common": the password is on the list of famous passwords, so say that
    if (response.status === 422) return (await response.text()).includes("too common") ? "passwordCommon" : "signUpError"
    return String(response.status)
  }

  // True when the server sent a code. False when this site doesn't ask for one
  async function askForCode() {
    const response = await post("/signup-code", { email, password, language: i18n.language })
    // 501: codes are off. 404: a server from before codes
    if (response.status === 501 || response.status === 404) return false
    if (!response.ok) throw new Error(await refusal(response))
    const body = await response.json()
    keepWaiting({ requestId: body.request_id, email, role })
    return true
  }

  async function createAccount() {
    const proof = waiting && { request_id: waiting.requestId, code: formatCode(code).replace("-", "") }
    const response = await post("/users", { email, password, role, ...proof })
    // Unlike login, sign-up has to say the email is taken, or the user can't fix it. With codes, only the
    // owner of the mailbox gets this far
    if (response.status === 409) throw new Error("emailTaken")
    if (response.status === 400) throw new Error("codeWrong")
    if (!response.ok) throw new Error(await refusal(response))
    saveWaitingSignUp(null)
    // Log straight in, so a new user doesn't type the same details twice
    const login = await post("/login", { email, password })
    if (!login.ok) throw new Error(String(login.status))
    onLogin(await login.json())
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    // Not sent, so a missing digit doesn't cost one of the attempts
    if (waiting && formatCode(code).replace("-", "").length !== CODE_LENGTH) return setError("codeLength")
    setSending(true)
    setError(null)
    try {
      if (waiting || !(await askForCode())) await createAccount()
    } catch (caught) {
      const message = (caught as Error).message
      const known = ["emailTaken", "passwordCommon", "signUpBusy", "signUpError", "codeWrong"]
      setError(known.includes(message) ? message : problemKey(caught as Error, "signUpError"))
    } finally {
      setSending(false)
    }
  }

  const passwordBox = (
    <>
      <input
        type="password"
        name="password"
        dir="ltr"
        autoComplete="new-password"
        // The same limits the server checks, so the browser stops a short password before sending
        required
        minLength={8}
        maxLength={128}
        aria-describedby="password-hint"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={t("passwordPlaceholder")}
        aria-label={t("passwordPlaceholder")}
      />
      {/* Said up front, so nobody learns the rule only from an error */}
      <p id="password-hint" className="form-hint">{t("passwordHint")}</p>
    </>
  )

  if (waiting) {
    return (
      <form className="login-form" onSubmit={handleSubmit}>
        <h2>{t("codeTitle")}</h2>
        <p role="status"><Trans i18nKey="signUpCodeSent" values={{ email: waiting.email }} components={{ b: <bdi className="sent-to" /> }} /></p>
        <p className="spam-note"><Trans i18nKey="codeSpam" components={{ b: <strong /> }} /></p>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <CodeInput value={code} onChange={setCode} />
        {askPassword && passwordBox}
        <button type="submit" className="primary-button" disabled={sending}>
          {sending ? t("signingUp") : t("signUpButton")}
        </button>
        {/* Back to the form, where the email can be corrected before asking again */}
        <button type="button" className="switch-form" onClick={() => { setError(null); keepWaiting(null) }}>{t("codeAgain")}</button>
      </form>
    )
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("signUpTitle")}</h2>
      {error && <p className="error" role="alert">{t(error)}</p>}
      {/* Email and password are always typed left to right, even in Hebrew */}
      <input
        type="email"
        // name tells the browser and password managers which saved value goes here
        name="email"
        dir="ltr"
        autoComplete="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder={t("emailPlaceholder")}
        // The placeholder disappears while typing, so screen readers get the name from here
        aria-label={t("emailPlaceholder")}
      />
      {passwordBox}
      {/* Two buttons instead of a dropdown: both choices are visible, and one tap picks */}
      <div className="role-choice" role="radiogroup" aria-label={t("roleLabel")} onKeyDown={moveChoice}>
        {(["trainee", "coach"] as Role[]).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={role === option}
            tabIndex={role === option ? 0 : -1}
            className={role === option ? "role-option active" : "role-option"}
            onClick={() => setRole(option)}
          >
            {option === "trainee" ? t("roleTrainee") : t("roleCoach")}
          </button>
        ))}
      </div>
      {/* A new tab, so reading it doesn't wipe what was already typed */}
      <p className="form-hint">
        <Trans i18nKey="signUpAgree" components={{ a: <a href={t("privacyUrl")} target="_blank" rel="noopener" /> }} />
      </p>
      <button type="submit" className="primary-button" disabled={sending}>
        {sending ? t("signingUp") : t("signUpButton")}
      </button>
    </form>
  )
}

export default SignUpForm