import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { loadReader, readBarcode } from './readBarcode'
import { useBarcodeCamera } from './useBarcodeCamera'
import { validCode } from './validCode'
import type { BarcodeProduct, Food } from '../shared/types'

// What the product form opens with after a scan. note: why it is empty, if it is
export type Scanned = { barcode: string; product: BarcodeProduct | null; note: string }

type ScanScreenProps = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  foods: Food[]
  // A product that this user already saved
  onOwn: (food: Food) => void
  // Any other: to be checked and saved
  onNew: (scanned: Scanned) => void
  onClose: () => void
}

const WHY: Record<string, string> = { "404": "scanNotFound", "429": "scanTooMany" }

function ScanScreen({ request, foods, onOwn, onNew, onClose }: ScanScreenProps) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  // The code being looked up
  const [looking, setLooking] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const [message, setMessage] = useState<string | null>(null)
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    dialog.current?.showModal()
    // A failure shows when the first picture is read
    loadReader().catch(() => {})
    return () => { open.current = false }
  }, [])

  function found(code: string) {
    const own = foods.find((food) => food.barcode === code)
    if (own) return onOwn(own)
    setLooking(code)
    request(`/foods/barcode/${code}`)
      .then((response) => response.json())
      .then((product: BarcodeProduct) => { if (open.current) onNew({ barcode: code, product, note: "" }) })
      // Whatever went wrong, the product can still be typed in from the package
      .catch((error: Error) => { if (open.current) onNew({ barcode: code, product: null, note: WHY[error.message] ?? "scanNoAnswer" }) })
  }

  const { video, state } = useBarcodeCamera(looking === null, found)

  // For when the live camera doesn't manage: one sharp photo is often read when moving pictures aren't
  async function photo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setMessage(null)
    try {
      const picture = await createImageBitmap(file)
      const code = await readBarcode(picture, { x: 0, y: 0, width: picture.width, height: picture.height }, document.createElement("canvas"))
      if (!open.current) return
      if (code) found(code)
      else setMessage("scanNothingInPhoto")
    } catch {
      setMessage("scanPhotoFailed")
    }
  }

  function send(event: FormEvent) {
    event.preventDefault()
    if (looking !== null) return
    if (validCode(typed)) found(typed)
    else setMessage("scanWrongNumber")
  }

  const status = looking !== null ? "scanLooking"
    : state === "refused" ? "scanNoCamera"
      : state === "broken" ? "scanBroken"
        : state === "on" ? "scanHold" : "scanStarting"

  return (
    <dialog ref={dialog} className="picker" aria-labelledby="scan-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      <div className="food-amount">
        <div className="food-head">
          <h1 id="scan-title">{t("scanTitle")}</h1>
          <button type="button" className="nav-button" onClick={onClose}>{t("close")}</button>
        </div>
        {state !== "refused" && state !== "broken" && (
          <div className="scan-camera" hidden={looking !== null}>
            <video ref={video} playsInline muted />
            <i aria-hidden="true" />
          </div>
        )}
        <p role="status" className="scan-status">{t(status)}</p>
        {message && <p role="alert" className="error">{t(message)}</p>}
        <label className="scan-photo">
          {t("scanPhoto")}
          <input type="file" accept="image/*" capture="environment" disabled={looking !== null} onChange={photo} />
        </label>
        <form className="scan-type" onSubmit={send} noValidate>
          <input type="text" inputMode="numeric" dir="ltr" maxLength={14} autoComplete="off" value={typed}
            placeholder={t("scanType")} aria-label={t("scanType")}
            onChange={(event) => { setTyped(event.target.value.replace(/\D/g, "")); setMessage(null) }} />
          <button type="submit" className="food-small" disabled={typed === "" || looking !== null}>{t("scanFind")}</button>
        </form>
      </div>
    </dialog>
  )
}

export default ScanScreen
