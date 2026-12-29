import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { newClientId } from '../shared/api'

const MAX_NOTE = 500

type NoteFormProps = {
  onSave: (text: string, clientId: string) => Promise<unknown>
  onClose: () => void
}

// One box for a note. It does not know what the note is about: the screen that opens it decides
function NoteForm({ onSave, onClose }: NoteFormProps) {
  const { t } = useTranslation()
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const ready = text.trim().length > 0
  // Saving the same text again after an error keeps the id, so the server saves it once
  const attempt = useRef({ text: "", id: "" })

  function save() {
    setSaving(true)
    setFailed(false)
    if (attempt.current.text !== text.trim()) attempt.current = { text: text.trim(), id: newClientId() }
    onSave(attempt.current.text, attempt.current.id)
      .then(onClose)
      .catch(() => { setFailed(true); setSaving(false) })
  }

  return (
    <div className="note-form">
      <textarea
        value={text}
        maxLength={MAX_NOTE}
        rows={3}
        placeholder={t("notePlaceholder")}
        aria-label={t("notePlaceholder")}
        onChange={(event) => setText(event.target.value)}
      />
      {failed && <p role="alert" className="error">{t("noteError")}</p>}
      <div className="note-form-buttons">
        <button className="primary-button" disabled={!ready || saving} onClick={save}>{t("noteSave")}</button>
        <button className="secondary-button" disabled={saving} onClick={onClose}>{t("cancel")}</button>
      </div>
    </div>
  )
}

export default NoteForm
