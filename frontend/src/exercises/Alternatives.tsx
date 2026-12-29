import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import InjuryTag from '../injuries/InjuryTag'
import Thumb from './Thumb'
import type { Alternative, Exercise, InjuryMark } from '../shared/types'

type AlternativesProps = {
  mark: InjuryMark
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  load: (exerciseId: number) => Promise<Alternative[]>
  onAdd: (exercise: Exercise) => void
  // Another line under the tag, and another name on the button. Left out, it is about adding to a plan
  note?: string
  action?: string
  // What stands in for the exercise already. It is marked instead of offered again
  chosen?: Exercise
  // Other things to do, under the list. Shown also when there is no list
  children?: ReactNode
}

// Shown instead of the "add" button of a blocked exercise: why, and what to add instead
function Alternatives({ mark, exercises, nameOf, load, onAdd, note, action, chosen, children }: AlternativesProps) {
  const { t } = useTranslation()
  // undefined until the server answers
  const [found, setFound] = useState<Alternative[] | undefined>(undefined)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    load(mark.exercise_id).then(setFound).catch(() => setFailed(true))
  }, [load, mark.exercise_id])

  return (
    <section className="details-card injury-alternatives">
      <InjuryTag areas={mark.areas} caution={mark.caution} />
      <p>{note ?? t("injuryCannotAdd")}</p>
      {/* Chosen from the whole library, so it has no row in the list to mark */}
      {chosen && found !== undefined && !found.some((item) => item.exercise_id === chosen.id) && (
        <p><b>{t("swapNow", { name: nameOf(chosen) })}</b></p>
      )}
      {failed && <p className="error">{t("injuryAlternativesFailed")}</p>}
      {found === undefined && !failed && <p className="status">{t("loading")}</p>}
      {found?.length === 0 && <p>{t("injuryNoAlternative")}</p>}
      {found !== undefined && found.length > 0 && (
        <>
          {/* The swap window has a title that says it already */}
          {note === undefined && <h2>{t("injuryInstead")}</h2>}
          <ul>
            {found.map((item) => {
              const exercise = exercises.find((one) => one.id === item.exercise_id)
              // The library on the phone can be up to an hour old, so an id may be unknown to it
              if (exercise === undefined) return null
              return (
                <li key={item.exercise_id}>
                  <Thumb exercise={exercise} />
                  <span className="injury-alternative-text">
                    <b>{nameOf(exercise)}</b>
                    {item.caution && <InjuryTag areas={mark.areas} caution />}
                    {item.other_muscle && <span className="option-tag">{t("injuryOtherMuscle", { muscle: t(`muscle_${exercise.primary_muscle}`) })}</span>}
                  </span>
                  {exercise.id === chosen?.id
                    ? <b className="injury-chosen">{t("swapChosen")}</b>
                    : <button className="program-add" onClick={() => onAdd(exercise)}>{action ?? t("injuryAdd")}</button>}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {children}
      {found !== undefined && found.length > 0 && <p className="injury-advice">{t("injuryNotMedical")}</p>}
    </section>
  )
}

export default Alternatives
