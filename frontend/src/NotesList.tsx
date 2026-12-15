import { useTranslation } from 'react-i18next'
import type { CoachNote } from './types'

type NotesListProps = {
  notes: CoachNote[]
  // Day text for the workout a note points to, by workout id. A workout that is not known gets the plain label
  workoutDate: (workoutId: number) => string | null
}

// Notes newest first, each with its date and, when it has one, what it is about
function NotesList({ notes, workoutDate }: NotesListProps) {
  const { t, i18n } = useTranslation()
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric", year: "2-digit" })
  return (
    <ul className="notes-list">
      {notes.map((note) => {
        const date = note.workout_id === null ? null : workoutDate(note.workout_id)
        return (
          <li key={note.id}>
            <small>
              {dateFormat.format(new Date(note.created_at))}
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
