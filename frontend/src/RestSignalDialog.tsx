import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { canVibrate, isSignalOn, playSignal, prepareSound, setSignalOn, type RestSignal } from './restSignal'
import './join.css'

// Sound, vibration, both or neither when a rest is over. Each tap is saved at once, so there is nothing to confirm
function RestSignalDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [on, setOn] = useState({ sound: isSignalOn("sound"), vibration: isSignalOn("vibration") })
  const vibrates = canVibrate()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  function choose(signal: RestSignal, value: boolean) {
    setSignalOn(signal, value)
    setOn((current) => ({ ...current, [signal]: value }))
    if (!value) return
    // Played right away, so it is clear what was chosen and that it works on this phone
    if (signal === "sound") prepareSound()
    setTimeout(() => playSignal(signal), 100)
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="rest-signal-title"
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}
    >
      <div className="confirm-body">
        <h2 id="rest-signal-title">{t("restSignal")}</h2>
        <div>
          <label className="check-row">
            <input type="checkbox" checked={on.sound} onChange={(event) => choose("sound", event.target.checked)} />
            {t("restSound")}
          </label>
          {vibrates && (
            <label className="check-row">
              <input type="checkbox" checked={on.vibration} onChange={(event) => choose("vibration", event.target.checked)} />
              {t("restVibration")}
            </label>
          )}
        </div>
        <p className="form-hint">{t(vibrates ? "restSignalHint" : "restSignalHintNoVibration")}</p>
        <div className="confirm-actions">
          <button type="button" onClick={() => dialog.current?.close()}>{t("close")}</button>
        </div>
      </div>
    </dialog>
  )
}

export default RestSignalDialog
