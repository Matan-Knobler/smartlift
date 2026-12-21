import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IMAGE_BASE, newClientId } from './api'
import { PROGRAM_LIMITS, type Alternative, type Exercise, type InjuryMark, type ProgramBody } from './types'
import { useUnsavedChanges } from './leaveGuard'
import ConfirmDialog from './ConfirmDialog'
import ExercisePicker from './ExercisePicker'
import InjuryTag from './InjuryTag'
import Stepper from './Stepper'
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

// What is being typed. The numbers stay text, like in the Stepper, so a box can be empty while typing
type DraftExercise = { key: string; exerciseId: number; sets: string; reps: string; weight: string; note: string }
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
        weight_kg: exercise.weight.trim() === "" ? null : Number(exercise.weight),
        note: exercise.note.trim() === "" ? null : exercise.note.trim(),
      })),
    })),
  }
}

// The same rules the server checks, so "Save" stays gray until the plan can be accepted.
// Returns the text key of the first thing missing, which the editor shows under the plan. null means it can be saved
function missingOf(body: ProgramBody): string | null {
  const whole = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max
  if (body.name === "") {
    return "programNeedName"
  }
  if (body.days.some((day) => day.name === "")) {
    return "programNeedDayName"
  }
  if (body.days.some((day) => day.exercises.length === 0)) {
    return "programNeedExercise"
  }
  const badNumbers = body.days.some((day) =>
    day.exercises.some((exercise) => !whole(exercise.sets, PROGRAM_LIMITS.sets) || !whole(exercise.reps, PROGRAM_LIMITS.reps))
  )
  if (badNumbers) {
    return "programNeedNumbers"
  }
  const badWeight = body.days.some((day) =>
    day.exercises.some((exercise) => exercise.weight_kg !== null && !(exercise.weight_kg >= 0 && exercise.weight_kg <= PROGRAM_LIMITS.weightKg))
  )
  return badWeight ? "programNeedWeight" : null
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

  const [marks, setMarks] = useState<Map<number, InjuryMark>>(new Map())
  // The plan as it was when the editor opened is the current one, and what is in it may stay
  const [kept] = useState(() => new Set(initial?.days.flatMap((day) => day.exercises.map((item) => item.exercise_id))))

  const loadMarks = useCallback(
    () =>
      request(`${traineePath}/programs/injury-marks`)
        .then((response) => response.json())
        .then((list: InjuryMark[]) => {
          setMarks(new Map(list.map((mark) => [mark.exercise_id, mark])))
          return list
        }),
    [request, traineePath]
  )
  const loadAlternatives = useCallback(
    (exerciseId: number): Promise<Alternative[]> =>
      request(`${traineePath}/exercises/${exerciseId}/alternatives`).then((response) => response.json()),
    [request, traineePath]
  )
  // A failure here shows no marks. The server still refuses, and saving asks for them again
  useEffect(() => {
    loadMarks().catch(() => {})
  }, [loadMarks])

  const byId = useMemo(() => new Map(exercises.map((exercise) => [exercise.id, exercise])), [exercises])
  const body = toBody(draft)
  const changed = JSON.stringify(body) !== opened
  // Every way out of the screen asks first while something is not saved
  useUnsavedChanges(changed)
  const missing = missingOf(body)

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
        : { ...day, exercises: [...day.exercises, { key: newClientId(), exerciseId: exercise.id, sets: "", reps: "", weight: "", note: "" }] }
    )
  }

  function save() {
    setSaving(true)
    setErrorKey(null)
    onSave(body)
      .catch(async (caught: Error) => {
        // An injury may have been marked since the editor opened, so ask again and show which exercise it is
        if (caught.message === "422") {
          const list = await loadMarks().catch(() => [])
          const added = body.days.flatMap((day) => day.exercises.map((item) => item.exercise_id)).filter((id) => !kept.has(id))
          if (list.some((mark) => !mark.caution && added.includes(mark.exercise_id))) {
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
      {draft.days.map((day) => (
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
          {day.exercises.map((exercise) => {
            const found = byId.get(exercise.exerciseId)
            const mark = marks.get(exercise.exerciseId)
            return (
              <div className="program-exercise" key={exercise.key}>
                <div className="program-exercise-head">
                  {found?.image_start && <img src={IMAGE_BASE + found.image_start} alt="" loading="lazy" />}
                  <b>{found === undefined ? "" : nameOf(found)}</b>
                  <button
                    className="program-remove"
                    aria-label={t("programRemoveExercise")}
                    onClick={() =>
                      changeDay(day.key, (current) => ({
                        ...current,
                        exercises: current.exercises.filter((other) => other.key !== exercise.key),
                      }))
                    }
                  >
                    ×
                  </button>
                </div>
                {mark && <InjuryTag areas={mark.areas} caution={mark.caution || kept.has(mark.exercise_id)} />}
                <div className="stepper-row">
                  <Stepper
                    label={t("programSets")}
                    value={exercise.sets}
                    onChange={(sets) => changeExercise(day.key, exercise.key, { sets })}
                    step={1}
                    max={PROGRAM_LIMITS.sets}
                    wholeNumbers
                  />
                  <Stepper
                    label={t("repsLabel")}
                    value={exercise.reps}
                    onChange={(reps) => changeExercise(day.key, exercise.key, { reps })}
                    step={1}
                    max={PROGRAM_LIMITS.reps}
                    wholeNumbers
                  />
                </div>
                <div className="stepper-row">
                  <Stepper
                    label={t("weightLabel")}
                    unit={t("kg")}
                    value={exercise.weight}
                    onChange={(weight) => changeExercise(day.key, exercise.key, { weight })}
                    step={2.5}
                    max={PROGRAM_LIMITS.weightKg}
                  />
                </div>
                <input
                  className="program-input program-note"
                  value={exercise.note}
                  maxLength={PROGRAM_LIMITS.note}
                  placeholder={t("programNote")}
                  aria-label={t("programNote")}
                  onChange={(event) => changeExercise(day.key, exercise.key, { note: event.target.value })}
                />
              </div>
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
        <button className="program-cancel" onClick={() => (changed ? setLeaving(true) : onClose())}>{t("cancel")}</button>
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
