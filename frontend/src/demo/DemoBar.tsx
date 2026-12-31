import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { apiFetch } from '../shared/api'
import { writeStored } from '../shared/storage'
import './demo.css'

// A phone can drop one request, or meet a server that is just waking up, so a failed one is sent once more.
// Only for requests that do no harm when they arrive twice
function postWithRetry(path: string) {
  const send = () => apiFetch(path, { method: "POST" })
  const again = () => new Promise((wait) => setTimeout(wait, 1000)).then(send)
  return send().then((response) => (response.status >= 500 ? again() : response), again)
}

// Above every screen of a demo: what this is, the other side of it, and the way to a real account
function DemoBar({ role, knownKey }: { role: string; knownKey: string }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  // Which button was pressed, while its answer is on the way
  const [going, setGoing] = useState<"switch" | "signup" | null>(null)
  const [failed, setFailed] = useState(false)
  // The message belongs to the screen it happened on
  const [shownOn, setShownOn] = useState(pathname)
  if (shownOn !== pathname) {
    setShownOn(pathname)
    setFailed(false)
  }

  // Both end with a fresh page: the other account must not see anything left in memory from this one
  function leaveFor(button: "switch" | "signup", path: string, address: string) {
    setGoing(button)
    setFailed(false)
    postWithRetry(path)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        if (button === "signup") writeStored(knownKey, null)
        window.location.assign(address)
      })
      .catch(() => { setGoing(null); setFailed(true) })
  }

  const otherSide = role === "coach" ? "trainee" : "coach"

  return (
    <aside className="demo-bar" aria-label={t("demoTitle")}>
      <p><strong>{t("demoTitle")}</strong>{t("demoAbout")}</p>
      <div>
        <button className="demo-switch" disabled={going !== null} onClick={() => leaveFor("switch", `/demo/switch?to=${otherSide}`, "/")}>
          {going === "switch" ? t("demoWait") : t(otherSide === "coach" ? "demoToCoach" : "demoToTrainee")}
        </button>
        <button className="demo-signup" disabled={going !== null} onClick={() => leaveFor("signup", "/logout", "/?auth=signup")}>
          {going === "signup" ? t("demoWait") : t("demoSignUp")}
        </button>
      </div>
      {failed && <p className="error" role="alert">{t("demoFailed")}</p>}
    </aside>
  )
}

export default DemoBar
