import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'

export type User = {
  id: number
  email: string
  role: string
}

type LoginFormProps = {
  // Called with the user once the server accepts the login and sets the cookie
  onLogin: (user: User) => void
}

function LoginForm({ onLogin }: LoginFormProps) {
  const { t } = useTranslation()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [failed, setFailed] = useState(false)
  // True while the server checks the password, which is slow on purpose
  const [sending, setSending] = useState(false)

  function handleSubmit(event: FormEvent) {
    // A form reloads the page on submit by default, which would wipe the app's state
    event.preventDefault()
    setSending(true)
    apiFetch("/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error()
        }
        return response.json()
      })
      .then((user) => onLogin(user))
      .catch(() => setFailed(true))
      .finally(() => setSending(false))
  }

  return (
    // A real form, so Enter submits and password managers recognise it
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("loginTitle")}</h2>
      {failed && <p className="error">{t("loginError")}</p>}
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
      />
      {/* Locked while waiting, so it shows something is happening and can't be sent twice */}
      <button type="submit" className="primary-button" disabled={sending}>
        {sending ? t("loggingIn") : t("loginButton")}
      </button>
    </form>
  )
}

export default LoginForm
