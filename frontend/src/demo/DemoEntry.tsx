import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { writeStored } from '../shared/storage'
import { dayKey } from '../shared/time'
import { DEMO_MARK } from './demo'
import './demo.css'

// The landing page's "try without signing up": makes the demo and opens the app in it
function DemoEntry({ knownKey, landingPage }: { knownKey: string; landingPage: string }) {
  const { t, i18n } = useTranslation()
  // A translation key, or null while the demo is being made
  const [problem, setProblem] = useState<string | null>(null)
  const sent = useRef(false)

  const start = useCallback(() => {
    apiFetch("/demo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: i18n.language === "en" ? "en" : "he", today: dayKey(new Date()) }),
    })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        // 200 means that someone is already logged in, and stays in their own account
        if (response.status === 201) writeStored(knownKey, DEMO_MARK)
        // A fresh page, so nothing from before stays in memory
        window.location.replace("/")
      })
      .catch((caught: Error) => setProblem(caught.message === "429" ? "demoBusy" : "demoFailed"))
  }, [i18n.language, knownKey])

  // Once, even though React runs effects twice while developing: each request makes another demo
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    start()
  }, [start])

  return (
    <section className="demo-entry">
      {problem === null ? (
        <p className="status" role="status">{t("demoStarting")}</p>
      ) : (
        <>
          <p className="error" role="alert">{t(problem)}</p>
          <button className="primary-button" onClick={() => { setProblem(null); start() }}>{t("retry")}</button>
          <a className="switch-form" href={landingPage}>{t("backToHome")}</a>
        </>
      )}
    </section>
  )
}

export default DemoEntry
