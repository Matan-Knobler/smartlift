import { useTranslation } from 'react-i18next'

export type Exercise = {
  id: number
  name: string
  // null until it's translated
  name_he: string | null
  primary_muscle: string
  // null for stretches and moves that need nothing
  equipment: string | null
  image_start: string | null
  image_end: string | null
}

type ExercisePickerProps = {
  exercises: Exercise[]
  // App knows the current language, so it decides which name to show
  nameOf: (exercise: Exercise) => string
  onSelect: (exercise: Exercise) => void
  onClose: () => void
}

function ExercisePicker({ exercises, nameOf, onSelect, onClose }: ExercisePickerProps) {
  const { t } = useTranslation()

  return (
    // Covers the whole screen, so the half-filled form underneath stays as it was
    <div className="picker">
      <div className="picker-header">
        <button className="link-button" onClick={onClose}>{t("back")}</button>
        <h2>{t("chooseExercise")}</h2>
      </div>
      <ul className="picker-list">
        {exercises.map((exercise) => (
          <li key={exercise.id}>
            <button className="picker-option" onClick={() => onSelect(exercise)}>
              <span className="set-exercise">{nameOf(exercise)}</span>
              <span className="set-details">
                {exercise.primary_muscle}
                {exercise.equipment && ` · ${exercise.equipment}`}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default ExercisePicker