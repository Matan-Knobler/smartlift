import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Thumb from './Thumb'
import type { Exercise } from './types'
import './swap.css'

type SwapTodayProps = {
  // The server's suggestions for this place in the plan, the best first. Stable, or it is asked again on every render
  load: () => Promise<number[]>
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  onChoose: (exercise: Exercise) => void
  // Opens the whole library
  onAll: () => void
  // Only when this place is already swapped
  onUndo?: () => void
}

// What to do instead of a planned exercise, for this workout only
function SwapToday({ load, exercises, nameOf, onChoose, onAll, onUndo }: SwapTodayProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [found, setFound] = useState<number[] | undefined>(undefined)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    load().then(setFound).catch(() => setFailed(true))
  }, [load])

  // The library on the phone can be up to an hour old, so an id may be unknown to it
  const options = (found ?? []).flatMap((id) => exercises.find((exercise) => exercise.id === id) ?? [])

  return (
    <div className="swap-today">
      <p>{t("swapTodayOnly")}</p>
      {failed && <p className="error" role="alert">{t("swapOptionsFailed")}</p>}
      {found === undefined && !failed && <p className="status">{t("loading")}</p>}
      {found !== undefined && options.length === 0 && <p>{t("swapNoOptions")}</p>}
      {options.length > 0 && (
        <ul>
          {options.map((exercise) => (
            <li key={exercise.id}>
              {/* The whole row is the button: easy to hit between sets */}
              <button type="button" className="swap-option" onClick={() => onChoose(exercise)}>
                <Thumb exercise={exercise} />
                <span className="swap-option-text">
                  <b>{nameOf(exercise)}</b>
                  {/* What it needs, because the usual reason to swap is that something is taken */}
                  {exercise.equipment && <span className="option-tag">{t(`equipment_${exercise.equipment}`)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="swap-all" onClick={onAll}>{t("swapAll")}</button>
      {onUndo && <button type="button" className="swap-all" onClick={onUndo}>{t("swapUndo")}</button>}
    </div>
  )
}

export default SwapToday
