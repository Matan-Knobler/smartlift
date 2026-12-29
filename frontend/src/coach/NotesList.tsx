import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CoachNote } from '../shared/types'
import './notes.css'

type NotesListProps = {
  notes: CoachNote[]
  // The name of the exercise a note points to, by id
  exerciseName: (exerciseId: number) => string | null
  // The trainee's side: a tap on a new note marks it read
  onRead?: (noteId: number) => void
  // The coach's side: shows what was read, and can delete
  onDelete?: (noteId: number) => Promise<unknown>
}

// Notes newest first, each with its date and, when it has one, what it is about
function NotesList({ notes, exerciseName, onRead, onDelete }: NotesListProps) {
  const { t, i18n } = useTranslation()
  // The note waiting for a second tap before it is deleted
  const [deleting, setDeleting] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const dateFormat = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric", year: "2-digit" })
  const dayFormat = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "numeric" })

  // "" for a general note
  function about(note: CoachNote) {
    const exercise = note.exercise_id === null ? null : exerciseName(note.exercise_id)
    const day = note.workout_started_at === null ? null : dayFormat.format(new Date(note.workout_started_at))
    if (exercise !== null && day !== null) return t("noteAboutBoth", { name: exercise, date: day })
    if (exercise !== null) return t("noteAboutExercise", { name: exercise })
    return day === null ? "" : t("noteAboutWorkout", { date: day })
  }

  function remove(noteId: number) {
    setFailed(false)
    onDelete?.(noteId).then(() => setDeleting(null)).catch(() => setFailed(true))
  }

  return (
    <ul className="notes-list">
      {notes.map((note) => {
        const subject = about(note)
        const unread = onRead !== undefined && note.read_at === null
        const body = (
          <>
            <small>
              {dateFormat.format(new Date(note.created_at))}
              {subject !== "" && ` · ${subject}`}
              {unread && <strong className="note-new">{t("noteNew")}</strong>}
            </small>
            <span className="note-text">{note.text}</span>
          </>
        )
        return (
          <li key={note.id} className={unread ? "unread" : undefined}>
            {unread ? <button type="button" className="note-open" onClick={() => onRead(note.id)}>{body}</button> : body}
            {onDelete && (
              <div className="note-footer">
                <small>{note.read_at === null ? t("noteNotRead") : t("noteWasRead")}</small>
                {deleting === note.id ? (
                  <>
                    <button type="button" className="link-button note-danger" onClick={() => remove(note.id)}>{t("noteDeleteSure")}</button>
                    <button type="button" className="link-button" onClick={() => setDeleting(null)}>{t("cancel")}</button>
                  </>
                ) : (
                  <button type="button" className="link-button" onClick={() => { setFailed(false); setDeleting(note.id) }}>{t("noteDelete")}</button>
                )}
                {failed && deleting === note.id && <small role="alert" className="error">{t("noteDeleteError")}</small>}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export default NotesList
