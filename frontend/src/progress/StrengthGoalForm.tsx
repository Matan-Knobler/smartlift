import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Exercise, StrengthGoal } from '../shared/types'
import { useBackStep } from '../shared/useBackStep'
import { usesDumbbells } from '../shared/weightLabel'
import { suggestTargets } from './suggestTargets'

type StrengthGoalFormProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercise: Exercise
  name: string
  // The goal being changed. undefined for a new one
  current: StrengthGoal | undefined
  busy: boolean
  // A translation key. null when nothing failed
  error: string | null
  onSave: (targetKg: number) => void
  onClose: () => void
}

// How much to lift: the best so far, three weights to tap, or any other. The save button is always there and says the number
function StrengthGoalForm({ request, exercise, name, current, busy, error, onSave, onClose }: StrengthGoalFormProps) {
  const { t } = useTranslation()
  // undefined until the server answers, null for an exercise that was never done
  const [best, setBest] = useState<number | null | undefined>(undefined)
  // null until something is chosen: then the middle suggestion stands
  const [typed, setTyped] = useState<string | null>(null)

  useBackStep(1, onClose)

  // Without the best lift the goal can still be typed, and the server checks it
  useEffect(() => {
    request(`/goals/strength/${exercise.id}/best`)
      .then((response) => response.json())
      .then((answer: { best_kg: number | null }) => setBest(answer.best_kg))
      .catch(() => setBest(null))
  }, [request, exercise.id])

  if (best === undefined) return <p className="status">{t("loading")}</p>

  const suggestions = best === null ? [] : suggestTargets(best)
  // A goal that was already reached needs a new number, so it isn't offered again
  const kept = current && (best === null || current.target_kg > best) ? current.target_kg : undefined
  const target = typed ?? String(kept ?? suggestions[1] ?? "")

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSave(Number(target))
  }

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      <button type="button" className="goal-back" onClick={onClose}>{t("back")}</button>
      <h2>{t(current ? "goalChangeTitle" : "goalNewTitle")}</h2>
      <p className="profile-intro">{t("goalQuestion", { exercise: name })}</p>
      <div className="goal-card">
        <p className="goal-start">{t("goalBest")}</p>
        <p className="weight-now">{best === null ? t("goalNeverDone") : <><b>{best}</b> {t("kg")}</>}</p>
      </div>
      {suggestions.length > 0 && (
        <div className="goal-suggestions" role="group" aria-label={t("goalSuggestions")}>
          {suggestions.map((kg) => (
            <button key={kg} type="button" aria-pressed={Number(target) === kg} onClick={() => setTyped(String(kg))}>
              <b>{kg}</b> {t("kg")}
            </button>
          ))}
        </div>
      )}
      <div className="goal-card">
        <label>
          {t(usesDumbbells(exercise) ? "goalOtherDumbbell" : best === null ? "goalTarget" : "goalOther")}
          <input type="number" inputMode="decimal" required min={(best ?? 0) + 0.25} max={600} step={0.25} value={target}
            onChange={(event) => setTyped(event.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="error">{t(error)}</p>}
      <button type="submit" className="primary-button" disabled={busy}>
        {target === "" ? t("goalSaveEmpty") : t("goalSave", { kg: target })}
      </button>
    </form>
  )
}

export default StrengthGoalForm
