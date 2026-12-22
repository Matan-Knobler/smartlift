import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import Alternatives from './Alternatives'
import type { Alternative, Exercise, InjuryMark } from './types'
import './join.css'
import './injury.css'

type SwapDialogProps = {
  mark: InjuryMark
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  load: (exerciseId: number) => Promise<Alternative[]>
  onChoose: (exercise: Exercise) => void
  onClose: () => void
}

// During a workout: what to do instead of an exercise that loads an injured area
function SwapDialog({ mark, exercises, nameOf, load, onChoose, onClose }: SwapDialogProps) {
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
        <Alternatives mark={mark} exercises={exercises} nameOf={nameOf} load={load} note={t("swapUntilHealed")}
          action={t("swapChoose")} onAdd={onChoose} />
        <div className="confirm-actions">
          <button type="button" onClick={() => dialog.current?.close()}>{t("cancel")}</button>
        </div>
      </div>
    </dialog>
  )
}

export default SwapDialog
