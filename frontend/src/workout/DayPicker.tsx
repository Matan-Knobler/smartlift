import { useTranslation } from 'react-i18next'
import { dayNames, suggestedDay } from '../programs/plan'
import type { Program } from '../shared/types'

type DayPickerProps = {
  program: Program
  workoutId: number
  nameById: (exerciseId: number) => string
  onChoose: (dayId: number) => void
}

// The days of one program as buttons. The next one in line is first and stands out, and the others
// follow in the order they will come, so a program that starts over still reads as a queue
function DayPicker({ program, workoutId, nameById, onChoose }: DayPickerProps) {
  const { t } = useTranslation()
  // Without the explanation in brackets, so that more exercises fit in the line
  const shortName = (exerciseId: number) => nameById(exerciseId).replace(/ \(.*?\)/g, "")
  const names = dayNames(program.days)
  const days = program.days.map((day, index) => ({ ...day, name: names[index] }))
  const next = suggestedDay(program, workoutId)
  const queue = [...days.slice(next), ...days.slice(0, next)]

  return (
    <div className="plan-days">
      {queue.map((day, index) => (
        <button type="button" key={day.id} className={index === 0 ? "plan-day suggested" : "plan-day"} onClick={() => onChoose(day.id!)}>
          <span className="plan-day-text">
            <span className="plan-day-name">
              <b>{day.name}</b>
              {index === 0 && days.length > 1 && <em>{t("planNext")}</em>}
            </span>
            <small>{day.exercises.map((item) => shortName(item.swap_exercise_id ?? item.exercise_id)).join(", ")}</small>
          </span>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
      ))}
    </div>
  )
}

export default DayPicker
