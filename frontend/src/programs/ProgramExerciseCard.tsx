import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { photoUrl } from '../exercises/photos'
import { PROGRAM_LIMITS, type Exercise, type InjuryMark } from '../shared/types'
import InjuryTag from '../injuries/InjuryTag'
import Stepper from '../shared/Stepper'
import { weightLabel } from '../shared/weightLabel'

// What is being typed. The numbers stay text, like in the Stepper, so a box can be empty while typing
export type DraftExercise = {
  key: string
  exerciseId: number
  sets: string
  reps: string
  // "" means a single number of reps and no range
  repsMax: string
  weight: string
  note: string
}

// The ranges that are one tap. The goal is a rule of thumb, muscle grows in all of them
const RANGES = [
  { reps: "4", repsMax: "6", goal: "repsStrength" },
  { reps: "6", repsMax: "10", goal: "repsMuscle" },
  { reps: "10", repsMax: "15", goal: "repsEndurance" },
]

type Props = {
  exercise: DraftExercise
  found: Exercise | undefined
  name: string
  mark: InjuryMark | undefined
  // It was in the plan already, so an injury doesn't stop the save
  kept: boolean
  // Something here stops the save, so it may not stay closed
  wrong: boolean
  onChange: (change: Partial<DraftExercise>) => void
  onRemove: () => void
}

// One exercise of a day. Closed it is one line, because the numbers it starts with are usually right
function ProgramExerciseCard({ exercise, found, name, mark, kept, wrong, onChange, onRemove }: Props) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  // "Other" was tapped, even if the numbers are still those of a ready range
  const [other, setOther] = useState(false)
  const open = opened || wrong
  const range = other ? undefined : RANGES.find((one) => one.reps === exercise.reps && one.repsMax === exercise.repsMax)

  const image = found?.image_start && <img src={photoUrl(found.image_start, "small")} alt="" loading="lazy" />
  const tag = mark && <InjuryTag areas={mark.areas} caution={mark.caution || kept} />

  if (!open) {
    const reps = exercise.repsMax === "" ? exercise.reps : `${exercise.reps}–${exercise.repsMax}`
    return (
      <div className="program-exercise">
        <button type="button" className="program-exercise-closed" aria-expanded={false} onClick={() => setOpened(true)}>
          {image}
          <span>
            <b>{name}</b>
            <small>
              <bdi>{exercise.sets} × {reps}</bdi>
              {exercise.weight.trim() !== "" && <> · {exercise.weight} {t("kg")}</>}
              {exercise.note.trim() !== "" && <> · {exercise.note}</>}
            </small>
          </span>
          <em>{t("programExerciseEdit")}</em>
        </button>
        {tag}
      </div>
    )
  }

  return (
    <div className="program-exercise">
      <div className="program-exercise-head">
        {image}
        <b>{name}</b>
        {!wrong && (
          <button type="button" className="program-close" aria-expanded={true} onClick={() => setOpened(false)}>
            {t("programCloseExercise")}
          </button>
        )}
        <button type="button" className="program-remove" aria-label={t("programRemoveExercise")} onClick={onRemove}>
          ×
        </button>
      </div>
      {tag}
      <div className="stepper-row">
        <Stepper label={t("programSets")} value={exercise.sets} onChange={(sets) => onChange({ sets })}
          step={1} max={PROGRAM_LIMITS.sets} wholeNumbers />
      </div>
      <span className="rep-ranges-label">{t("repsLabel")}</span>
      <div className="rep-ranges" role="group" aria-label={t("repsLabel")}>
        {RANGES.map((one) => (
          <button type="button" key={one.goal} aria-pressed={range === one}
            onClick={() => {
              setOther(false)
              // Opened by "wrong" alone it would close under the finger once the numbers are right
              setOpened(true)
              onChange({ reps: one.reps, repsMax: one.repsMax })
            }}>
            <bdi>{one.reps}–{one.repsMax}</bdi>
            <small>{t(one.goal)}</small>
          </button>
        ))}
        <button type="button" aria-pressed={range === undefined} onClick={() => setOther(true)}>{t("repsOther")}</button>
      </div>
      {range === undefined && (
        <div className="stepper-row">
          <Stepper label={t("repsLabel")} value={exercise.reps} onChange={(reps) => onChange({ reps })}
            step={1} max={PROGRAM_LIMITS.reps} wholeNumbers />
          <Stepper label={t("repsTo")} value={exercise.repsMax} onChange={(repsMax) => onChange({ repsMax })}
            step={1} max={PROGRAM_LIMITS.reps} wholeNumbers placeholder="—" />
        </div>
      )}
      <div className="stepper-row">
        <Stepper label={weightLabel(t, found)} unit={t("kg")} value={exercise.weight} onChange={(weight) => onChange({ weight })}
          step={2.5} max={PROGRAM_LIMITS.weightKg} />
      </div>
      <input
        className="program-input program-note"
        value={exercise.note}
        maxLength={PROGRAM_LIMITS.note}
        placeholder={t("programNote")}
        aria-label={t("programNote")}
        onChange={(event) => onChange({ note: event.target.value })}
      />
    </div>
  )
}

export default ProgramExerciseCard
