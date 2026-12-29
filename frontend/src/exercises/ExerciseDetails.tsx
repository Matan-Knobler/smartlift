import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from '../shared/api'
import { photoUrl } from './photos'
import type { Exercise } from '../shared/types'

// The drawing of the body is a quarter of the app's code, so it comes only when an exercise is opened
const MuscleMap = lazy(() => import('./MuscleMap'))

// What GET /exercises/{id} returns: everything the list has, plus the long fields
type ExerciseDetail = Exercise & {
  secondary_muscles: string[]
  level: string
  instructions: string[]
  // Empty for exercises that were not translated yet
  instructions_he: string[]
}

type ExerciseDetailsProps = {
  exercise: Exercise
  nameOf: (exercise: Exercise) => string
  // Missing when there is nothing to add the exercise to, like when it is opened from a plan
  onAdd?: () => void
  addLabel?: string
  onBack: () => void
  // Shown under the tags, like an injury warning
  notice?: ReactNode
}

function ExerciseDetails({ exercise, nameOf, onAdd, addLabel, onBack, notice }: ExerciseDetailsProps) {
  const { t, i18n } = useTranslation()
  // null until the server answers. Name and pictures come from the list, so they show at once
  const [details, setDetails] = useState<ExerciseDetail | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    apiFetch(`/exercises/${exercise.id}`)
      .then((response) => {
        // fetch only fails when there's no answer at all, so a 404 has to be turned into an error
        if (!response.ok) {
          throw new Error()
        }
        return response.json()
      })
      .then((data) => setDetails(data))
      .catch(() => setFailed(true))
  }, [exercise.id])

  return (
    // Opens on top of the list, so going back keeps the area, filter and scroll as they were
    <div className="details">
      <div className="details-photos">
        {exercise.image_start && <img src={photoUrl(exercise.image_start, "large")} alt="" />}
        {exercise.image_end && <img src={photoUrl(exercise.image_end, "large")} alt="" />}
        <button className="nav-button details-back" onClick={onBack}>
          <svg aria-hidden="true" className="back-arrow" width="20" height="20" viewBox="0 0 24 24"
            fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
          {t("back")}
        </button>
      </div>

      <div className="details-body">
        <h1>{nameOf(exercise)}</h1>
        {/* Muscle, equipment and level as tags, the same tags as in the exercise list */}
        <div className="details-tags">
          <span className="option-tag">{t(`muscle_${exercise.primary_muscle}`)}</span>
          {exercise.equipment && <span className="option-tag">{t(`equipment_${exercise.equipment}`)}</span>}
          {details && <span className="option-tag">{t(`level_${details.level}`)}</span>}
        </div>

        {notice}

        {failed && <p className="error">{t("detailsError")}</p>}

        {details && (
          <>
            <section className="details-card">
              <Suspense fallback={<div className="muscle-map" />}>
                <MuscleMap primary={details.primary_muscle} secondary={details.secondary_muscles} />
              </Suspense>
              <div className="legend">
                <span className="legend-item">
                  <span className="legend-dot" />
                  {t("primaryMuscle")}: {t(`muscle_${details.primary_muscle}`)}
                </span>
                {details.secondary_muscles.length > 0 && (
                  <span className="legend-item">
                    <span className="legend-dot legend-dot-faded" />
                    {t("secondaryMuscles")}:{" "}
                    {details.secondary_muscles.map((muscle) => t(`muscle_${muscle}`)).join(", ")}
                  </span>
                )}
              </div>
            </section>

            {details.instructions.length > 0 && (() => {
              // Hebrew steps when the app is in Hebrew and this exercise has them. Otherwise the English ones,
              // with a note, so the screen never shows a language the person didn't expect without saying so
              const hebrew = i18n.language === "he" && details.instructions_he.length > 0
              const steps = hebrew ? details.instructions_he : details.instructions
              return (
                <section>
                  <h2>{t("howTo")}</h2>
                  {i18n.language === "he" && !hebrew && <p className="details-note">{t("instructionsEnglishOnly")}</p>}
                  <ol className="steps" dir={hebrew ? "rtl" : "ltr"} lang={hebrew ? "he" : "en"}>
                    {steps.map((step, index) => (
                      <li key={index}>{step}</li>
                    ))}
                  </ol>
                </section>
              )
            })()}
          </>
        )}
      </div>

      {/* Stays at the bottom of the screen while the instructions scroll */}
      {onAdd && (
        <div className="details-action">
          <button className="primary-button" onClick={onAdd}>
            {addLabel ?? t("addToWorkout")}
          </button>
        </div>
      )}
    </div>
  )
}

export default ExerciseDetails