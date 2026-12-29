import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { problemKey } from '../shared/problem'
import '../shared/join.css'

type ChangePasswordDialogProps = {
  email: string
  onSessionExpired: () => void
  onClose: () => void
}

// Asks for the current password too, so an open phone is not enough to take over the account
function ChangePasswordDialog({ email, onSessionExpired, onClose }: ChangePasswordDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  // A translation key and its numbers, or null while there is nothing to report
  const [error, setError] = useState<{ key: string; seconds?: number } | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await apiFetch("/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: current, new_password: next }),
      })
      if (response.ok) {
        setDone(true)
      } else if (response.status === 401) {
        onSessionExpired()
      } else if (response.status === 403) {
        setError({ key: "wrongPassword" })
      } else if (response.status === 429) {
        setError({ key: "deleteBlocked", seconds: Number(response.headers.get("Retry-After")) || 1 })
      } else if (response.status === 422) {
        const common = (await response.text()).includes("too common")
        setError({ key: common ? "passwordCommon" : "passwordHint" })
      } else {
        setError({ key: "serverError" })
      }
    } catch (caught) {
      setError({ key: problemKey(caught as Error, "serverError") })
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="change-password-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      {done ? (
        <div className="confirm-body">
          <h2 id="change-password-title">{t("changePassword")}</h2>
          <p role="status">{t("passwordChanged")}</p>
          <div className="confirm-actions">
            <button type="button" autoFocus onClick={() => dialog.current?.close()}>{t("close")}</button>
          </div>
        </div>
      ) : (
        <form className="confirm-body" onSubmit={submit}>
          <h2 id="change-password-title">{t("changePassword")}</h2>
          {/* Hidden from the eye, so a password manager knows whose password this is */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <label>
            {t("currentPassword")}
            <input type="password" autoComplete="current-password" dir="ltr" autoFocus required maxLength={128}
              value={current} onChange={(event) => { setCurrent(event.target.value); setError(null) }} />
          </label>
          <label>
            {t("newPassword")}
            <input type="password" autoComplete="new-password" dir="ltr" required minLength={8} maxLength={128}
              aria-describedby="new-password-hint"
              value={next} onChange={(event) => { setNext(event.target.value); setError(null) }} />
          </label>
          <p id="new-password-hint" className="form-hint">{t("passwordHint")}</p>
          {error && <p role="alert" className="error">{t(error.key, { seconds: error.seconds })}</p>}
          <div className="confirm-actions">
            <button type="button" onClick={() => dialog.current?.close()}>{t("cancel")}</button>
            <button className="primary-button" disabled={busy || current === "" || next === ""}>{t("changePasswordSave")}</button>
          </div>
        </form>
      )}
    </dialog>
  )
}

export default ChangePasswordDialog
