import { useTranslation } from 'react-i18next'
import type { CoachNote } from './types'

type NotesListProps = {
  notes: CoachNote[]
  // Day text for the workout a note points to, by workout id. A workout that is not known gets the plain label
  workoutDate: (workoutId: number) => string | null
  // The name of the exercise a note points to, by id
  exerciseName: (exerciseId: number) => string | null
}

// Notes newest first, each with its date and, when it has one, what it is about
function NotesList({ notes, workoutDate, exerciseName }: NotesListProps) {
  const { t, i18n } = useTranslation()
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric", year: "2-digit" })
  return (
    <ul className="notes-list">
      {notes.map((note) => {
        const date = note.workout_id === null ? null : workoutDate(note.workout_id)
        const exercise = note.exercise_id === null ? null : exerciseName(note.exercise_id)
        return (
          <li key={note.id}>
            <small>
              {dateFormat.format(new Date(note.created_at))}
              {exercise !== null && ` · ${t("noteAboutExercise", { name: exercise })}`}
              {note.workout_id !== null && ` · ${date === null ? t("noteAboutWorkoutPlain") : t("noteAboutWorkout", { date })}`}
            </small>
            <p>{note.text}</p>
          </li>
        )
      })}
    </ul>
  )
}

export default NotesList
