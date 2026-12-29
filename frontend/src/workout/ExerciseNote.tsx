import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CoachNote } from '../shared/types'

type ExerciseNoteProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  // The exercise in the form. 0 while none is chosen
  exerciseId: number
}

// The coach's latest note about the exercise being done, in one small line. A tap shows all of a long one.
// The notes are asked for once per workout: the parent gives each workout a key of its own
function ExerciseNote({ request, exerciseId }: ExerciseNoteProps) {
  const { t } = useTranslation()
  const [notes, setNotes] = useState<CoachNote[]>([])
  // The note that is shown in full
  const [openId, setOpenId] = useState<number | null>(null)

  // An extra: if it fails, logging sets works as always
  useEffect(() => {
    request("/notes/exercises")
      .then((response) => response.json())
      .then((found: CoachNote[]) => setNotes(found))
      .catch(() => setNotes([]))
  }, [request])

  // The server sends one note per exercise, the latest
  const note = notes.find((item) => item.exercise_id === exerciseId)
  if (note === undefined) {
    return null
  }

  const open = openId === note.id
  // Opening the note counts as reading it
  function toggle(tapped: CoachNote) {
    setOpenId(open ? null : tapped.id)
    if (tapped.read_at !== null) return
    request(`/notes/${tapped.id}/read`, { method: "POST" })
      .then(() => setNotes((list) => list.map((item) => item.id === tapped.id ? { ...item, read_at: new Date().toISOString() } : item)))
      .catch(() => {})
  }

  return (
    <button type="button" className={open ? "exercise-tip open" : "exercise-tip"} aria-expanded={open}
      onClick={() => toggle(note)}>
      <strong>{t("coachTip")}</strong> <bdi>{note.text}</bdi>
    </button>
  )
}

export default ExerciseNote
