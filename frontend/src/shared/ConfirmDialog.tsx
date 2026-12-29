import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

type ConfirmDialogProps = {
  // What will happen, in one or two sentences
  text: string
  // The name of the action on the red button
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}

// A question the user must answer before something is ended or deleted
function ConfirmDialog({ text, confirmLabel, onConfirm, onClose }: ConfirmDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)

  // The browser's own dialog: Escape closes it, and the keyboard stays inside
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-label={confirmLabel}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <p>{text}</p>
        <div className="confirm-actions">
          {/* Cancel is first, so it gets the focus and Enter does not end anything by accident */}
          {/* onClose here too: the browser reports a close a moment later, and the back button could come in between */}
          <button autoFocus onClick={() => { dialog.current?.close(); onClose() }}>{t("cancel")}</button>
          <button className="danger-button" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  )
}

export default ConfirmDialog
