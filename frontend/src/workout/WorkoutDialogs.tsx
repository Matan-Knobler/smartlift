import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import SwapMore from './SwapMore'
import Alternatives from '../exercises/Alternatives'
import ExerciseDetails from '../exercises/ExerciseDetails'
import ExercisePicker, { type PickerInjuries } from '../exercises/ExercisePicker'
import type { useInjuries } from '../injuries/useInjuries'
import type { PlanItem } from '../programs/plan'
import FullScreen from '../shared/FullScreen'
import type { Exercise, ProgramBody, ProgramTemplate, Workout } from '../shared/types'

const StartChoice = lazy(() => import('../programs/StartChoice'))
const StartTemplate = lazy(() => import('../programs/StartTemplate'))
// Only when an exercise loads an injury
const SwapDialog = lazy(() => import('./SwapDialog'))
const SwapToday = lazy(() => import('./SwapToday'))

type WorkoutDialogsProps = {
  workout: Workout | null
  request: (path: string, options?: RequestInit) => Promise<Response>
  exercises: Exercise[]
  displayName: (exercise: Exercise) => string
  // The exercise in the form
  chosen: Exercise | undefined
  // Choosing what to do instead of it
  swapping: "options" | "all" | null
  setSwapping: (swapping: "options" | "all" | null) => void
  injured: ReturnType<ReturnType<typeof useInjuries>['marks']['get']>
  injuries: ReturnType<typeof useInjuries>
  libraryInjuries: PickerInjuries
  plannedPlace: PlanItem | null
  swappedPlace: PlanItem | null
  loadSwapOptions: () => Promise<number[]>
  swapUntilHealed: (blockedId: number, to: Exercise) => void
  swapToday: (item: PlanItem, to: Exercise) => void
  undoSwap: (item: PlanItem) => void
  // The exercise list and the ways to start a workout
  pickerOpen: boolean
  pickFirst: boolean
  askHow: boolean
  noProgram: boolean
  recentExercises: number[] | null
  alone: boolean
  setAlone: (alone: boolean) => void
  readyOpen: boolean
  setReadyOpen: (open: boolean) => void
  template: ProgramTemplate | null
  setTemplate: (template: ProgramTemplate | null) => void
  startTemplate: (body: ProgramBody) => Promise<void>
  handlePick: (exercise: Exercise) => void
  closePicker: () => void
  explaining: boolean
  setExplaining: (explaining: boolean) => void
}

// Everything a workout opens above the screen
function WorkoutDialogs({
  workout, request, exercises, displayName, chosen, swapping, setSwapping, injured, injuries, libraryInjuries,
  plannedPlace, swappedPlace, loadSwapOptions, swapUntilHealed, swapToday, undoSwap, pickerOpen, pickFirst, askHow,
  noProgram, recentExercises, alone, setAlone, readyOpen, setReadyOpen, template, setTemplate, startTemplate,
  handlePick, closePicker, explaining, setExplaining,
}: WorkoutDialogsProps) {
  const { t } = useTranslation()

  return (
    <>
      {swapping === "options" && injured && (
        <Suspense fallback={null}>
          <SwapDialog swapped={swappedPlace !== null} onClose={() => setSwapping(null)}>
            <Alternatives mark={injured} exercises={exercises} nameOf={displayName} load={injuries.loadAlternatives}
              note={t("swapUntilHealed")} action={t("swapChoose")} onAdd={(exercise) => swapUntilHealed(injured.exercise_id, exercise)}
              chosen={plannedPlace?.swap === "injury" ? chosen : undefined}>
              <SwapMore onAll={() => setSwapping("all")} onUndo={swappedPlace ? () => undoSwap(swappedPlace) : undefined} />
            </Alternatives>
          </SwapDialog>
        </Suspense>
      )}
      {swapping === "options" && !injured && plannedPlace && workout && (
        <Suspense fallback={null}>
          <SwapDialog swapped={swappedPlace !== null} onClose={() => setSwapping(null)}>
            <SwapToday load={loadSwapOptions} exercises={exercises} nameOf={displayName} onAll={() => setSwapping("all")}
              onChoose={(exercise) => swapToday(plannedPlace, exercise)}
              onUndo={swappedPlace ? () => undoSwap(swappedPlace) : undefined} />
          </SwapDialog>
        </Suspense>
      )}
      {swapping === "all" && (injured || plannedPlace) && workout && (
        // The server refuses what loads an injured area, so the library marks it here too
        <ExercisePicker exercises={exercises} nameOf={displayName} injuries={libraryInjuries}
          onSelect={(exercise) => {
            if (injured) swapUntilHealed(injured.exercise_id, exercise)
            else if (plannedPlace) swapToday(plannedPlace, exercise)
          }}
          onClose={() => setSwapping("options")} />
      )}
      {(pickerOpen || (pickFirst && !askHow)) && (
        <ExercisePicker
          exercises={exercises}
          nameOf={displayName}
          onSelect={handlePick}
          // Back to the question, for someone who came from it
          onClose={alone ? () => setAlone(false) : closePicker}
          recent={recentExercises}
          above={noProgram && (
            <button className="ready-link" onClick={() => setReadyOpen(true)}>
              <span>{t("startReady")}</span>
              <small>{t("startReadyAbout")}</small>
            </button>
          )}
          injuries={libraryInjuries}
        />
      )}
      {(askHow || readyOpen) && (
        <Suspense fallback={null}>
          <StartChoice request={request} asks={askHow} onAlone={() => setAlone(true)} onTemplate={setTemplate}
            onClose={askHow ? closePicker : () => setReadyOpen(false)} />
        </Suspense>
      )}
      {template !== null && workout && (
        <Suspense fallback={null}>
          <StartTemplate template={template} request={request} exercises={exercises} nameOf={displayName}
            onStart={startTemplate} onClose={() => setTemplate(null)} />
        </Suspense>
      )}
      {explaining && chosen && (
        <FullScreen label={displayName(chosen)} onBack={() => setExplaining(false)}>
          <ExerciseDetails exercise={chosen} nameOf={displayName} onBack={() => setExplaining(false)} />
        </FullScreen>
      )}
    </>
  )
}

export default WorkoutDialogs
