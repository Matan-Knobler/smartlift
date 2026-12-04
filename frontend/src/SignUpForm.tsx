import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import type { User } from './LoginForm'

type Role = "trainee" | "coach"

type SignUpFormProps = {
  // Called with the new user once the account exists and the login cookie is set
  onLogin: (user: User) => void
}

function SignUpForm({ onLogin }: SignUpFormProps) {
  const { t } = useTranslation()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState<Role>("trainee")
  // A translation key, so the message follows a language switch
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const credentials = { email: email, password: password }
    apiFetch("/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...credentials, role: role }),
    })
      .then((response) => {
        // Unlike login, sign-up has to say the email is taken, or the user can't fix it
        if (response.status === 409) {
          throw new Error("emailTaken")
        }
        if (!response.ok) {
          throw new Error("signUpError")
        }
        // Log straight in, so a new user doesn't type the same details twice
        return apiFetch("/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        })
      })
      .then((response) => {
        if (!response.ok) {
          throw new Error("signUpError")
        }
        return response.json()
      })
      .then((user) => onLogin(user))
      .catch((caught: Error) => setError(caught.message === "emailTaken" ? "emailTaken" : "signUpError"))
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <h2>{t("signUpTitle")}</h2>
      {error && <p className="error">{t(error)}</p>}
      {/* Email and password are always typed left to right, even in Hebrew */}
      <input
        type="email"
        // name tells the browser and password managers which saved value goes here
        name="email"
        dir="ltr"
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder={t("emailPlaceholder")}
      />
      <input
        type="password"
        name="password"
        dir="ltr"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={t("passwordPlaceholder")}
      />
      <select name="role" value={role} onChange={(event) => setRole(event.target.value as Role)}>
        <option value="trainee">{t("roleTrainee")}</option>
        <option value="coach">{t("roleCoach")}</option>
      </select>
      <button type="submit" className="primary-button">{t("signUpButton")}</button>
    </form>
  )
}

export default SignUpForm