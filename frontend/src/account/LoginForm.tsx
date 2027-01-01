import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import ForgotPassword from './ForgotPassword'
import { problemKey } from '../shared/problem'
import { readAskedCode, saveAskedCode } from './resetCode'
import type { User } from '../shared/types'

type LoginFormProps = {
  // Called with the user once the server accepts the login and sets the cookie
  onLogin: (user: User) => void
}

function LoginForm({ onLogin }: LoginFormProps) {
  const { t } = useTranslation()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  // A translation key, or null while there is nothing to report
  const [error, setError] = useState<string | null>(null)
  // Seconds until the server accepts a login again, after too many wrong passwords. null when not locked
  const [lockedSeconds, setLockedSeconds] = useState<number | null>(null)
  // True while the server checks the password, which is slow on purpose
  const [sending, setSending] = useState(false)
  // Opens by itself for someone who was waiting for a code when the page reloaded
  const [forgot, setForgot] = useState(() => readAskedCode() !== null)

  function handleSubmit(event: FormEvent) {
    // A form reloads the page on submit by default, which would wipe the app's state
    event.preventDefault()
    setSending(true)
    setError(null)
    setLockedSeconds(null)
    apiFetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password }),
    })
      .then((response) => {
        // 429: too many wrong passwords. Not the same as a wrong password, so it gets its own message.
        // Retry-After is in seconds. Never "0 seconds"
        if (response.status === 429) {
          setLockedSeconds(Number(response.headers.get("Retry-After")) || 1)
          throw new Error("429")
        }
        if (!response.ok) {
          throw new Error(String(response.status))
        }
        return response.json()
      })
      .then((user) => {
        // Remembered the password after all
        saveAskedCode(null)
        onLogin(user)
      })
      .catch((caught: Error) => setError(problemKey(caught, "loginError")))
      .finally(() => setSending(false))
  }

  if (forgot) return <ForgotPassword email={email} onEmail={setEmail} onBack={() => setForgot(false)} />

  return (
    // A real form, so Enter submits and password managers recognise it
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("loginTitle")}</h2>
      {error && (
        <p className="error" role="alert">
          {lockedSeconds === null ? t(error) : t("tooManyLogins", { count: lockedSeconds })}
        </p>
      )}
      {/* Email and password are always typed left to right, even in Hebrew */}
      <input
        type="email"
        // name tells the browser and password managers which saved value goes here
        name="email"
        dir="ltr"
        autoComplete="email"
        // The browser won't send the form with an empty box, and says which one is missing
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder={t("emailPlaceholder")}
        // The placeholder disappears while typing, so screen readers get the name from here
        aria-label={t("emailPlaceholder")}
      />
      <input
        type="password"
        name="password"
        dir="ltr"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={t("passwordPlaceholder")}
        aria-label={t("passwordPlaceholder")}
      />
      {/* Locked while waiting, so it shows something is happening and can't be sent twice */}
      <button type="submit" className="primary-button" disabled={sending}>
        {sending ? t("loggingIn") : t("loginButton")}
      </button>
      <button type="button" className="switch-form" onClick={() => { setError(null); setForgot(true) }}>{t("forgotLink")}</button>
    </form>
  )
}

export default LoginForm
