import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import ConfirmDialog from './ConfirmDialog'
import ProgramCard from './ProgramCard'
import type { Exercise, Program, ProgramBody, ProgramTemplate } from './types'
import './programs.css'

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
}

// Ready made programs: a list, a preview of the one tapped, and only then saving it
function TemplatePicker({ request, exercises, nameOf, onOpen, replaces, onSave, onClose }: TemplatePickerProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [templates, setTemplates] = useState<ProgramTemplate[] | undefined>(undefined)
  const [shown, setShown] = useState<ProgramBody | null>(null)
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)

  useEffect(() => {
    request("/programs/templates")
      .then((response) => response.json())
      .then((list: ProgramTemplate[]) => setTemplates(list))
      .catch(() => setErrorKey("programLoadFailed"))
  }, [request])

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

  function save(body: ProgramBody) {
    setAsking(false)
    setSaving(true)
    setErrorKey(null)
    onSave(body).catch(() => { setErrorKey("programSaveFailed"); setSaving(false) })
  }

  const preview: Program | null = shown === null ? null : { ...shown, id: 0, created_at: "", by_coach: false }

  return (
    <section className="program-editor">
      {errorKey !== null && <p role="alert" className="error">{t(errorKey)}</p>}
      {preview === null || shown === null ? (
        <>
          {templates === undefined && errorKey === null && <p className="status">{t("loading")}</p>}
          {templates?.map((template) => (
            <button type="button" className="program-add" key={template.key} onClick={() => setShown(toBody(template))}>
              {t(`template_${template.key}`)} · {t("programDays", { count: template.days.length })}
            </button>
          ))}
          <button type="button" className="program-cancel" onClick={onClose}>{t("cancel")}</button>
        </>
      ) : (
        <>
          <ProgramCard program={preview} exercises={exercises} nameOf={nameOf} onOpen={onOpen} showTag={false} />
          <div className="program-actions">
            <button type="button" className="primary-button" disabled={saving} onClick={() => (replaces ? setAsking(true) : save(shown))}>
              {saving ? t("programSaving") : t("templateChoose")}
            </button>
            <button type="button" className="program-cancel" disabled={saving} onClick={() => setShown(null)}>{t("back")}</button>
          </div>
          {asking && (
            <ConfirmDialog
              text={t("templateReplaceText")}
              confirmLabel={t("templateReplace")}
              onConfirm={() => save(shown)}
              onClose={() => setAsking(false)}
            />
          )}
        </>
      )}
    </section>
  )
}

export default TemplatePicker
