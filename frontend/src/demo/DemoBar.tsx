import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { writeStored } from '../shared/storage'
import './demo.css'

// Above every screen of a demo: what this is, the other side of it, and the way to a real account
function DemoBar({ role, knownKey }: { role: string; knownKey: string }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  // Both end with a fresh page: the other account must not see anything left in memory from this one
  function leaveFor(path: string, address: string, forget: boolean) {
    setBusy(true)
    setFailed(false)
    apiFetch(path, { method: "POST" })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        if (forget) writeStored(knownKey, null)
        window.location.assign(address)
      })
      .catch(() => { setBusy(false); setFailed(true) })
  }

  return (
    <aside className="demo-bar" aria-label={t("demoTitle")}>
      <p><strong>{t("demoTitle")}</strong>{t("demoAbout")}</p>
      <div>
        <button className="demo-switch" disabled={busy} onClick={() => leaveFor("/demo/switch", "/", false)}>
          {t(role === "coach" ? "demoToTrainee" : "demoToCoach")}
        </button>
        <button className="demo-signup" disabled={busy} onClick={() => leaveFor("/logout", "/?auth=signup", true)}>
          {t("demoSignUp")}
        </button>
      </div>
      {failed && <p className="error" role="alert">{t("demoFailed")}</p>}
    </aside>
  )
}

export default DemoBar
