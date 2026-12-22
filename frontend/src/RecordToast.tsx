import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from './describeSet'
import { TROPHY } from './icons'
import type { WorkoutSet } from './types'

type RecordToastProps = {
  record: WorkoutSet
  exercise: string
  // This set also reached the user's goal in the exercise, which is the bigger news
  goal: boolean
  // Called when the notice has been on screen long enough
  onClose: () => void
}

const SHOW_MS = 4000

// A new record or a goal that was reached: a short notice that hides by itself
function RecordToast({ record, exercise, goal, onClose }: RecordToastProps) {
  const { t } = useTranslation()
  // The timer belongs to the notice itself: it is cancelled when the notice goes away, and a second
  // record (a new `key` in App) starts its own full 4 seconds instead of inheriting the old timer
  useEffect(() => {
    const id = setTimeout(onClose, SHOW_MS)
    return () => clearTimeout(id)
  }, [onClose])
  return (
    <div className="record-toast" role="status">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TROPHY} /></svg>
      {t(goal ? "goalReached" : "newRecord", { exercise, details: describeSet(t, record.weight_kg, record.reps) })}
    </div>
  )
}

export default RecordToast
