import { lazy, Suspense, type ReactNode } from 'react'
import Greeting from './Greeting'
import InstallCard from './InstallCard'
import ReadinessPicker from './ReadinessPicker'
import RestTimer from './RestTimer'
import WeekCard from './WeekCard'
import WorkoutBar from './WorkoutBar'
import { useSummary } from '../history/useSummary'
import { WeekStrip, type WorkoutDay } from '../history/WeekStrip'
import InjuryStrip from '../injuries/InjuryStrip'
import type { PlanItem } from '../programs/plan'
import type { Plan } from '../programs/usePlan'
import { thisWeek } from '../shared/time'
import type { Exercise, Readiness, Workout, WorkoutSet } from '../shared/types'

const PlanCard = lazy(() => import('./PlanCard'))
// After a workout
const EffortCard = lazy(() => import('./EffortCard'))

type WorkoutScreenProps = {
  // null when nothing is running
  workout: Workout | null
  request: (path: string, options?: RequestInit) => Promise<Response>
  sets: WorkoutSet[]
  workoutSets: WorkoutSet[]
  countedSets: WorkoutSet[]
  volume: number
  weekWorkouts: WorkoutDay[]
  exercises: Exercise[]
  exerciseName: (id: number) => string
  displayName: (exercise: Exercise) => string
  // The latest record of all time, for the week card
  lastRecord: WorkoutSet | null
  setsVersion: number
  askEffort: number | null
  effortDone: () => void
  injuriesChanged: () => void
  workoutBusy: boolean
  startWorkout: () => void
  endWorkout: (atLastSet: boolean) => void
  markReadiness: (choice: Readiness) => void
  setWorkout: (workout: Workout) => void
  restEndsAt: number | null
  adjustRest: (seconds: number) => void
  stopRest: () => void
  plan: Plan
  hiddenIds: number[]
  // What the add form holds, for the program card
  exerciseId: string
  weight: string
  reps: string
  plannedPlace: PlanItem | null
  fillForm: (item: PlanItem, plannedWeight: number | null, plannedReps: number) => void
  showAddButton: () => void
  openLogged: (set: WorkoutSet) => void
  undoSwap: (item: PlanItem) => void
  setPickerOpen: (open: boolean) => void
  // The add set form, during a workout
  children: ReactNode
}

// The first screen, and the running workout
function WorkoutScreen({
  workout, request, sets, workoutSets, countedSets, volume, weekWorkouts, exercises, exerciseName, displayName,
  lastRecord, setsVersion, askEffort, effortDone, injuriesChanged, workoutBusy, startWorkout, endWorkout, markReadiness, setWorkout,
  restEndsAt, adjustRest, stopRest, plan, hiddenIds, exerciseId, weight, reps, plannedPlace, fillForm, showAddButton,
  openLogged, undoSwap, setPickerOpen, children,
}: WorkoutScreenProps) {
  // Read again after a delete, and when a workout ends
  const summary = useSummary(request, thisWeek()[0], `${setsVersion}:${workout?.id ?? 0}`, workout === null)
  // One card, placed twice: CSS shows the one that fits the width of the screen
  const weekCard = (
    <WeekCard weekWorkouts={weekWorkouts} summary={summary} record={lastRecord}
      recordName={lastRecord ? exerciseName(lastRecord.exercise_id) : ""} />
  )
  return (
    // One column on a phone. On a wide screen: a narrow side column with the overview,
    // and a wide main column with adding a set and the exercises
    <div className={workout ? "workout-layout running" : "workout-layout"}>
      <div className="workout-side">
        {/* During a workout only the workout is on the screen */}
        {!workout && <Greeting request={request} lastSetAt={sets.at(-1)?.created_at ?? null} />}
        {!workout && <WeekStrip workouts={weekWorkouts} />}
        {!workout && askEffort !== null && (
          <Suspense fallback={null}>
            <EffortCard key={askEffort} request={request} workoutId={askEffort} nameOf={exerciseName} onDone={effortDone} />
          </Suspense>
        )}
        {/* What hurts shows above the start button, and marking a new injury is right below it */}
        <InjuryStrip request={request} workoutRunning={workout !== null} nameOf={exerciseName} onChange={injuriesChanged}>
          <WorkoutBar
            workout={workout}
            busy={workoutBusy}
            volume={volume}
            setsDone={countedSets.length}
            onStart={startWorkout}
            onEnd={() => endWorkout(false)}
          />
        </InjuryStrip>
        {/* Only for someone who already saved a set: before that there is no reason to keep the site */}
        {!workout && sets.length > 0 && <InstallCard />}
        {!workout && weekCard}
      </div>
      <div className="workout-main">
        {/* Shown after each set until it's closed or the next set is added */}
        {restEndsAt !== null && <RestTimer endsAt={restEndsAt} onAdjust={adjustRest} onClose={stopRest} />}
        {/* Only during a workout, so the first screen is one button and not a form */}
        {children}
        {workout && (
          <Suspense fallback={null}>
            <PlanCard key={workout.id} request={request} workout={workout} plan={plan} hiddenIds={hiddenIds} onWorkout={setWorkout} sets={workoutSets} exercises={exercises}
              nameOf={displayName} formEmpty={exerciseId === "" && weight === "" && reps === ""}
              formExercise={exerciseId === "" ? null : Number(exerciseId)} formPosition={plannedPlace?.position ?? null}
              onFill={fillForm} onPicked={showAddButton} onOpen={openLogged} onUndoSwap={undoSwap}
              onWithout={() => { if (exerciseId === "") setPickerOpen(true) }} />
          </Suspense>
        )}
        {workout && (
          <div className="readiness">
            <ReadinessPicker readiness={workout.readiness} onMark={markReadiness} />
          </div>
        )}
        {/* The same card at the bottom on a phone, so it doesn't push the form down. CSS shows one of the two */}
        {!workout && (
          <div className="week-summary-bottom">
            {weekCard}
          </div>
        )}
      </div>
    </div>
  )
}

export default WorkoutScreen
