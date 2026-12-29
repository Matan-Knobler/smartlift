import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ExerciseDetails from '../exercises/ExerciseDetails'
import BackArrow from '../shared/BackArrow'
import ConfirmDialog from '../shared/ConfirmDialog'
import ProgramCard from './ProgramCard'
import { swapBlocked, type Swap } from './swapBlocked'
import { useInjuries } from '../injuries/useInjuries'
import { useBackStep } from '../shared/useBackStep'
import type { Exercise, Program, ProgramBody, ProgramTemplate } from '../shared/types'
import './programs.css'
import '../injuries/injury.css'

type TemplatePickerProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Map<number, Exercise>
  nameOf: (exercise: Exercise) => string
  // There is a plan already, so choosing asks first
  replaces: boolean
  // The same call the editor uses
  onSave: (body: ProgramBody) => Promise<void>
  onClose: () => void
  // Whose injuries count: "" for the user's own plan, "/trainees/7" when a coach picks it
  traineePath: string
}

// Ready made programs: a list, a preview of the one tapped, and only then saving it
function TemplatePicker({ request, exercises, nameOf, replaces, onSave, onClose, traineePath }: TemplatePickerProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [templates, setTemplates] = useState<ProgramTemplate[] | undefined>(undefined)
  // The template being previewed, already without blocked exercises, and what was changed to get there
  const [shown, setShown] = useState<{ template: ProgramTemplate; body: ProgramBody; swaps: Swap[] } | null>(null)
  const [preparing, setPreparing] = useState(false)
  const { loadMarks, loadAlternatives } = useInjuries(request, traineePath)
  // The exercise of the preview whose details screen is open. null means none
  const [viewing, setViewing] = useState<Exercise | null>(null)
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)

  useEffect(() => {
    request("/programs/templates")
      .then((response) => response.json())
      .then((list: ProgramTemplate[]) => setTemplates(list))
      .catch(() => setErrorKey("programLoadFailed"))
  }, [request])

  // Closes one thing, the top one. While the plan is being saved nothing closes, like the disabled buttons
  function stepBack() {
    if (saving) return
    if (viewing !== null) setViewing(null)
    else if (asking) setAsking(false)
    else if (shown !== null) setShown(null)
    else onClose()
  }

  useBackStep(1 + Number(shown !== null) + Number(viewing !== null || asking), stepBack)

  // The names are written in the language of whoever picks it
  function toBody(template: ProgramTemplate): ProgramBody {
    return {
      name: t(`template_${template.key}`),
      days: template.days.map((day) => ({
        name: t(`templateDay_${day.key}`),
        exercises: day.exercises.map((exercise) => ({ ...exercise, weight_kg: null, note: null })),
      })),
    }
  }

  // The injuries are asked for on every tap, so the preview is never behind them
  function show(template: ProgramTemplate) {
    setPreparing(true)
    return loadMarks()
      .then((marks) => swapBlocked(toBody(template), marks, loadAlternatives))
      .then((result) => setShown({ template, ...result }))
      .catch(() => setErrorKey("programLoadFailed"))
      .finally(() => setPreparing(false))
  }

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
        setErrorKey("programRefusedChanged")
        show(shown.template)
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
          {templates === undefined && errorKey === null && <p className="status">{t("loading")}</p>}
          {templates?.map((template) => (
            <button type="button" className="template-option" key={template.key} disabled={preparing} onClick={() => { setErrorKey(null); show(template) }}>
              <b>{t(`template_${template.key}`)}</b>
              {template.days.length > 1 && <span>{template.days.map((day) => t(`templateDay_${day.key}`)).join(" · ")}</span>}
              {/* Every big muscle twice a week, as the ACSM recommends (2026): each day of the plan is done twice */}
              <small>{t("templateWeekly", { count: template.days.length * 2 })}</small>
            </button>
          ))}
          <button type="button" className="program-cancel" onClick={onClose}>{t("cancel")}</button>
        </>
      ) : (
        <>
          {/* On top, because a whole plan is longer than the screen */}
          <button type="button" className="nav-button template-back" disabled={saving} onClick={() => setShown(null)}>
            <BackArrow />
            {t("back")}
          </button>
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
          {/* Not while saving: this screen closes when the save ends, and the exercise would close with it */}
          <ProgramCard program={preview} exercises={exercises} nameOf={nameOf} onOpen={(exercise) => { if (!saving) setViewing(exercise) }} showTag={false} />
          <div className="program-actions">
            <button type="button" className="primary-button" disabled={saving || shown.body.days.length === 0} onClick={() => (replaces ? setAsking(true) : save(shown.body))}>
              {saving ? t("programSaving") : t("templateChoose")}
            </button>
          </div>
          {asking && (
            <ConfirmDialog
              text={t("templateReplaceText")}
              confirmLabel={t("templateReplace")}
              onConfirm={() => save(shown.body)}
              onClose={() => setAsking(false)}
            />
          )}
          {viewing !== null && <ExerciseDetails exercise={viewing} nameOf={nameOf} onBack={() => setViewing(null)} />}
        </>
      )}
    </section>
  )
}

export default TemplatePicker
