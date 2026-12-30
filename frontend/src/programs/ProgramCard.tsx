import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { photoUrl } from '../exercises/photos'
import { calendarDaysAgo } from '../shared/time'
import type { Exercise, Program } from '../shared/types'
import { repsText } from './reps'
import './programs.css'

type ProgramCardProps = {
  program: Program
  exercises: Map<number, Exercise>
  nameOf: (exercise: Exercise) => string
  onOpen: (exercise: Exercise) => void
  // The coach's screen already says whose plan this is, so it turns the tag off
  showTag?: boolean
  // A ready program nobody chose yet has no last workout to tell about
  showLast?: boolean
}

// One plan, read only: its days, and in each day the exercises with sets times reps
function ProgramCard({ program, exercises, nameOf, onOpen, showTag = true, showLast = true }: ProgramCardProps) {
  const { t } = useTranslation()
  // When the card opened. A clock read while drawing would give a different answer each time
  const [now] = useState(() => Date.now())
  const daysAgo = (moment: string) => {
    const days = calendarDaysAgo(moment, now)
    return days === 0 ? t("today") : t("daysAgo", { count: days })
  }
  return (
    <div className="program-card">
      <div className="program-card-head">
        <h3>{program.name}</h3>
        {showTag && (
          <span className={program.by_coach ? "program-tag coach" : "program-tag"}>
            {program.by_coach ? t("programFromCoach") : t("programOwn")}
          </span>
        )}
      </div>
      <p>{t("programDays", { count: program.days.length })}</p>
      {program.days.map((day, index) => (
        <div className="program-card-day" key={index}>
          <b>{day.name}</b>
          {/* Every workout starts from zero, so this is about the last one only */}
          {showLast && (
            <small className={day.last && day.last.done === day.exercises.length ? "program-status complete" : "program-status"}>
              {day.last
                ? t("dayLast", { when: daysAgo(day.last.started_at), done: day.last.done, total: day.exercises.length })
                : t("programNotStarted")}
            </small>
          )}
          <ul>
            {day.exercises.map((exercise, position) => {
              const found = exercises.get(exercise.exercise_id)
              // Because of an injury the trainee does this one for now
              const swap = exercise.swap_exercise_id == null ? undefined : exercises.get(exercise.swap_exercise_id)
              return (
                <li key={position}>
                  {/* Someone who doesn't know the exercise, and got it from a coach, can see what it looks like.
                      A tap opens the full details: photos, muscles and how to do it */}
                  <button className="program-exercise-open" disabled={found === undefined} onClick={() => found && onOpen(found)}>
                    {found?.image_start && <img src={photoUrl(found.image_start, "small")} alt="" loading="lazy" />}
                    <span>
                      {found === undefined ? "" : nameOf(found)}
                      {swap && <small className="program-swap">{t("swapNow", { name: nameOf(swap) })}</small>}
                    </span>
                    <small>
                      <bdi>{exercise.sets} × {repsText(exercise)}</bdi>
                      {exercise.weight_kg !== null && ` · ${exercise.weight_kg} ${t("kg")}`}
                    </small>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

export default ProgramCard
