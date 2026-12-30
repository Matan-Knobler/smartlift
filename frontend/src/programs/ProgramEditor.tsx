import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { newClientId } from '../shared/api'
import { PROGRAM_LIMITS, type Exercise, type ProgramBody } from '../shared/types'
import { useUnsavedChanges } from '../shared/leaveGuard'
import { useInjuries } from '../injuries/useInjuries'
import ConfirmDialog from '../shared/ConfirmDialog'
import ExercisePicker from '../exercises/ExercisePicker'
import { useBackStep } from '../shared/useBackStep'
import ProgramExerciseCard, { type DraftExercise } from './ProgramExerciseCard'
import './programs.css'

type ProgramEditorProps = {
  // The plan to start from. null builds a new one
  initial: ProgramBody | null
  exercises: Exercise[]
  nameOf: (exercise: Exercise) => string
  // Where the plan goes. The screen that uses the editor decides, so the editor never needs to know who the user is.
  // A refusal is thrown, and its message is the status ("422"), like everywhere else
  onSave: (body: ProgramBody) => Promise<void>
  onClose: () => void
  request: (path: string) => Promise<Response>
  // Whose injuries count: "" for the user's own plan, "/trainees/7" when a coach builds it
  traineePath: string
}

type DraftDay = { key: string; name: string; exercises: DraftExercise[] }
type Draft = { name: string; days: DraftDay[] }

// The keys only tell React which row is which when one is removed. They never reach the server
function emptyDay(): DraftDay {
  return { key: newClientId(), name: "", exercises: [] }
}

function toDraft(plan: ProgramBody | null): Draft {
  if (plan === null) {
    return { name: "", days: [emptyDay()] }
  }
  return {
    name: plan.name,
    days: plan.days.map((day) => ({
      key: newClientId(),
      name: day.name,
      exercises: day.exercises.map((exercise) => ({
        key: newClientId(),
        exerciseId: exercise.exercise_id,
        sets: String(exercise.sets),
        reps: String(exercise.reps),
        repsMax: exercise.reps_max ? String(exercise.reps_max) : "",
        weight: exercise.weight_kg === null ? "" : String(exercise.weight_kg),
        note: exercise.note ?? "",
      })),
    })),
  }
}

// Empty boxes become null, which is how the plan says "left to the trainee"
function toBody(draft: Draft): ProgramBody {
  return {
    name: draft.name.trim(),
    days: draft.days.map((day) => ({
      name: day.name.trim(),
      exercises: day.exercises.map((exercise) => ({
        exercise_id: exercise.exerciseId,
        sets: Number(exercise.sets),
        reps: Number(exercise.reps),
        // Sent only for a range, so a server from before ranges still saves a plan with single numbers
        ...(exercise.repsMax.trim() === "" ? {} : { reps_max: Number(exercise.repsMax) }),
        weight_kg: exercise.weight.trim() === "" ? null : Number(exercise.weight),
        note: exercise.note.trim() === "" ? null : exercise.note.trim(),
      })),
    })),
  }
}

const whole = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max

// What is wrong with the numbers of one exercise, as a text key. null means nothing is
function wrongNumbers(exercise: ProgramBody["days"][number]["exercises"][number]): string | null {
  if (!whole(exercise.sets, PROGRAM_LIMITS.sets) || !whole(exercise.reps, PROGRAM_LIMITS.reps)) {
    return "programNeedNumbers"
  }
  const top = exercise.reps_max
  if (top != null && !(whole(top, PROGRAM_LIMITS.reps) && top > exercise.reps)) {
    return "programNeedRange"
  }
  const weight = exercise.weight_kg
  return weight !== null && !(weight >= 0 && weight <= PROGRAM_LIMITS.weightKg) ? "programNeedWeight" : null
}

// The same rules the server checks, so "Save" stays gray until the plan can be accepted.
// Returns the text key of the first thing missing, which the editor shows under the plan. null means it can be saved
function missingOf(body: ProgramBody): string | null {
  if (body.name === "") {
    return "programNeedName"
  }
  if (body.days.some((day) => day.name === "")) {
    return "programNeedDayName"
  }
  if (body.days.some((day) => day.exercises.length === 0)) {
    return "programNeedExercise"
  }
  return body.days.flatMap((day) => day.exercises).map(wrongNumbers).find((key) => key !== null) ?? null
}

// A new exercise gets the sets and reps of the one added before it: in this day, or else the last one of the plan.
// The weight and the note belong to one exercise, so they start empty
function newExercise(draft: Draft, dayKey: string, exerciseId: number): DraftExercise {
  const before = draft.days.find((day) => day.key === dayKey)?.exercises.at(-1)
    ?? draft.days.flatMap((day) => day.exercises).at(-1)
  return {
    key: newClientId(), exerciseId, weight: "", note: "",
    sets: before?.sets || "3",
    reps: before?.reps || "6",
    repsMax: before ? before.repsMax : "10",
  }
}

