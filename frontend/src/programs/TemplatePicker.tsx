import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ConfirmDialog from '../shared/ConfirmDialog'
import ProgramCard from './ProgramCard'
import { swapBlocked, type Swap } from './swapBlocked'
import { useInjuries } from '../injuries/useInjuries'
import TemplateList from './TemplateList'
import { useTemplates } from './useTemplates'
import type { Exercise, Program, ProgramBody, ProgramTemplate } from '../shared/types'
import './programs.css'
import '../injuries/injury.css'

type TemplatePickerProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Map<number, Exercise>
  nameOf: (exercise: Exercise) => string
  onOpen: (exercise: Exercise) => void
  // There is a plan already, so choosing asks first
  replaces: boolean
  // The same call the editor uses
  onSave: (body: ProgramBody) => Promise<void>
  onClose: () => void
  // Whose injuries count: "" for the user's own plan, "/trainees/7" when a coach picks it
  traineePath: string
  // Chosen already, to start a workout with: there is no list to go back to
  chosen?: ProgramTemplate
}

// Ready made programs: a list, a preview of the one tapped, and only then saving it
function TemplatePicker({ request, exercises, nameOf, onOpen, replaces, onSave, onClose, traineePath, chosen }: TemplatePickerProps) {
  const { t } = useTranslation()
  const templates = useTemplates(request)
  // The template being previewed, already without blocked exercises, and what was changed to get there
  const [shown, setShown] = useState<{ template: ProgramTemplate; body: ProgramBody; swaps: Swap[] } | null>(null)
  const [preparing, setPreparing] = useState(false)
  const { loadMarks, loadAlternatives } = useInjuries(request, traineePath)
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)

  // The names are written in the language of whoever picks it
  const toBody = useCallback((template: ProgramTemplate): ProgramBody => ({
    name: t(`template_${template.key}`),
    days: template.days.map((day) => ({
      name: t(`templateDay_${day.key}`),
      exercises: day.exercises.map((exercise) => ({ ...exercise, weight_kg: null, note: null })),
    })),
  }), [t])

  // The injuries are asked for on every tap, so the preview is never behind them
  const prepare = useCallback((template: ProgramTemplate) =>
    loadMarks()
      .then((marks) => swapBlocked(toBody(template), marks, loadAlternatives))
      .then((result) => setShown({ template, ...result }))
      .catch(() => setErrorKey("programLoadFailed")),
  [loadMarks, loadAlternatives, toBody])

  function show(template: ProgramTemplate) {
    setErrorKey(null)
    setPreparing(true)
    return prepare(template).finally(() => setPreparing(false))
  }

  useEffect(() => { if (chosen) prepare(chosen) }, [chosen, prepare])

  function nameById(id: number) {
    const found = exercises.get(id)
    return found === undefined ? "" : nameOf(found)
  }

  function save(body: ProgramBody) {
    setAsking(false)
    setSaving(true)
    setErrorKey(null)
    onSave(body).catch((caught: Error) => {
      setSaving(false)
      // 422: an injury was marked since the preview was made, so make it again
      if (caught.message === "422" && shown !== null) {
        show(shown.template).then(() => setErrorKey("programRefusedChanged"))
        return
      }
      setErrorKey("programSaveFailed")
    })
  }

  const preview: Program | null = shown === null ? null : { ...shown.body, id: 0, created_at: "", by_coach: false }

  return (
    <section className="program-editor">
      {errorKey !== null && <p role="alert" className="error">{t(errorKey)}</p>}
      {preview === null || shown === null ? (
        <>
          {(templates === undefined || chosen) && errorKey === null && <p className="status">{t("loading")}</p>}
          {templates === null && !chosen && <p role="alert" className="error">{t("programLoadFailed")}</p>}
          {templates && !chosen && <TemplateList templates={templates} disabled={preparing} onChoose={show} />}
          <button type="button" className="program-cancel" onClick={onClose}>{t("cancel")}</button>
        </>
      ) : (
        <>
          {shown.swaps.length > 0 && (
            <section className="template-swaps">
              <b>{t("templateSwapped")}</b>
              <ul>
                {shown.swaps.map((swap, index) => (
                  <li key={index}>
                    {swap.to === null
                      ? t("templateRemoved", { from: nameById(swap.from) })
                      : t("templateSwap", { from: nameById(swap.from), to: nameById(swap.to) })}
                  </li>
                ))}
              </ul>
              <p className="injury-advice">{t("injuryNotMedical")}</p>
            </section>
          )}
          <ProgramCard program={preview} exercises={exercises} nameOf={nameOf} onOpen={onOpen} showTag={false} showLast={false} />
          <div className="program-actions">
            <button type="button" className="primary-button" disabled={saving || shown.body.days.length === 0} onClick={() => (replaces ? setAsking(true) : save(shown.body))}>
              {saving ? t("programSaving") : chosen ? t("templateStart", { day: shown.body.days[0]?.name }) : t("templateChoose")}
            </button>
            <button type="button" className="program-cancel" disabled={saving} onClick={() => (chosen ? onClose() : setShown(null))}>{t("back")}</button>
          </div>
          {asking && (
            <ConfirmDialog
              text={t("templateReplaceText")}
              confirmLabel={t("templateReplace")}
              onConfirm={() => save(shown.body)}
              onClose={() => setAsking(false)}
            />
          )}
        </>
      )}
    </section>
  )
}

export default TemplatePicker
