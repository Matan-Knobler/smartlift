import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import BackArrow from '../shared/BackArrow'
import FullScreen from '../shared/FullScreen'
import type { ProgramTemplate } from '../shared/types'
import TemplateList from './TemplateList'
import { useTemplates } from './useTemplates'

type StartChoiceProps = {
  request: (path: string) => Promise<Response>
  // Someone new is asked how to start. Whoever asked for the ready programs goes straight to them
  asks: boolean
  onAlone: () => void
  onTemplate: (template: ProgramTemplate) => void
  onClose: () => void
}

// The first screen of a first workout: one question with two answers, and the ready programs behind the first one
function StartChoice({ request, asks, onAlone, onTemplate, onClose }: StartChoiceProps) {
  const { t } = useTranslation()
  const [listing, setListing] = useState(!asks)
  // Read while the question is on the screen, so the list is there when it is tapped
  const templates = useTemplates(request)
  const inside = asks && listing

  function stepBack() {
    if (inside) setListing(false)
    else onClose()
  }

  return (
    <FullScreen label={t(listing ? "startTimes" : "startHow")} depth={inside ? 2 : 1} onBack={stepBack}>
      <div className="start-choice">
        <button className="nav-button" onClick={stepBack}>
          <BackArrow />
          {t("back")}
        </button>
        <h1>{t(listing ? "startTimes" : "startHow")}</h1>
        {listing ? (
          <>
            {templates === undefined && <p className="status">{t("loading")}</p>}
            {templates === null && <p role="alert" className="error">{t("programLoadFailed")}</p>}
            {templates && <TemplateList templates={templates} onChoose={onTemplate} />}
          </>
        ) : (
          <>
            <button className="start-answer start-answer-ready" onClick={() => setListing(true)}>
              <b>{t("startReady")}</b>
              <span>{t("startReadyAbout")}</span>
            </button>
            <button className="start-answer" onClick={onAlone}>
              <b>{t("startAlone")}</b>
              <span>{t("startAloneAbout")}</span>
            </button>
          </>
        )}
      </div>
    </FullScreen>
  )
}

export default StartChoice
