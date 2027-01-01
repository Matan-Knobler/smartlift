import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import type { UnsentSet } from './useSetQueue'

type UnsentSetsProps = {
  // Oldest first, from every exercise
  sets: UnsentSet[]
  // They are on their way right now
  sending: boolean
  exerciseName: (id: number) => string
  onRetry: () => void
  onDiscard: (temporaryId: number) => void
}

// The sets that couldn't be sent. Shown until each one is saved or deleted
function UnsentSets({ sets, sending, exerciseName, onRetry, onDiscard }: UnsentSetsProps) {
  const { t } = useTranslation()
  return (
    <section className="unsent-sets">
      <p role="alert">{t("unsentSets")}</p>
      <ul>
        {sets.map(({ set, temporaryId }) => (
          <li key={temporaryId}>
            <span><bdi>{exerciseName(set.exercise_id)}</bdi> · <bdi>{describeSet(t, set.weight_kg, set.reps)}</bdi></span>
            <button type="button" className="unsent-delete" onClick={() => onDiscard(temporaryId)}>{t("setDelete")}</button>
          </li>
        ))}
      </ul>
      <button type="button" disabled={sending} onClick={onRetry}>{t("retry")}</button>
    </section>
  )
}

export default UnsentSets
