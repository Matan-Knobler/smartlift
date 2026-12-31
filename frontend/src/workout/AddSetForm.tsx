import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import ExerciseNote from './ExerciseNote'
import LastTime from './LastTime'
import LoggedSets from './LoggedSets'
import ReadyHint from './ReadyHint'
import RepRecordTry from './RepRecordTry'
import { photoUrl } from '../exercises/photos'
import InjuryTag from '../injuries/InjuryTag'
import type { useInjuries } from '../injuries/useInjuries'
import type { PlanItem } from '../programs/plan'
import type { Plan } from '../programs/usePlan'
import { withoutWarmups } from '../shared/groupByExercise'
import { needsWeight } from '../shared/needsWeight'
import { STRENGTH } from '../video/pose/family'
import { MAX_REPS, MAX_WEIGHT_KG } from '../shared/setNumbers'
import Stepper from '../shared/Stepper'
import type { Exercise, User, Workout, WorkoutSet } from '../shared/types'
import { usesDumbbells, weightLabel } from '../shared/weightLabel'

type AddSetFormProps = {
  user: User
  workout: Workout
  request: (path: string, options?: RequestInit) => Promise<Response>
  // The exercise in the form. "" means nothing chosen yet, and then chosen is undefined
  exerciseId: string
  chosen: Exercise | undefined
  exerciseName: (id: number) => string
  displayName: (exercise: Exercise) => string
  // Its place in the plan, and how many of the planned sets were done
  plannedPlace: PlanItem | null
  planned: Plan['items'][number] | null
  planDay: number | null
  // Set when the exercise loads an injured area
  mark: ReturnType<ReturnType<typeof useInjuries>['marks']['get']>
  chosenSets: WorkoutSet[]
  setsSaved: boolean
  hiddenIds: number[]
  setsVersion: number
  planVersion: number
  weight: string
  reps: string
  raise: { exerciseId: string; from: string } | null
  tryingRecord: boolean
  canAdd: boolean
  addHint: ReturnType<typeof import('../shared/setNumbers').missingInSet>
  addButtonRef: RefObject<HTMLButtonElement | null>
  setWeight: Dispatch<SetStateAction<string>>
  setReps: (reps: string) => void
  setRaise: (raise: { exerciseId: string; from: string } | null) => void
  setRecordTry: (recordTry: { exerciseId: string; weightKg: number } | null) => void
  setPickerOpen: (open: boolean) => void
  setExplaining: (explaining: boolean) => void
  setSwapping: (swapping: "options") => void
  setEditing: (set: WorkoutSet) => void
  startDelete: (set: WorkoutSet) => void
  setFilming: (set: WorkoutSet) => void
  toggleWarmup: (set: WorkoutSet) => void
  fillFromLastTime: (last: WorkoutSet[]) => void
  handleAdd: () => void
}

