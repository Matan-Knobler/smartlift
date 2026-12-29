import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import '../shared/join.css'
import '../injuries/injury.css'

type SwapDialogProps = {
  // What can be done instead
  children: ReactNode
  // Another exercise stands in already, so there is nothing to cancel, only a window to close
  swapped: boolean
  onClose: () => void
}

// During a workout: the window that asks what to do instead of an exercise
function SwapDialog({ children, swapped, onClose }: SwapDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-label={t("swapTitle")}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <h2 className="injury-dialog-title">{t("swapTitle")}</h2>
        {children}
        <div className="confirm-actions">
          <button type="button" onClick={() => dialog.current?.close()}>{t(swapped ? "close" : "cancel")}</button>
        </div>
      </div>
    </dialog>
  )
}

export default SwapDialog
