import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type CoachCodeProps = {
  // null until the coach makes the first one
  code: string | null
  onReplace: () => void
}

// K7M4PX2R is easier to read aloud as K7M4-PX2R. The server accepts both
const withDash = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`

// The code the coach gives to trainees
function CoachCode({ code, onReplace }: CoachCodeProps) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  // Replacing kills the old code, which may already be on its way to someone, so it's asked twice
  const [confirming, setConfirming] = useState(false)

  if (code === null) {
    return <button className="primary-button" onClick={onReplace}>{t("createCode")}</button>
  }

  // Copies a link and not just the code, so the trainee has nothing to type
  function copy() {
    // Fails on a phone over plain Wi-Fi (no HTTPS). The code stays on screen to copy by hand
    navigator.clipboard?.writeText(`${window.location.origin}/join/${withDash(code!)}`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  if (confirming) {
    return (
      <div className="coach-code">
        <span className="coach-code-warning">{t("replaceCodeWarning")}</span>
        <button className="text-button strong" onClick={() => { setConfirming(false); onReplace() }}>{t("replaceCodeYes")}</button>
        <button className="text-button" onClick={() => setConfirming(false)}>{t("cancel")}</button>
      </div>
    )
  }

  return (
    <div className="coach-code">
      <span>{t("yourCode")}</span>
      <b dir="ltr">{withDash(code)}</b>
      <button className="text-button strong" onClick={copy}>{copied ? t("copied") : t("copyLink")}</button>
      <button className="text-button" onClick={() => setConfirming(true)}>{t("replaceCode")}</button>
    </div>
  )
}

export default CoachCode
