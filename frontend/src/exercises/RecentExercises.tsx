import { useTranslation } from 'react-i18next'
import { photoUrl } from './photos'
import type { Exercise } from '../shared/types'

type RecentExercisesProps = {
  // Newest first. null while they are loading
  exercises: Exercise[] | null
  nameOf: (exercise: Exercise) => string
  onSelect: (exercise: Exercise) => void
}

// What was done last, in one row above the areas. A tap chooses it at once: someone who did it last week
// doesn't need to read how it is done
function RecentExercises({ exercises, nameOf, onSelect }: RecentExercisesProps) {
  const { t } = useTranslation()
  if (exercises?.length === 0) return null

  return (
    <section className="recent" aria-label={t("recentTitle")} aria-busy={exercises === null}>
      <h2>{t("recentTitle")}</h2>
      <ul>
        {exercises?.map((exercise) => (
          <li key={exercise.id}>
            <button className="recent-exercise" onClick={() => onSelect(exercise)}>
              {exercise.image_start && <img src={photoUrl(exercise.image_start, "small")} alt="" />}
              <span>{nameOf(exercise)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default RecentExercises
