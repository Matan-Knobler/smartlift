import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { canVibrate, isSignalOn, playSignal, prepareSound, restTone, setRestTone, setSignalOn, type RestSignal, type RestTone } from './restSignal'
import { moveChoice } from '../shared/radioKeys'
import '../shared/join.css'

// Sound, vibration, both or neither when a rest is over. Each tap is saved at once, so there is nothing to confirm
function RestSignalDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const dialog = useRef<HTMLDialogElement>(null)
  const [on, setOn] = useState({ sound: isSignalOn("sound"), vibration: isSignalOn("vibration") })
  const [tone, setTone] = useState(restTone)
  const vibrates = canVibrate()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  function choose(signal: RestSignal, value: boolean) {
    setSignalOn(signal, value)
    setOn((current) => ({ ...current, [signal]: value }))
    if (!value) return
    playNow(signal)
  }

  // Played right away, so it is clear what was chosen and that it works on this phone
  function playNow(signal: RestSignal) {
    // A sound waits until the browser is ready for it, which can take a moment with wireless headphones
    if (signal === "sound") prepareSound().then(() => playSignal(signal))
    else playSignal(signal)
  }

  function chooseTone(value: RestTone) {
    setRestTone(value)
    setTone(value)
    playNow("sound")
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
          {on.sound && (
            <div className="role-choice" role="radiogroup" aria-label={t("restTone")} onKeyDown={moveChoice}>
              {(["beep", "buzz"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={tone === value}
                  tabIndex={tone === value ? 0 : -1}
                  className={tone === value ? "role-option active" : "role-option"}
                  onClick={() => chooseTone(value)}
                >
                  {t(value === "beep" ? "restBeep" : "restBuzz")}
                </button>
              ))}
            </div>
          )}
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
