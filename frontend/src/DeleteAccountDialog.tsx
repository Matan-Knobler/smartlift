import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import './join.css'

type DeleteAccountDialogProps = {
  email: string
  role: string
  onDeleted: () => void
  onSessionExpired: () => void
  onClose: () => void
}

// Deleting the account asks for the password, so an open phone is not enough to do it
function DeleteAccountDialog({ email, role, onDeleted, onSessionExpired, onClose }: DeleteAccountDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  // A translation key and its numbers, or null while there is nothing to report
  const [error, setError] = useState<{ key: string; minutes?: number } | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    apiFetch("/me/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    })
      .then((response) => {
        if (response.ok) {
          onDeleted()
        } else if (response.status === 401) {
          onSessionExpired()
        } else if (response.status === 403) {
          setError({ key: "wrongPassword" })
        } else if (response.status === 429) {
          const seconds = Number(response.headers.get("Retry-After"))
          setError({ key: "deleteBlocked", minutes: Math.ceil(seconds / 60) || 1 })
        } else {
          setError({ key: "deleteAccountFailed" })
        }
      })
      .catch(() => setError({ key: "deleteAccountFailed" }))
      .finally(() => setBusy(false))
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="delete-account-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <form className="confirm-body" onSubmit={submit}>
        <h2 id="delete-account-title">{t("deleteAccount")}</h2>
        <p>{t(role === "coach" ? "deleteAccountWarningCoach" : "deleteAccountWarning")}</p>
        {/* Hidden from the eye, so a password manager knows whose password this is */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <label>
          {t("deleteAccountPassword")}
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            maxLength={128}
            value={password}
            onChange={(event) => { setPassword(event.target.value); setError(null) }}
          />
        </label>
        {error && <p role="alert" className="error">{t(error.key, { minutes: error.minutes })}</p>}
        <div className="confirm-actions">
          <button type="button" onClick={() => dialog.current?.close()}>{t("cancel")}</button>
          <button className="danger-button" disabled={busy || password === ""}>{t("deleteAccountConfirm")}</button>
        </div>
      </form>
    </dialog>
  )
}

export default DeleteAccountDialog
