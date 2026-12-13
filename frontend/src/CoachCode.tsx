import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import ShareDialog from './ShareDialog'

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
  const [sharing, setSharing] = useState(false)
  // Replacing kills the old code, which may already be on its way to someone, so it's asked twice
  const [confirming, setConfirming] = useState(false)

  if (code === null) {
    return <button className="primary-button" onClick={onReplace}>{t("createCode")}</button>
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
      <button className="text-button strong" onClick={() => setSharing(true)}>{t("share")}</button>
      <button className="text-button" onClick={() => setConfirming(true)}>{t("replaceCode")}</button>
      {/* The link and not just the code, so the trainee has nothing to type */}
      {sharing && <ShareDialog link={`${window.location.origin}/join/${withDash(code)}`} onClose={() => setSharing(false)} />}
    </div>
  )
}

export default CoachCode
