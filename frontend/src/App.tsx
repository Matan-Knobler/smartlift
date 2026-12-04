import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import ExercisePicker, { type Exercise } from './ExercisePicker'
import LoginForm, { type User } from './LoginForm'
import SignUpForm from './SignUpForm'
import Logo from './Logo'
import Welcome from './Welcome'
import Stepper from './Stepper'
import WorkoutTimer from './WorkoutTimer'
import RestTimer from './RestTimer'
import StillTrainingCheck from './StillTrainingCheck'

type WorkoutSet = {
  id: number
  exercise_id: number
  weight_kg: number
  reps: number
  workout_id: number
  // When the server saved it (UTC)
  created_at: string
}

type Workout = {
  id: number
  // Times as the server sends them: text in UTC, e.g. "2026-12-04T12:00:00Z"
  started_at: string
  // null while the workout is still going
  ended_at: string | null
  // null means a normal day
  readiness: Readiness | null
}

// The same values the server accepts. Nothing marked means a normal day
type Readiness = "tired" | "sick" | "poor_sleep" | "injured"
const READINESS_OPTIONS: Readiness[] = ["tired", "sick", "poor_sleep", "injured"]

// Puts the sets of each exercise together, in the order each exercise was first done.
// Returns [exerciseId, sets] pairs, so the screen can draw one card per exercise
function groupByExercise(list: WorkoutSet[]) {
  const groups = new Map<number, WorkoutSet[]>()
  for (const set of list) {
    const group = groups.get(set.exercise_id)
    if (group === undefined) {
      groups.set(set.exercise_id, [set])
    } else {
      group.push(set)
    }
  }
  return [...groups.entries()]
}

// Rest between sets: 90 seconds to start with, and never shorter than 15 or longer than 10 minutes
const DEFAULT_REST_SECONDS = 90
const MIN_REST_SECONDS = 15
const MAX_REST_SECONDS = 600

// The rest length chosen last time, saved in the browser like the language
function savedRestSeconds() {
  const saved = Number(localStorage.getItem("restSeconds"))
  return saved >= MIN_REST_SECONDS && saved <= MAX_REST_SECONDS ? saved : DEFAULT_REST_SECONDS
}

// The reason a request failed when the server no longer accepts the login.
// The screen has already gone back to the login form, so no other error message is shown on top
const SESSION_EXPIRED = "sessionExpired"

