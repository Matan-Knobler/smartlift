import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BODY_AREAS, type BodyArea, type Injury } from './types'
import './join.css'
import './injury.css'

type InjuryStripProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
}

type AreaDialogProps = {
  // Areas that already hurt, so they aren't offered twice
  taken: BodyArea[]
  onChoose: (area: BodyArea) => void
  onClose: () => void
}

// Where it hurts, to choose from. One tap marks it, and the window closes
function AreaDialog({ taken, onChoose, onClose }: AreaDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)

  // The browser's own dialog: Escape closes it, and the keyboard stays inside.
  // Opening it moves the focus to the first button, which is an area, so Cancel takes it back:
  // a stray Enter on opening must mark nothing
  useEffect(() => {
    dialog.current?.showModal()
    cancel.current?.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-label={t("injuryChooseArea")}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <h2 className="injury-dialog-title">{t("injuryChooseArea")}</h2>
        <div className="area-grid">
          {BODY_AREAS.filter((area) => !taken.includes(area)).map((area) => (
            <button key={area} onClick={() => { onChoose(area); dialog.current?.close() }}>
              {t(`injuryArea_${area}`)}
            </button>
          ))}
        </div>
        <p className="injury-note">{t("injuryNote")}</p>
        <div className="confirm-actions">
          <button ref={cancel} onClick={() => dialog.current?.close()}>{t("cancel")}</button>
        </div>
      </div>
    </dialog>
  )
}

// What still hurts, always on the home screen: a coach reads this, so it must not stay open by forgetting
function InjuryStrip({ request }: InjuryStripProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [injuries, setInjuries] = useState<Injury[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [choosing, setChoosing] = useState(false)

  const load = useCallback(() => {
    request("/injuries")
      .then((response) => response.json())
      .then(setInjuries)
      .catch(() => setLoadFailed(true))
  }, [request])

  useEffect(load, [load])

  function mark(area: BodyArea) {
    setSaveFailed(false)
    request("/injuries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area }),
    })
      .then((response) => response.json())
      .then((injury: Injury) => setInjuries((current) => [...(current ?? []), injury]))
      // 409: it was already marked, say on another phone. The server's list is the truth
      .catch((caught: Error) => (caught.message === "409" ? load() : setSaveFailed(true)))
  }

  function recover(id: number) {
    setSaveFailed(false)
    request(`/injuries/${id}/resolve`, { method: "POST" })
      .then(() => setInjuries((current) => current?.filter((injury) => injury.id !== id)))
      .catch(() => setSaveFailed(true))
  }

  if (loadFailed) {
    return (
      <div className="injury-strip">
        <p className="error" role="alert">{t("injuryLoadError")}</p>
        <button className="injury-add" onClick={() => { setLoadFailed(false); load() }}>{t("retry")}</button>
      </div>
    )
  }

  // Keeps its height while loading, so the page doesn't jump when the answer arrives
  if (injuries === undefined) {
    return <div className="injury-strip" aria-busy="true" />
  }

  return (
    <div className="injury-strip">
      {injuries.length > 0 && (
        <ul className="injury-list" aria-label={t("injuriesList")}>
          {injuries.map((injury) => (
            <li key={injury.id}>
              <span className="injury-tag">{t(`injuryArea_${injury.area}`)}</span>
              <button
                className="injury-recovered"
                aria-label={t("injuryRecoveredFor", { area: t(`injuryArea_${injury.area}`) })}
                onClick={() => recover(injury.id)}
              >
                {t("injuryRecovered")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {saveFailed && <p className="error" role="alert">{t("injurySaveError")}</p>}
      {injuries.length < BODY_AREAS.length && (
        <button className="injury-add" onClick={() => setChoosing(true)}>{t("injuryMark")}</button>
      )}
      {choosing && (
        <AreaDialog taken={injuries.map((injury) => injury.area)} onChoose={mark} onClose={() => setChoosing(false)} />
      )}
    </div>
  )
}

export default InjuryStrip
