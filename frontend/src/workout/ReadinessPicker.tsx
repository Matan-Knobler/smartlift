import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { READINESS_OPTIONS, type Readiness } from '../shared/types'

type ReadinessPickerProps = {
  // How the day was marked, or null for a normal day
  readiness: Readiness | null
  // Choosing the marked option again clears it back to a normal day
  onMark: (choice: Readiness) => void
}

const CLOSE_ICON = "M6 6l12 12M18 6L6 18"

// Three states: marked, folded (a normal day, the usual case), open
function ReadinessPicker({ readiness, onMark }: ReadinessPickerProps) {
  const { t } = useTranslation()
  // The choices stay folded away until "Not a normal day?" is tapped
  const [open, setOpen] = useState(false)

  if (readiness) {
    // Confirms the mark reached the server. Cancel sends the same choice again, which clears it
    return (
      <span className="readiness-saved" role="status">
        {t("readinessSaved", { state: t(`readiness_${readiness}`) })}
        <button className="readiness-clear" onClick={() => onMark(readiness)} aria-label={t("readinessCancel")}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
            strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d={CLOSE_ICON} /></svg>
        </button>
      </span>
    )
  }
  if (!open) {
    return (
      <button className="readiness-button" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 15.5s1.2-1.5 3.5-1.5 3.5 1.5 3.5 1.5M9 9.5h.01M15 9.5h.01" />
        </svg>
        <span className="readiness-button-text">{t("readinessQuestion")}</span>
        <svg className="readiness-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      </button>
    )
  }
  return (
    <div className="chips">
      {/* A way back for a tap by mistake: folds the choices without marking anything */}
      <button className="chip chip-close" onClick={() => setOpen(false)}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
          strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d={CLOSE_ICON} /></svg>
        {t("readinessClose")}
      </button>
      {READINESS_OPTIONS.map((option) => (
        <button
          key={option}
          className="chip"
          // Folds right away: a marked day shows the "saved" line above instead of the choices
          onClick={() => { onMark(option); setOpen(false) }}
        >
          {t(`readiness_${option}`)}
        </button>
      ))}
    </div>
  )
}

export default ReadinessPicker