function ProgramEditor({ initial, exercises, nameOf, onSave, onClose, request, traineePath }: ProgramEditorProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(() => toDraft(initial))
  // What the plan looked like when the editor opened, to know if anything changed
  const [opened] = useState(() => JSON.stringify(toBody(toDraft(initial))))
  // The key of the day that the exercise list is open for. null means it is closed
  const [pickingFor, setPickingFor] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorKey, setErrorKey] = useState<string | null>(null)

  // The plan as it was when the editor opened is the current one, and what is in it may stay
  const [kept] = useState(() => new Set(initial?.days.flatMap((day) => day.exercises.map((item) => item.exercise_id))))

  const { marks, loadMarks, loadAlternatives } = useInjuries(request, traineePath)

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])
  const body = toBody(draft)
  const changed = JSON.stringify(body) !== opened
  // Every way out of the screen asks first while something is not saved
  useUnsavedChanges(changed)
  const missing = missingOf(body)

  function close() {
    if (changed) setLeaving(true)
    else onClose()
  }

  useBackStep(1, close)

  function changeDay(key: string, change: (day: DraftDay) => DraftDay) {
    setDraft((current) => ({ ...current, days: current.days.map((day) => (day.key === key ? change(day) : day)) }))
  }

  function changeExercise(dayKey: string, key: string, change: Partial<DraftExercise>) {
    changeDay(dayKey, (day) => ({
      ...day,
      exercises: day.exercises.map((exercise) => (exercise.key === key ? { ...exercise, ...change } : exercise)),
    }))
  }

  function addExercise(exercise: Exercise) {
    const dayKey = pickingFor
    setPickingFor(null)
    if (dayKey === null) {
      return
    }
    changeDay(dayKey, (day) =>
      day.exercises.length >= PROGRAM_LIMITS.exercisesPerDay
        ? day
        : { ...day, exercises: [...day.exercises, newExercise(draft, day.key, exercise.id)] }
    )
  }

  function save() {
    setSaving(true)
    setErrorKey(null)
    onSave(body)
      .catch(async (caught: Error) => {
        // An injury may have been marked since the editor opened, so ask again and show which exercise it is
        if (caught.message === "422") {
          const fresh = await loadMarks().catch(() => new Map())
          const added = body.days.flatMap((day) => day.exercises.map((item) => item.exercise_id)).filter((id) => !kept.has(id))
          if (added.some((id) => fresh.get(id)?.caution === false)) {
            setErrorKey("programRefusedInjury")
            return
          }
        }
        // 422: the server refused the shape. 409: two saves met. Anything else is a network or server problem
        setErrorKey(caught.message === "422" ? "programRefused" : caught.message === "409" ? "programChangedElsewhere" : "programSaveFailed")
      })
      .finally(() => setSaving(false))
  }

  return (
    <section className="program-editor">
      <input
        className="program-input program-title"
        value={draft.name}
        maxLength={PROGRAM_LIMITS.planName}
        placeholder={t("programName")}
        aria-label={t("programName")}
        onChange={(event) => setDraft({ ...draft, name: event.target.value })}
      />
      {draft.days.map((day, dayIndex) => (
        <div className="program-day" key={day.key}>
          <div className="program-day-head">
            <input
              className="program-input"
              value={day.name}
              maxLength={PROGRAM_LIMITS.dayName}
              placeholder={t("programDayName")}
              aria-label={t("programDayName")}
              onChange={(event) => changeDay(day.key, (current) => ({ ...current, name: event.target.value }))}
            />
            <button
              className="program-remove"
              aria-label={t("programRemoveDay")}
              disabled={draft.days.length === 1}
              onClick={() => setDraft({ ...draft, days: draft.days.filter((other) => other.key !== day.key) })}
            >
              ×
            </button>
          </div>
          {day.exercises.map((exercise, position) => {
            const found = byId.get(exercise.exerciseId)
            const mark = marks.get(exercise.exerciseId)
            const sent = body.days[dayIndex].exercises[position]
            return (
              <ProgramExerciseCard
                key={exercise.key}
                exercise={exercise}
                found={found}
                name={found === undefined ? "" : nameOf(found)}
                mark={mark}
                kept={mark !== undefined && kept.has(mark.exercise_id)}
                wrong={wrongNumbers(sent) !== null}
                onChange={(change) => changeExercise(day.key, exercise.key, change)}
                onRemove={() => changeDay(day.key, (current) => ({
                  ...current,
                  exercises: current.exercises.filter((other) => other.key !== exercise.key),
                }))}
              />
            )
          })}
          {/* The buttons disappear at the server's limit, so a plan it will refuse can't be built */}
          {day.exercises.length < PROGRAM_LIMITS.exercisesPerDay && (
            <button className="program-add" onClick={() => setPickingFor(day.key)}>
              <span aria-hidden="true">+</span>
              {t("programAddExercise")}
            </button>
          )}
        </div>
      ))}
      {draft.days.length < PROGRAM_LIMITS.days && (
        <button className="program-add" onClick={() => setDraft({ ...draft, days: [...draft.days, emptyDay()] })}>
          <span aria-hidden="true">+</span>
          {t("programAddDay")}
        </button>
      )}
      {/* Says why "Save" is gray, so nobody has to guess what a plan needs */}
      {missing !== null && <p className="program-missing">{t(missing)}</p>}
      {errorKey !== null && <p role="alert" className="error">{t(errorKey)}</p>}
      <div className="program-actions">
        <button className="primary-button" disabled={missing !== null || saving || !changed} onClick={save}>
          {saving ? t("programSaving") : t("programSave")}
        </button>
        <button className="program-cancel" onClick={close}>{t("cancel")}</button>
      </div>
      {pickingFor !== null && (
        <ExercisePicker exercises={exercises} nameOf={nameOf} onSelect={addExercise} onClose={() => setPickingFor(null)}
          injuries={{ marks, kept, loadAlternatives }} />
      )}
      {leaving && (
        <ConfirmDialog
          text={t("programLeaveText")}
          confirmLabel={t("programLeave")}
          onConfirm={onClose}
          onClose={() => setLeaving(false)}
        />
      )}
    </section>
  )
}

export default ProgramEditor
