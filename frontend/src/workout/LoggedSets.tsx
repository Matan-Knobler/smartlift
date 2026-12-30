import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { describeSet } from '../shared/describeSet'
import { CHECK, TROPHY } from '../shared/icons'
import type { WorkoutSet } from '../shared/types'

type LoggedSetsProps = {
  // The sets of the exercise in the form, from this workout
  sets: WorkoutSet[]
  // Corrects the weight or reps
  onEdit: (set: WorkoutSet) => void
  onDelete: (set: WorkoutSet) => void
  // Marks a set as a warm-up, or back
  onWarmup: (set: WorkoutSet) => void
  // Checks a set from a video of it. Set only for exercises that have plates on a bar
  onFilm?: (set: WorkoutSet) => void
}

// What was already done in this exercise today, one small button per set.
// A tap opens what can be done with it, so a finger that slipped changes nothing
function LoggedSets({ sets, onEdit, onDelete, onWarmup, onFilm }: LoggedSetsProps) {
  const { t } = useTranslation()
  const [openId, setOpenId] = useState<number | null>(null)
  const open = sets.find((set) => set.id === openId)
  // Only the last set: that is the one that was just filmed
  const last = sets.findLast((set) => !set.warmup)

  return (
    <div className="logged">
      <ul className="logged-sets">
        {sets.map((set, index) => (
          // A negative id: still on its way to the server
          <li key={set.id}>
            <button type="button" disabled={set.id < 0} aria-expanded={set.id === openId}
              className={set.id < 0 ? "logged-set pending" : set.warmup ? "logged-set warmup" : "logged-set"}
              aria-label={`${t("setNumber", { number: index + 1 })}: ${describeSet(t, set.weight_kg, set.reps)}${set.warmup ? `, ${t("warmup")}` : ""}`}
              onClick={() => setOpenId(set.id === openId ? null : set.id)}>
              {set.warmup ? <small>{t("warmup")}</small> : (
                <svg className={set.is_record ? "record" : undefined} viewBox="0 0 24 24" width="14" height="14" fill="none"
                  stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={set.is_record ? TROPHY : CHECK} />
                </svg>
              )}
              {set.weight_kg === 0 ? <span><bdi>{set.reps}</bdi> {t("repsShort")}</span> : <bdi>{set.weight_kg} × {set.reps}</bdi>}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <div className="logged-actions">
          <button type="button" onClick={() => { onEdit(open); setOpenId(null) }}>{t("setEdit")}</button>
          <button type="button" onClick={() => { onWarmup(open); setOpenId(null) }}>
            {t(open.warmup ? "warmupOff" : "warmupOn")}
          </button>
          <button type="button" className="logged-delete" onClick={() => { onDelete(open); setOpenId(null) }}>{t("setDelete")}</button>
        </div>
      )}
      {onFilm && last && last.id > 0 && !open && (
        <button type="button" className="film-button" onClick={() => onFilm(last)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 7h12v10H3zM15 10l6-3v10l-6-3" />
          </svg>
          {t("videoCheckSet")}
        </button>
      )}
    </div>
  )
}

export default LoggedSets