function App() {
  const { t, i18n } = useTranslation()
  // null means nobody is logged in, so a login or sign-up form is shown
  const [user, setUser] = useState<User | null>(null)
  // The readiness choices stay folded away until "Not a normal day?" is tapped
  const [readinessOpen, setReadinessOpen] = useState(false)
  // True until the server answers whether the cookie is still valid, so the
  // login form doesn't flash for someone who is already logged in
  const [checkingLogin, setCheckingLogin] = useState(true)
  // Which form a logged-out visitor sees
  const [showSignUp, setShowSignUp] = useState(false)
  const [sets, setSets] = useState<WorkoutSet[]>([])
  // The workout that is running now, or null when none is
  const [workout, setWorkout] = useState<Workout | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  // A translation key, not the text itself, so the message follows a language switch
  const [error, setError] = useState<string | null>(null)
  // The set waiting to be deleted. Kept for a few seconds so the delete can be undone
  const [pendingDelete, setPendingDelete] = useState<WorkoutSet | null>(null)
  // A ref, not state: the timer id is never shown, so changing it shouldn't redraw the screen
  const deleteTimer = useRef<number | null>(null)
  // Kept as text like the number inputs: "" means nothing chosen yet
  const [exerciseId, setExerciseId] = useState("")
  const [pickerOpen, setPickerOpen] = useState(false)
  // Number inputs are kept as text: an empty box ("") must stay different from 0
  const [weight, setWeight] = useState("")
  const [reps, setReps] = useState("")
  // True while a set is on its way to the server. The state grays out the button;
  // the ref blocks a second tap at once, since state only changes on the next redraw
  const [adding, setAdding] = useState(false)
  const addingNow = useRef(false)
  // The same for starting and ending a workout
  const [workoutBusy, setWorkoutBusy] = useState(false)
  // When the current rest ends, as a Date.now() time. null when no rest is counting
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null)
  // How long a rest is. A function, so the browser storage is read once and not on every redraw
  const [restSeconds, setRestSeconds] = useState(savedRestSeconds)

  const nextLanguage = i18n.language === "he" ? "en" : "he"

  // Ask the server once whether the browser still holds a valid login cookie
  useEffect(() => {
    apiFetch("/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setUser(data))
      .catch(() => setError("loadError"))
      .finally(() => setCheckingLogin(false))
  }, [])

  // useCallback keeps the same function between redraws, so the effect below can list it
  // as a dependency without running again on every redraw. [] = nothing it uses ever changes
  // (state setters and refs stay the same for the whole life of the component)

  // Clears everything that belongs to the logged-in user, so the next person on this phone starts clean.
  // message: a translation key to show on the login screen, or null for none
  const resetToLoggedOut = useCallback((message: string | null) => {
    if (deleteTimer.current !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
    }
    setPendingDelete(null)
    setUser(null)
    setSets([])
    setWorkout(null)
    setExercises([])
    setExerciseId("")
    setWeight("")
    setReps("")
    setPickerOpen(false)
    setRestEndsAt(null)
    setError(message)
  }, [])

  // Every answer to a logged-in request passes through here before it is used
  const checkResponse = useCallback(
    (response: Response) => {
      // 401: the login cookie expired or is no longer accepted, so the user has to log in again
      if (response.status === 401) {
        resetToLoggedOut(SESSION_EXPIRED)
        throw new Error(SESSION_EXPIRED)
      }
      // fetch only fails on network errors, so a 4xx/5xx answer must be turned into an error here
      if (!response.ok) {
        throw new Error()
      }
      return response
    },
    [resetToLoggedOut]
  )

  // Builds a .catch handler that shows the given message,
  // unless the session expired and the login screen already says so
  const showError = useCallback(
    (key: string) => (caught: Error) => {
      if (caught.message !== SESSION_EXPIRED) {
        setError(key)
      }
    },
    []
  )

  // Asks the server which workout is running. Used after login, and whenever the server
  // may have started one by itself (the first set of a workout starts it)
  const loadCurrentWorkout = useCallback(() => {
    apiFetch("/workouts/current")
      .then(checkResponse)
      .then((response) => response.json())
      .then((data) => setWorkout(data))
      .catch(showError("loadError"))
  }, [checkResponse, showError])

  // Load the sets and the exercise list whenever someone logs in.
  // The other dependencies never change, so in practice this runs when user changes
  useEffect(() => {
    if (user === null) {
      return
    }
    // Checked before reading: an error answer is an object, not a list, and using it as a list crashed the whole page
    apiFetch("/sets")
      .then(checkResponse)
      .then((response) => response.json())
      .then((data) => setSets(data))
      .catch(showError("loadError"))
      .finally(() => setLoading(false))
    apiFetch("/exercises")
      .then(checkResponse)
      .then((response) => response.json())
      .then((data) => setExercises(data))
      .catch(showError("loadError"))
    loadCurrentWorkout()
  }, [user, checkResponse, showError, loadCurrentWorkout])

  function startWorkout() {
    setWorkoutBusy(true)
    apiFetch("/workouts", { method: "POST" })
      .then((response) => {
        // 409: one is already running, e.g. started on another phone. Show that one
        if (response.status === 409) {
          loadCurrentWorkout()
          return
        }
        return checkResponse(response).json().then((data) => setWorkout(data))
      })
      .then(() => setError(null))
      .catch(showError("startError"))
      .finally(() => setWorkoutBusy(false))
  }

  // Marks how the day feels. Choosing the marked option again clears it back to a normal day
  function markReadiness(choice: Readiness) {
    if (workout === null) {
      return
    }
    const readiness = workout.readiness === choice ? null : choice
    apiFetch(`/workouts/${workout.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ readiness }),
    })
      .then(checkResponse)
      .then((response) => response.json())
      .then((updated) => {
        setWorkout(updated)
        setReadinessOpen(false)
        setError(null)
      })
      .catch(showError("readinessError"))
  }

  // atLastSet: true when the answer to "Still training?" was "I'm done",
  // so the workout ends at its last set and not now
  function endWorkout(atLastSet: boolean) {
    if (workout === null) {
      return
    }
    setWorkoutBusy(true)
    const query = atLastSet ? "?at_last_set=true" : ""
    apiFetch(`/workouts/${workout.id}/end${query}`, { method: "POST" })
      .then(checkResponse)
      .then(() => {
        setWorkout(null)
        // No rest to count once the workout is over
        setRestEndsAt(null)
        setError(null)
      })
      .catch(showError("endError"))
      .finally(() => setWorkoutBusy(false))
  }

  // Hebrew when we have it, otherwise the English name from the library
  function displayName(exercise: Exercise) {
    return i18n.language === "he" && exercise.name_he ? exercise.name_he : exercise.name
  }

  function exerciseName(id: number) {
    const found = exercises.find((exercise) => exercise.id === id)
    return found === undefined ? "" : displayName(found)
  }

  function handlePick(exercise: Exercise) {
    setExerciseId(String(exercise.id))
    setPickerOpen(false)
  }

  function handleLogin(loggedInUser: User) {
    // Shows "loading" until the new user's sets arrive
    setLoading(true)
    setUser(loggedInUser)
    setError(null)
  }

  function handleLogout() {
    // A delete still waiting for Undo is done now, while the login cookie still works
    const waiting = pendingDelete
    if (deleteTimer.current !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
    }
    const finishDelete: Promise<unknown> =
      waiting === null ? Promise.resolve() : apiFetch(`/sets/${waiting.id}`, { method: "DELETE" })
    finishDelete
      .then(() => apiFetch("/logout", { method: "POST" }))
      // Whatever the server answers, the screen should look logged out
      .catch(() => {})
      .finally(() => resetToLoggedOut(null))
  }

  // Enough to send: a chosen exercise and a whole number of reps.
  // Weight may stay empty, which means a bodyweight exercise
  const repsNumber = Number(reps)
  const repsOk = Number.isInteger(repsNumber) && repsNumber >= 1
  const weightOk = Number(weight) >= 0
  const canAdd = exerciseId !== "" && repsOk && weightOk
  // What is still missing, as a translation key
  const addHint = exerciseId === "" ? "hintChooseExercise" : !repsOk ? "hintReps" : "hintWeight"

  function handleAdd() {
    if (!canAdd || addingNow.current) {
      return
    }
    addingNow.current = true
    setAdding(true)
    const newSet = {
      exercise_id: Number(exerciseId),
      weight_kg: Number(weight),
      reps: Number(reps),
    }
    apiFetch("/sets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newSet),
    })
      .then(checkResponse)
      .then((response) => response.json())
      .then((createdSet) => {
        // Update from the current list, not from `sets`, which may be an old snapshot
        setSets((current) => [...current, createdSet])
        // The server started a workout for this set, so fetch it to show the timer
        if (workout === null || createdSet.workout_id !== workout.id) {
          loadCurrentWorkout()
        }
        // Everything stays as it was: the next set is usually the same exercise and weight
        setError(null)
        // The set is saved, so the rest before the next one starts now
        setRestEndsAt(Date.now() + restSeconds * 1000)
      })
      .catch(showError("addError"))
      .finally(() => {
        addingNow.current = false
        setAdding(false)
      })
  }

  // -15 or +15 on the running rest. The new length is also kept for the next sets,
  // since someone who wants 2 minutes today usually wants them after every set
  function adjustRest(change: number) {
    const next = Math.min(MAX_REST_SECONDS, Math.max(MIN_REST_SECONDS, restSeconds + change))
    // What really changed after the limits, so the countdown moves by the same amount
    const applied = next - restSeconds
    setRestSeconds(next)
    localStorage.setItem("restSeconds", String(next))
    setRestEndsAt((current) => (current === null ? null : current + applied * 1000))
  }

  function handleDelete(id: number) {
    apiFetch(`/sets/${id}`, { method: "DELETE" })
      .then(checkResponse)
      .then(() => {
        // 204 No Content: the body is empty, so there is no .json() to read
        setSets((current) => current.filter((set) => set.id !== id))
        setError(null)
      })
      .catch(showError("deleteError"))
  }

  function startDelete(set: WorkoutSet) {
    // Only one delete waits at a time, so a new delete finishes the previous one right away
    if (deleteTimer.current !== null && pendingDelete !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
      handleDelete(pendingDelete.id)
    }
    setPendingDelete(set)
    // Wait before deleting for real, so there is time to undo.
    // The id is saved so handleUndo can cancel the timer
    deleteTimer.current = setTimeout(() => {
      handleDelete(set.id)
      setPendingDelete(null)
      deleteTimer.current = null
    }, 5000)
  }

  function handleUndo() {
    if (deleteTimer.current !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
    }
    setPendingDelete(null)
  }

  // Only the running workout's sets. Earlier workouts will get their own screen
  const workoutSets = workout === null ? [] : sets.filter((set) => set.workout_id === workout.id)

  // The last thing that happened in the workout: its latest set, or its start if it has none.
  // The same rule the server uses for forgotten workouts
  const lastActivityAt =
    workout === null
      ? 0
      : Math.max(
          new Date(workout.started_at).getTime(),
          ...workoutSets.map((set) => new Date(set.created_at).getTime())
        )

  return (
    <main>
      <header className="header">
        <h1>
          <Logo />
        </h1>
        <div className="header-actions">
          {/* Each language is named in itself, so people who can't read the current one still find it */}
          <button className="language-button" onClick={() => i18n.changeLanguage(nextLanguage)}>
            {nextLanguage === "he" ? "עברית" : "English"}
          </button>
          {user && (
            <button className="language-button" onClick={handleLogout}>
              {t("logoutButton")}
            </button>
          )}
        </div>
      </header>
      {error && <p className="error">{t(error)}</p>}
      {checkingLogin && <p className="status">{t("loading")}</p>}
      {!checkingLogin && user === null && (
        <Welcome>
          {/* Both forms report the same way, so App doesn't care which one was used */}
          {showSignUp ? <SignUpForm onLogin={handleLogin} /> : <LoginForm onLogin={handleLogin} />}
          <button className="link-button" onClick={() => setShowSignUp(!showSignUp)}>
            {showSignUp ? t("toLogin") : t("toSignUp")}
          </button>
        </Welcome>
      )}
      {user && (
        // One column on a phone. On a wide screen the controls and the sets sit side by side
        <div className="workout-layout">
          <div className="workout-controls">
            <div className="workout-bar">
              {workout === null ? (
                <button className="workout-start" onClick={startWorkout} disabled={workoutBusy}>{t("startWorkout")}</button>
              ) : (
                <>
                  <div className="workout-time">
                    <span className="workout-time-label">{t("workoutTime")}</span>
                    <WorkoutTimer startedAt={workout.started_at} />
                  </div>
                  <button className="workout-end" onClick={() => endWorkout(false)} disabled={workoutBusy}>{t("endWorkout")}</button>
                </>
              )}
            </div>
            {workout && (
              <div className="readiness">
                {/* Three states: marked, folded (a normal day, the usual case), open */}
                {workout.readiness ? (
                  // Confirms the mark reached the server. Cancel sends the same choice again, which clears it
                  <span className="readiness-saved" role="status">
                    {t("readinessSaved", { state: t(`readiness_${workout.readiness}`) })}
                    <button className="link-button" onClick={() => workout.readiness && markReadiness(workout.readiness)}>
                      {t("readinessCancel")}
                    </button>
                  </span>
                ) : !readinessOpen ? (
                  <button className="link-button" onClick={() => setReadinessOpen(true)}>
                    {t("readinessQuestion")}
                  </button>
                ) : (
                <div className="chips">
                  {/* A way back for a tap by mistake: folds the choices without marking anything */}
                  <button className="link-button" onClick={() => setReadinessOpen(false)}>
                    {t("readinessClose")}
                  </button>
                  {READINESS_OPTIONS.map((option) => (
                    <button
                      key={option}
                      className={workout.readiness === option ? "chip chip-active" : "chip"}
                      // Tells screen readers which option is on
                      aria-pressed={workout.readiness === option}
                      onClick={() => markReadiness(option)}
                    >
                      {t(`readiness_${option}`)}
                    </button>
                  ))}
                </div>
                )}
              </div>
            )}
            {/* Shown after each set until it's closed or the next set is added */}
            {restEndsAt !== null && (
              <RestTimer endsAt={restEndsAt} onAdjust={adjustRest} onClose={() => setRestEndsAt(null)} />
            )}
            <div className="add-form">
              {/* Looks like a field, but opens the full exercise list */}
              <button className="exercise-choice" onClick={() => setPickerOpen(true)}>
                <span>{exerciseId === "" ? t("chooseExercise") : exerciseName(Number(exerciseId))}</span>
                {/* Shows that this opens another screen */}
                <svg className="exercise-choice-arrow" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 6l-6 6 6 6" />
                </svg>
              </button>
              <div className="stepper-row">
                <Stepper
                  label={t("weightLabel")}
                  unit={t("kg")}
                  value={weight}
                  onChange={setWeight}
                  step={2.5}
                  max={600}
                />
                <Stepper
                  label={t("repsLabel")}
                  value={reps}
                  onChange={setReps}
                  step={1}
                  max={300}
                  wholeNumbers
                />
              </div>
              <button className="primary-button" onClick={handleAdd} disabled={!canAdd || adding}>
                {t("addButton")}
              </button>
              {/* Says what is still missing, so a grayed-out button never looks broken */}
              {!canAdd && (
                <p className="form-hint">{t(addHint)}</p>
              )}
            </div>
          </div>
          <div className="workout-sets">
            {loading && <p className="status">{t("loading")}</p>}
            {!loading && !error && workoutSets.length === 0 && (
              <p className="status">{workout === null ? t("noWorkout") : t("empty")}</p>
            )}
            <div className="set-groups">
              {/* Hide the pending set without removing it, so Undo puts it back in the same place */}
              {groupByExercise(workoutSets.filter((set) => set.id !== pendingDelete?.id)).map(([id, group]) => (
                <section key={id} className="set-group">
                  <h2 className="set-group-title">{exerciseName(id)}</h2>
                  <ul className="set-list">
                    {group.map((set, index) => (
                      <li key={set.id} className="set-row">
                        <span>
                          <span className="set-number">{t("setNumber", { number: index + 1 })} · </span>
                          {/* Weight 0 means a bodyweight exercise, where "0 kg" would read like a mistake */}
                          {set.weight_kg === 0
                            ? t("bodyweightDetails", { count: set.reps })
                            : t("setDetails", { weight: set.weight_kg, count: set.reps })}
                        </span>
                        <button className="delete-button" onClick={() => startDelete(set)}>
                          {t("deleteButton")}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{t("deletedMessage", { exercise: exerciseName(pendingDelete.exercise_id) })}</span>
          <button className="undo-button" onClick={handleUndo}>{t("undo")}</button>
        </div>
      )}
      {workout !== null && (
        <StillTrainingCheck lastActivityAt={lastActivityAt} onFinish={() => endWorkout(true)} />
      )}
      {pickerOpen && (
        <ExercisePicker
          exercises={exercises}
          nameOf={displayName}
          onSelect={handlePick}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </main>
  )
}

export default App