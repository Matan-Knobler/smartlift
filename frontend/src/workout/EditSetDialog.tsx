import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { problemKey } from '../shared/problem'
import { MAX_REPS, MAX_WEIGHT_KG, missingInSet } from '../shared/setNumbers'
import Stepper from '../shared/Stepper'
import type { Exercise, WorkoutSet } from '../shared/types'
import { weightLabel } from '../shared/weightLabel'
import '../shared/join.css'
import './workout.css'

type EditSetDialogProps = {
  set: WorkoutSet
  exercise: Exercise | undefined
  name: string
  // Done when the server saved it
  onSave: (weightKg: number, reps: number) => Promise<void>
  onClose: () => void
}

// Corrects the weight and reps of a set that is already saved. A window of its own, because during a workout
// the same two boxes are on the screen for the next set
function EditSetDialog({ set, exercise, name, onSave, onClose }: EditSetDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [weight, setWeight] = useState(String(set.weight_kg))
  const [reps, setReps] = useState(String(set.reps))
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    dialog.current?.showModal()
    // Not the first box, or a phone opens its keyboard before anyone asked to type
    title.current?.focus()
  }, [])

  const missing = missingInSet(weight, reps, exercise)
  const changed = Number(weight) !== set.weight_kg || Number(reps) !== set.reps

  function save() {
    setSaving(true)
    setProblem(null)
    onSave(Number(weight), Number(reps))
      .then(onClose)
      // The numbers stay in the boxes, so trying again is one tap
      .catch((caught: Error) => {
        setProblem(problemKey(caught, "setEditError"))
        setSaving(false)
      })
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog edit-set"
      aria-label={t("setEditTitle")}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <div>
          <h2 ref={title} tabIndex={-1}>{t("setEditTitle")}</h2>
          <p><bdi>{name}</bdi></p>
        </div>
        <Stepper label={weightLabel(t, exercise)} unit={t("kg")} value={weight} onChange={setWeight} step={2.5} max={MAX_WEIGHT_KG} />
        <Stepper label={t("repsLabel")} unit={t("repsUnit")} value={reps} onChange={setReps} step={1} max={MAX_REPS} wholeNumbers />
        {missing !== null && <p className="form-hint">{t(missing)}</p>}
        {problem !== null && <p className="error" role="alert">{t(problem)}</p>}
        <div className="confirm-actions">
          <button onClick={() => { dialog.current?.close(); onClose() }}>{t("cancel")}</button>
          <button className="save-button" disabled={saving || missing !== null || !changed} onClick={save}>{t("setEditSave")}</button>
        </div>
      </div>
    </dialog>
  )
}

export default EditSetDialog
