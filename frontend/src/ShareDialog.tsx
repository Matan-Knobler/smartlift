import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

type ShareDialogProps = {
  // The full address a trainee opens, /join/K7M4-PX2R included
  link: string
  onClose: () => void
}

// The coach's link as a QR code to scan, and as text to copy for someone who isn't in the room
function ShareDialog({ link, onClose }: ShareDialogProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)

  // The browser's own dialog: Escape closes it, and the keyboard stays inside
  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function copy() {
    try {
      // Without HTTPS (a phone on plain Wi-Fi) navigator.clipboard doesn't exist and this throws
      await navigator.clipboard.writeText(link)
      setCopyFailed(false)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopyFailed(true)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="requests-dialog"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="requests-dialog-body share-body">
        <header>
          <h2 id="share-title">{t("shareTitle")}</h2>
          <button className="text-button" onClick={() => dialog.current?.close()} aria-label={t("close")}>✕</button>
        </header>
        <p>{t("shareHint")}</p>
        {/* Dark on white with a quiet margin: the combination cameras read fastest */}
        <QRCodeSVG className="share-qr" value={link} size={200} level="M" marginSize={4} bgColor="#ffffff" fgColor="#0b1f22" role="img" aria-label={t("qrLabel")} />
        <code dir="ltr">{link}</code>
        <button className="pill-button" onClick={copy}>{copied ? t("copied") : t("copyLink")}</button>
        {copyFailed && <p role="status" className="share-failed">{t("copyFailed")}</p>}
      </div>
    </dialog>
  )
}

export default ShareDialog
