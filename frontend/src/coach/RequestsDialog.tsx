import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import Email from './Email'
import type { CoachLink } from '../shared/types'

type RequestsDialogProps = {
  requests: CoachLink[]
  onAccept: (link: CoachLink) => void
  onDecline: (link: CoachLink) => void
  onClose: () => void
}

// Everyone waiting for an answer, in a window that scrolls inside, so ten requests
// take the same room on the coach's screen as one
function RequestsDialog({ requests, onAccept, onDecline, onClose }: RequestsDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)

  // The browser's own dialog: Escape closes it, and the keyboard stays inside
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="requests-dialog"
      aria-labelledby="requests-title"
      onClose={onClose}
      // The dialog itself is only clicked outside its content, on the dark part
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="requests-dialog-body">
        <header>
          <h2 id="requests-title">{t("joinRequests", { count: requests.length })}</h2>
          <button className="text-button" onClick={() => dialog.current?.close()} aria-label={t("close")}>✕</button>
        </header>
        <ul>
          {requests.map((link) => (
            <li key={link.id}>
              <Email address={link.email} />
              <button className="pill-button" onClick={() => onAccept(link)}>{t("accept")}</button>
              <button className="text-button" onClick={() => onDecline(link)}>{t("decline")}</button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}

export default RequestsDialog
