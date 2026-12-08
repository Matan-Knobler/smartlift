import { useTranslation } from 'react-i18next'
import { describeSet } from './describeSet'
import { TROPHY } from './icons'
import type { WorkoutSet } from './types'

type RecordToastProps = {
  record: WorkoutSet
  exercise: string
}

// A new record: a short notice that hides by itself
function RecordToast({ record, exercise }: RecordToastProps) {
  const { t } = useTranslation()
  return (
    <div className="record-toast" role="status">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TROPHY} /></svg>
      {t("newRecord", { exercise, details: describeSet(t, record.weight_kg, record.reps) })}
    </div>
  )
}

export default RecordToast
