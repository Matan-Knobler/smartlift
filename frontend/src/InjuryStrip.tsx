import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BODY_AREAS, type BodyArea, type Injury } from './types'
import FeelDialog from './FeelDialog'
import { useFeelQuestion } from './useFeelQuestion'
import './join.css'
import './injury.css'

type InjuryStripProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // What sits between the injuries above and the button to mark a new one below: the workout bar
  children: ReactNode
  workoutRunning: boolean
  nameOf: (exerciseId: number) => string
}

const PLUS_ICON = "M12 5v14M5 12h14"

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
        <div className="injury-area-grid">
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

// What still hurts, always on the home screen: a coach reads this, so it must not stay open by forgetting.
// The open injuries come before the start of a workout, because they decide what to train, and the button
// to mark a new one comes after it, so it never competes with starting
function InjuryStrip({ request, children, workoutRunning, nameOf }: InjuryStripProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [injuries, setInjuries] = useState<Injury[] | undefined>(undefined)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [answering, setAnswering] = useState(false)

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

  const open = injuries ?? []
  const feel = useFeelQuestion(request, workoutRunning, open.map((injury) => injury.area).join())
  // An area that healed since the question was fetched is not asked about
  const questions = feel.pending?.questions.filter((question) => open.some((injury) => injury.area === question.area)) ?? []

  return (
    // The wrapper steps aside, so the pieces are placed like the workout bar's own neighbors
    <div className="injury-section">
      {(open.length > 0 || loadFailed || saveFailed) && (
        <div className="injury-tags">
          {open.length > 0 && (
            <ul className="injury-list" aria-label={t("injuriesList")}>
              {open.map((injury) => (
                <li key={injury.id} className={questions.some((q) => q.area === injury.area) ? "injury-asking" : undefined}>
                  {/* The injury itself asks, so nothing pops up and nothing takes more room */}
                  {questions.some((q) => q.area === injury.area) ? (
                    <button className="injury-ask" onClick={() => setAnswering(true)}>
                      {t("feelAsk", { area: t(`injuryArea_${injury.area}`) })}
                    </button>
                  ) : (
                    <span className="injury-tag">{t(`injuryArea_${injury.area}`)}</span>
                  )}
                  <button
                    className="injury-link"
                    aria-label={t("injuryRecoveredFor", { area: t(`injuryArea_${injury.area}`) })}
                    onClick={() => recover(injury.id)}
                  >
                    {t("injuryRecovered")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {loadFailed && (
            <>
              <p className="error" role="alert">{t("injuryLoadError")}</p>
              <button className="injury-link" onClick={() => { setLoadFailed(false); load() }}>{t("retry")}</button>
            </>
          )}
          {saveFailed && <p className="error" role="alert">{t("injurySaveError")}</p>}
        </div>
      )}
      {children}
      {injuries !== undefined && open.length < BODY_AREAS.length && (
        <button className="injury-add" onClick={() => setChoosing(true)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2"
            strokeLinecap="round" aria-hidden="true"><path d={PLUS_ICON} /></svg>
          {t("injuryMark")}
        </button>
      )}
      {answering && feel.pending !== null && questions.length > 0 && (
        <FeelDialog
          questions={questions}
          nameOf={nameOf}
          onSave={(answers) => feel.answer(feel.pending!.workout_id, answers).then(() => setAnswering(false))}
          onSkip={() => { feel.skip(feel.pending!.workout_id); setAnswering(false) }}
        />
      )}
      {choosing && (
        <AreaDialog taken={open.map((injury) => injury.area)} onChoose={mark} onClose={() => setChoosing(false)} />
      )}
    </div>
  )
}

export default InjuryStrip
