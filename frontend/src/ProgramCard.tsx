import { useTranslation } from 'react-i18next'
import { IMAGE_BASE } from './api'
import type { Exercise, Program } from './types'
import './programs.css'

type ProgramCardProps = {
  program: Program
  exercises: Map<number, Exercise>
  nameOf: (exercise: Exercise) => string
  onOpen: (exercise: Exercise) => void
  // The coach's screen already says whose plan this is, so it turns the tag off
  showTag?: boolean
  // Sets logged since the plan was saved, by exercise id. Left out, the card shows no progress
  done?: Record<number, number>
}

// A check when all the planned sets were logged, else how far it got. Nothing logged yet says so
function ProgressMark({ done, planned }: { done: number; planned: number }) {
  const { t } = useTranslation()
  const complete = done >= planned
  return (
    <em className={complete ? "program-status complete" : "program-status"}>
      {complete ? t("programDone") : done === 0 ? t("programNotStarted") : t("programSetsDone", { done, sets: planned })}
    </em>
  )
}

// One plan, read only: its days, and in each day the exercises with sets times reps
function ProgramCard({ program, exercises, nameOf, onOpen, showTag = true, done }: ProgramCardProps) {
  const { t } = useTranslation()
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
                    {found?.image_start && <img src={IMAGE_BASE + found.image_start} alt="" loading="lazy" />}
                    <span>
                      {found === undefined ? "" : nameOf(found)}
                      {swap && <small className="program-swap">{t("swapNow", { name: nameOf(swap) })}</small>}
                    </span>
                    <small>
                      {exercise.sets} × {exercise.reps}
                      {exercise.weight_kg !== null && ` · ${exercise.weight_kg} ${t("kg")}`}
                    </small>
                    {done !== undefined && <ProgressMark done={done[exercise.exercise_id] ?? 0} planned={exercise.sets} />}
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
