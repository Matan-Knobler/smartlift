import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FeelAnswer, FeelQuestion } from '../shared/types'
import '../shared/join.css'
import './injury.css'

type FeelDialogProps = {
  questions: FeelQuestion[]
  nameOf: (exerciseId: number) => string
  onSave: (answers: FeelAnswer[]) => Promise<void>
  // Closed without an answer: this workout is not asked about again
  onSkip: () => void
}

// All the injured areas at once, because the server takes one answer for each workout
function FeelDialog({ questions, nameOf, onSave, onSkip }: FeelDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  // "shoulder:12" for each exercise that hurt
  const [hurt, setHurt] = useState<ReadonlySet<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  function toggle(key: string) {
    setHurt((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }

  function save() {
    setSaving(true)
    setFailed(false)
    const answers = questions.flatMap((question) =>
      question.exercise_ids.map((exerciseId) => ({
        area: question.area,
        exercise_id: exerciseId,
        hurt: hurt.has(`${question.area}:${exerciseId}`),
      })))
    onSave(answers).catch(() => {
      setFailed(true)
      setSaving(false)
    })
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-label={t("feelTitle")}
      onClose={onSkip}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <h2 className="injury-dialog-title">{t("feelTitle")}</h2>
        <p className="injury-note">{t("feelHint")}</p>
        {questions.map((question) => (
          <fieldset key={question.area} className="feel-area">
            <legend>{t(`injuryArea_${question.area}`)}</legend>
            {question.exercise_ids.map((exerciseId) => {
              const key = `${question.area}:${exerciseId}`
              return (
                <button key={key} type="button" aria-pressed={hurt.has(key)} onClick={() => toggle(key)}>
                  <bdi>{nameOf(exerciseId)}</bdi>
                </button>
              )
            })}
          </fieldset>
        ))}
        {failed && <p className="error" role="alert">{t("injurySaveError")}</p>}
        <div className="confirm-actions">
          <button onClick={() => dialog.current?.close()}>{t("feelSkip")}</button>
          {/* One button that says what it will save, so "nothing hurt" is a single tap */}
          <button className="feel-save" disabled={saving} onClick={save}>
            {t(hurt.size === 0 ? "feelNone" : "feelSave")}
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default FeelDialog