// Choosing an exercise during a workout, and adding a set of it
function AddSetForm({
  user, workout, request, exerciseId, chosen, exerciseName, displayName, plannedPlace, planned, planDay, mark,
  chosenSets, setsSaved, hiddenIds, setsVersion, planVersion, weight, reps, raise, tryingRecord, canAdd, addHint,
  addButtonRef, setWeight, setReps, setRaise, setRecordTry, setPickerOpen, setExplaining, setSwapping, setEditing,
  startDelete, toggleWarmup, fillFromLastTime, handleAdd, setFilming,
}: AddSetFormProps) {
  const { t } = useTranslation()

  return (
    <div className="add-form">
      <div className="exercise-row">
        {/* Looks like a field, but opens the full exercise list */}
        <div className="exercise-line-row">
          {chosen?.image_start && (
            <button type="button" className="exercise-photo-button" aria-label={`${t("howTo")}: ${displayName(chosen)}`}
              onClick={() => setExplaining(true)}>
              <img className="exercise-photo" src={photoUrl(chosen.image_start, "small")} alt="" />
              <span aria-hidden="true">{t("howToShort")}</span>
            </button>
          )}
          <button className="exercise-choice" onClick={() => setPickerOpen(true)}>
            <span>
              {exerciseId === "" ? t("chooseExercise") : exerciseName(Number(exerciseId))}
              {planned && <small>{t("programSetsDone", { done: planned.done, sets: planned.sets })}</small>}
            </span>
            {/* Shows that this opens another screen */}
            <svg className="exercise-choice-arrow" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          {plannedPlace && !mark && (
            <button type="button" className="swap-button" onClick={() => setSwapping("options")}>{t("swapButton")}</button>
          )}
        </div>
        {mark && (
          <div className="injury-now">
            <InjuryTag areas={mark.areas} caution={mark.caution} />
            <button className="injury-link" onClick={() => setSwapping("options")}>{t("swapButton")}</button>
          </div>
        )}
      </div>
      {/* The words in the keys: a workout and an exercise can have the same number, and keys side by side must differ */}
      {user.role === "trainee" && (
        <ExerciseNote key={`note-${workout.id}`} request={request} exerciseId={Number(exerciseId)} />
      )}
      {chosenSets.length > 0 && (
        <LoggedSets key={`sets-${exerciseId}`} sets={chosenSets} onEdit={setEditing} onDelete={startDelete} onWarmup={toggleWarmup}
          onFilm={chosen && STRENGTH.includes(chosen.category) ? setFilming : undefined} />
      )}
      {exerciseId !== "" && (
        <LastTime request={request} exerciseId={exerciseId} workoutId={workout.id}
          setsDone={withoutWarmups(chosenSets).length} onLoaded={fillFromLastTime}
          hiddenIds={hiddenIds} version={setsVersion}
          onPick={(set) => {
            setWeight(String(set.weight_kg))
            setReps(String(set.reps))
          }} />
      )}
      {exerciseId !== "" && (
        <ReadyHint request={request} exerciseId={exerciseId} workout={workout}
          setsDone={withoutWarmups(chosenSets).length} version={`${planVersion}:${setsVersion}`}
          onPick={(kind, liftedKg, nextReps) => {
            setWeight(String(liftedKg))
            setReps(String(nextReps))
            setRaise(kind === "weight" ? { exerciseId, from: String(liftedKg) } : null)
          }} />
      )}
      {/* Weight and reps of nothing in particular would only be in the way */}
      {exerciseId !== "" && (
        <>
          {/* The boxes have no visible names here. The weight box names itself, so a screen reader skips this */}
          {usesDumbbells(chosen) && <p className="weight-of-one" aria-hidden="true">{weightLabel(t, chosen)}</p>}
          <div className="stepper-row">
            <Stepper label={weightLabel(t, chosen)} unit={t("kg")} value={weight} onChange={setWeight} step={2.5} max={MAX_WEIGHT_KG}
              placeholder={chosen !== undefined && needsWeight(chosen) ? "–" : undefined}
              nudge={raise?.exerciseId === exerciseId && raise.from === weight} />
            <Stepper label={t("repsLabel")} unit={t("repsUnit")} value={reps} onChange={setReps} step={1} max={MAX_REPS} wholeNumbers />
          </div>
          <button ref={addButtonRef} className="primary-button" onClick={handleAdd} disabled={!canAdd}>
            {t(tryingRecord ? "repRecordAdd" : "addButton")}
          </button>
          {/* Says what is still missing, so a grayed-out button never looks broken */}
          {addHint !== null && <p className="form-hint">{t(addHint)}</p>}
          {chosen && planned && planned.sets > 1 && planned.done === planned.sets - 1 && setsSaved && (
            <RepRecordTry request={request} exercise={chosen} setsDone={planned.done}
              version={`${planVersion}:${setsVersion}:${workout.readiness}`} trying={tryingRecord}
              onTry={(weightKg) => {
                setRecordTry(weightKg === null ? null : { exerciseId, weightKg })
                if (weightKg !== null) setWeight(String(weightKg))
              }} />
          )}
        </>
      )}
      {/* A program shows what is next. Without one, this is the way on */}
      {chosenSets.length > 0 && planDay === null && (
        <button type="button" className="plan-link" onClick={() => setPickerOpen(true)}>+ {t("programAddExercise")}</button>
      )}
    </div>
  )
}

export default AddSetForm
