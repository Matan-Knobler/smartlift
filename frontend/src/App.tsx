import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch } from './api'
import ExercisePicker, { type Exercise } from './ExercisePicker'
import LoginForm, { type User } from './LoginForm'
import SignUpForm from './SignUpForm'
import Logo from './Logo'
import Welcome from './Welcome'
import Stepper from './Stepper'
import WorkoutTimer from './WorkoutTimer'

type WorkoutSet = {
  id: number
  exercise_id: number
  weight_kg: number
  reps: number
  workout_id: number
}

type Workout = {
  id: number
  // Times as the server sends them: text in UTC, e.g. "2026-12-04T12:00:00Z"
  started_at: string
  // null while the workout is still going
  ended_at: string | null
}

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

function App() {
  const { t, i18n } = useTranslation()
  // null means nobody is logged in, so a login or sign-up form is shown
  const [user, setUser] = useState<User | null>(null)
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

  const nextLanguage = i18n.language === "he" ? "en" : "he"

  // Ask the server once whether the browser still holds a valid login cookie
  useEffect(() => {
    apiFetch("/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setUser(data))
      .catch(() => setError("loadError"))
      .finally(() => setCheckingLogin(false))
  }, [])

  // Load the sets and the exercise list whenever someone logs in.
  // [user] means "run again when user changes"
  useEffect(() => {
    if (user === null) {
      return
    }
    apiFetch("/sets")
      .then((response) => response.json())
      .then((data) => setSets(data))
      .catch(() => setError("loadError"))
      .finally(() => setLoading(false))
    apiFetch("/exercises")
      .then((response) => response.json())
      .then((data) => setExercises(data))
      .catch(() => setError("loadError"))
    loadCurrentWorkout()
  }, [user])

  // Asks the server which workout is running. Used after login, and whenever the server
  // may have started one by itself (the first set of a workout starts it)
  function loadCurrentWorkout() {
    apiFetch("/workouts/current")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setWorkout(data))
      .catch(() => setError("loadError"))
  }

  function startWorkout() {
    apiFetch("/workouts", { method: "POST" })
      .then((response) => {
        // 409: one is already running, e.g. started on another phone. Show that one
        if (response.status === 409) {
          loadCurrentWorkout()
          return
        }
        if (!response.ok) {
          throw new Error()
        }
        return response.json().then((data) => setWorkout(data))
      })
      .then(() => setError(null))
      .catch(() => setError("startError"))
  }

  function endWorkout() {
    if (workout === null) {
      return
    }
    apiFetch(`/workouts/${workout.id}/end`, { method: "POST" })
      .then((response) => {
        if (!response.ok) {
          throw new Error()
        }
        setWorkout(null)
        setError(null)
      })
      .catch(() => setError("endError"))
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
    // Whatever the server answers, the screen should look logged out
    apiFetch("/logout", { method: "POST" }).finally(() => {
      setUser(null)
      setSets([])
      setWorkout(null)
    })
  }

  function handleAdd() {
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
      .then((response) => {
        // fetch only fails on network errors, so a 4xx/5xx answer must be checked here
        if (!response.ok) {
          throw new Error()
        }
        return response.json()
      })
      .then((createdSet) => {
        // Update from the current list, not from `sets`, which may be an old snapshot
        setSets((current) => [...current, createdSet])
        // The server started a workout for this set, so fetch it to show the timer
        if (workout === null || createdSet.workout_id !== workout.id) {
          loadCurrentWorkout()
        }
        // Everything stays as it was: the next set is usually the same exercise and weight
        setError(null)
      })
      .catch(() => setError("addError"))
  }

  function handleDelete(id: number) {
    apiFetch(`/sets/${id}`, { method: "DELETE" })
      .then((response) => {
        if (!response.ok) {
          throw new Error()
        }
        // 204 No Content: the body is empty, so there is no .json() to read
        setSets((current) => current.filter((set) => set.id !== id))
        setError(null)
      })
      .catch(() => setError("deleteError"))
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
        <>
          <div className="workout-bar">
            {workout === null ? (
              <button className="workout-start" onClick={startWorkout}>{t("startWorkout")}</button>
            ) : (
              <>
                <div className="workout-time">
                  <span className="workout-time-label">{t("workoutTime")}</span>
                  <WorkoutTimer startedAt={workout.started_at} />
                </div>
                <button className="workout-end" onClick={endWorkout}>{t("endWorkout")}</button>
              </>
            )}
          </div>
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
              <Stepper label={t("repsLabel")} value={reps} onChange={setReps} step={1} max={300} />
            </div>
            <button className="primary-button" onClick={handleAdd}>{t("addButton")}</button>
          </div>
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
        </>
      )}
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{t("deletedMessage", { exercise: exerciseName(pendingDelete.exercise_id) })}</span>
          <button className="undo-button" onClick={handleUndo}>{t("undo")}</button>
        </div>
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