import { useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { problemKey } from '../shared/problem'
import type { User } from '../shared/types'
import { moveChoice } from '../shared/radioKeys'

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
  // True from sending until the account exists and the login is done
  const [sending, setSending] = useState(false)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSending(true)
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
        // 429: too many new accounts on the whole site in the last hour
        if (response.status === 429) {
          throw new Error("signUpBusy")
        }
        // 422 with "too common": the password is on the list of famous passwords, so say that
        if (response.status === 422) {
          return response.text().then((body) => {
            throw new Error(body.includes("too common") ? "passwordCommon" : "signUpError")
          })
        }
        if (!response.ok) {
          throw new Error(String(response.status))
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
          throw new Error(String(response.status))
        }
        return response.json()
      })
      .then((user) => onLogin(user))
      .catch((caught: Error) => {
        const known = ["emailTaken", "passwordCommon", "signUpBusy"]
        setError(known.includes(caught.message) ? caught.message : problemKey(caught, "signUpError"))
      })
      .finally(() => setSending(false))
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