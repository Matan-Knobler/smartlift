import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { apiFetch, IMAGE_BASE } from './api'
import ExercisePicker, { type Exercise } from './ExercisePicker'
import LoginForm, { type User } from './LoginForm'
import SignUpForm from './SignUpForm'
import Logo from './Logo'
import Stepper from './Stepper'
import WorkoutTimer from './WorkoutTimer'
import RestTimer from './RestTimer'
import StillTrainingCheck from './StillTrainingCheck'
import { WeekStrip, WeekSummary, type WorkoutDay } from './WeekStrip'
import BottomNav from './BottomNav'
import RecordTile from './RecordTile'
import { greetingKey, startOfWeek } from './time'
import { areaOf } from './areas'

type WorkoutSet = {
  id: number
  exercise_id: number
  weight_kg: number
  reps: number
  workout_id: number
  // When the server saved it (UTC)
  created_at: string
  // The server marks a set that beat every earlier set of the same exercise
  is_record: boolean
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

// How many of an exercise's sets are shown before "more sets"
const VISIBLE_SETS = 3

// Icon paths: a check for a done set, a trophy for a record
const CHECK = "M5 12l5 5 9-10"
const TROPHY = "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"

function App() {
  const { t, i18n } = useTranslation()
  // null means nobody is logged in, so a login or sign-up form is shown
  const [user, setUser] = useState<User | null>(null)
  // The readiness choices stay folded away until "Not a normal day?" is tapped
  const [readinessOpen, setReadinessOpen] = useState(false)
  // This week's workouts, for the day rings at the top and the week summary
  const [weekWorkouts, setWeekWorkouts] = useState<WorkoutDay[]>([])
  // The small menu behind the avatar: language and log out
  const [menuOpen, setMenuOpen] = useState(false)
  // Earlier exercises the user tapped open. The current one is always open
  const [openExercises, setOpenExercises] = useState<number[]>([])
  // Exercises whose older sets are shown too. Otherwise only the last few are
  const [allSetsShown, setAllSetsShown] = useState<number[]>([])
  // The record just broken, shown for a few seconds as a notice
  const [newRecord, setNewRecord] = useState<WorkoutSet | null>(null)
  // True until the server answers whether the cookie is still valid, so the
  // login form doesn't flash for someone who is already logged in
  const [checkingLogin, setCheckingLogin] = useState(true)
  // The landing page sends visitors here with ?auth=signup or ?auth=login. Without it,
  // a logged-out visitor is sent to the landing page (public/welcome)
  const [authMode, setAuthMode] = useState(() => new URLSearchParams(window.location.search).get("auth"))
  // Which form a logged-out visitor sees
  const [showSignUp, setShowSignUp] = useState(authMode === "signup")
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

  // Logged out and not on a form: the landing page is a separate static page, in the current language
  useEffect(() => {
    if (!checkingLogin && user === null && authMode === null) {
      window.location.replace(i18n.language === "en" ? "/welcome/en/index.html" : "/welcome/index.html")
    }
  }, [checkingLogin, user, authMode, i18n.language])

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
    setWeekWorkouts([])
    setMenuOpen(false)
    setError(message)
    // With a message (session expired) the login form stays, so the message can be read
    if (message !== null) {
      setAuthMode("login")
    }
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

  // This week's workouts, from Sunday. Asked again whenever a workout ends, so its day gets its ring
  const loadWeek = useCallback(() => {
    apiFetch(`/workouts?since=${encodeURIComponent(startOfWeek())}`)
      .then(checkResponse)
      .then((response) => response.json())
      .then((data) => setWeekWorkouts(data))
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
    loadWeek()
  }, [user, checkResponse, showError, loadCurrentWorkout, loadWeek])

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
        loadWeek()
        setError(null)
      })
      .catch(showError("endError"))
      .finally(() => setWorkoutBusy(false))
  }

  // Hebrew when we have it, otherwise the English name from the library
  function displayName(exercise: Exercise) {
    return i18n.language === "he" && exercise.name_he ? exercise.name_he : exercise.name
  }

  // The heaviest set of an exercise, e.g. "85 kg × 5", for its folded line
  function summarize(group: WorkoutSet[]) {
    const best = group.reduce((top, set) => (set.weight_kg > top.weight_kg ? set : top))
    return best.weight_kg === 0
      ? t("bodyweightDetails", { count: best.reps })
      : t("setDetails", { weight: best.weight_kg, count: best.reps })
  }

  // The body area of an exercise, e.g. "legs", for the tag next to its name
  function exerciseArea(id: number) {
    const found = exercises.find((exercise) => exercise.id === id)
    return found ? areaOf(found) : null
  }

  // The heaviest weight ever lifted in an exercise, 0 if none (or only bodyweight)
  function bestWeight(id: number) {
    return Math.max(0, ...sets.filter((set) => set.exercise_id === id).map((set) => set.weight_kg))
  }

  // The library pictures of an exercise: the start and the end of the movement, if it has them
  function exerciseImages(id: number) {
    const found = exercises.find((exercise) => exercise.id === id)
    return [found?.image_start, found?.image_end]
      .filter((image): image is string => Boolean(image))
      .map((image) => IMAGE_BASE + image)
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
    // The ?auth=... came from the landing page and means nothing once logged in
    window.history.replaceState(null, "", "/")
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
      .finally(() => {
        // Logged out on purpose: back to the landing page
        setAuthMode(null)
        resetToLoggedOut(null)
      })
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
        // A new record gets a short notice of its own
        if (createdSet.is_record) {
          setNewRecord(createdSet)
          setTimeout(() => setNewRecord(null), 4000)
        }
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

  // The title: the area of the first exercise ("Legs day"), or a general line before there is one
  const firstExercise = workoutSets.length > 0
    ? exercises.find((exercise) => exercise.id === workoutSets[0].exercise_id)
    : undefined
  const dayArea = firstExercise ? areaOf(firstExercise) : null
  // The latest record across all workouts, for the orange tile
  const lastRecord = sets.filter((set) => set.is_record).at(-1) ?? null

  // Everything lifted in this workout: weight × reps, added up
  const volume = workoutSets.reduce((total, set) => total + set.weight_kg * set.reps, 0)

  // The green + at the bottom: choose an exercise first, otherwise go to the add form
  function goToAdd() {
    if (exerciseId === "") {
      setPickerOpen(true)
      return
    }
    document.querySelector(".add-form")?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  return (
    // The login and sign-up screen has the landing page's look, the rest keeps the app's
    <main className={user === null && authMode !== null ? "auth-page" : undefined}>
      <header className="header">
        <h1>
          <Logo />
        </h1>
        <div className="header-actions">
          {user ? (
            // Logged in: one round button with the first letter, opening language and log out
            <div className="account">
              <button
                className="avatar"
                onClick={() => setMenuOpen(!menuOpen)}
                aria-label={t("accountMenu")}
                aria-expanded={menuOpen}
              >
                {user.email[0].toUpperCase()}
              </button>
              {menuOpen && (
                <div className="account-menu">
                  <div className="account-email">{user.email}</div>
                  {/* Each language is named in itself, so people who can't read the current one still find it */}
                  <button onClick={() => { i18n.changeLanguage(nextLanguage); setMenuOpen(false) }}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
                      strokeLinecap="round" aria-hidden="true">
                      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z" />
                    </svg>
                    {nextLanguage === "he" ? "עברית" : "English"}
                  </button>
                  <button className="account-logout" onClick={handleLogout}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M14 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-3M10 12h11M18 9l3 3-3 3" />
                    </svg>
                    {t("logoutButton")}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button className="language-button" onClick={() => i18n.changeLanguage(nextLanguage)}>
              {nextLanguage === "he" ? "עברית" : "English"}
            </button>
          )}
        </div>
      </header>
      {error && <p className="error">{t(error)}</p>}
      {checkingLogin && <p className="status">{t("loading")}</p>}
      {!checkingLogin && user === null && authMode !== null && (
        <section className="auth">
          {/* Both forms report the same way, so App doesn't care which one was used */}
          {showSignUp ? <SignUpForm onLogin={handleLogin} /> : <LoginForm onLogin={handleLogin} />}
          <button className="switch-form" onClick={() => setShowSignUp(!showSignUp)}>
            {showSignUp ? t("toLogin") : t("toSignUp")}
          </button>
          <a className="switch-form" href={i18n.language === "en" ? "/welcome/en/index.html" : "/welcome/index.html"}>{t("backToHome")}</a>
        </section>
      )}
      {user && (
        // One column on a phone. On a wide screen: a narrow side column with the overview,
        // and a wide main column with adding a set and the exercises
        <div className="workout-layout">
          <div className="workout-side">
            <div className="greeting">
              <span className="greeting-hello">{t(greetingKey(new Date().getHours()))}</span>
              <h2 className="greeting-title">
                {workout === null ? (
                  t("titleReady")
                ) : dayArea ? (
                  <>
                    {t("dayPrefix")}
                    <span className="accent-text">{t(`area_${dayArea}`)}</span>
                    {t("daySuffix")}
                  </>
                ) : (
                  t("titleActive")
                )}
              </h2>
            </div>
            <WeekStrip workouts={weekWorkouts} />
            <div className="workout-bar">
              {workout === null ? (
                <button className="workout-start" onClick={startWorkout} disabled={workoutBusy}>{t("startWorkout")}</button>
              ) : (
                <>
                  <WorkoutTimer startedAt={workout.started_at} />
                  <div className="workout-stats">
                    <div>
                      <span className="stat-number">{Math.round(volume).toLocaleString()}</span> {t("kg")}
                      <span className="stat-label">{t("volume")}</span>
                    </div>
                    <div>
                      <span className="stat-number">{workoutSets.length}</span>
                      <span className="stat-label">{t("setsDone", { count: workoutSets.length })}</span>
                    </div>
                    <button className="workout-end" onClick={() => endWorkout(false)} disabled={workoutBusy}>
                      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                        <rect x="5" y="5" width="14" height="14" rx="3" fill="currentColor" />
                      </svg>
                      {t("endWorkout")}
                    </button>
                  </div>
                </>
              )}
            </div>
            <WeekSummary workouts={weekWorkouts} />
            <RecordTile record={lastRecord} name={lastRecord ? exerciseName(lastRecord.exercise_id) : ""} />
          </div>
          <div className="workout-main">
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
            {workout && (
              <div className="readiness">
                {/* Three states: marked, folded (a normal day, the usual case), open */}
                {workout.readiness ? (
                  // Confirms the mark reached the server. Cancel sends the same choice again, which clears it
                  <span className="readiness-saved" role="status">
                    {t("readinessSaved", { state: t(`readiness_${workout.readiness}`) })}
                    <button
                      className="readiness-clear"
                      onClick={() => workout.readiness && markReadiness(workout.readiness)}
                      aria-label={t("readinessCancel")}
                    >
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
                        strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                    </button>
                  </span>
                ) : !readinessOpen ? (
                  <button className="readiness-button" onClick={() => setReadinessOpen(true)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
                      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 15.5s1.2-1.5 3.5-1.5 3.5 1.5 3.5 1.5M9 9.5h.01M15 9.5h.01" />
                    </svg>
                    <span className="readiness-button-text">{t("readinessQuestion")}</span>
                    <svg className="readiness-chevron" viewBox="0 0 24 24" width="18" height="18" fill="none"
                      stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
                  </button>
                ) : (
                <div className="chips">
                  {/* A way back for a tap by mistake: folds the choices without marking anything */}
                  <button className="chip chip-close" onClick={() => setReadinessOpen(false)}>
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
                      strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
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
          <div className="workout-sets">
            {loading && <p className="status">{t("loading")}</p>}
            {!loading && !error && workoutSets.length === 0 && (
              <p className="status">{workout === null ? t("noWorkout") : t("empty")}</p>
            )}
            <div className="set-groups">
              {/* Hide the pending set without removing it, so Undo puts it back in the same place */}
              {groupByExercise(workoutSets.filter((set) => set.id !== pendingDelete?.id))
                // The exercise with the latest set first, so what you're doing now is always at the top.
                // A set added to an earlier exercise joins its card and brings it back up
                .sort(([, a], [, b]) => b[b.length - 1].id - a[a.length - 1].id)
                .map(([id, group], position) =>
                  // Only the current exercise is open. Earlier ones fold into one line, so even
                  // a long workout stays short; tapping a line opens it
                  position > 0 && !openExercises.includes(id) ? (
                    <button key={id} className="set-group-folded" onClick={() => setOpenExercises([...openExercises, id])}>
                      <span className="set-group-folded-name">{exerciseName(id)}</span>
                      <span className="set-group-folded-meta">
                        {t("setsCount", { count: group.length })} · {summarize(group)}
                      </span>
                    </button>
                  ) : (
                <section key={id} className="set-group">
                  {/* The card's top row: the start and end of the movement as two small pictures, then the name.
                      Side by side they show how it's done without making the card taller */}
                  <div className="set-group-header">
                    {exerciseImages(id).length > 0 && (
                      <div className="set-group-images">
                        {exerciseImages(id).map((src) => <img key={src} src={src} alt="" />)}
                      </div>
                    )}
                    {position === 0 ? (
                      <h2 className="set-group-title">
                        {exerciseName(id)}
                        {exerciseArea(id) && <span className="area-tag">{t(`area_${exerciseArea(id)}`)}</span>}
                        {/* The best ever in this exercise, from every workout, not only today's */}
                        {bestWeight(id) > 0 && <span className="record-tag">{t("recordShort", { weight: bestWeight(id) })}</span>}
                      </h2>
                    ) : (
                      // An opened earlier exercise: its title folds it back
                      <button className="set-group-title set-group-fold" onClick={() => setOpenExercises(openExercises.filter((open) => open !== id))}>
                        {exerciseName(id)}
                      </button>
                    )}
                  </div>
                  {/* Long exercises show their last few sets; the rest are one tap away */}
                  {/* The same button opens and closes the older sets */}
                  {group.length > VISIBLE_SETS && (
                    <button
                      className="more-sets"
                      aria-expanded={allSetsShown.includes(id)}
                      onClick={() =>
                        setAllSetsShown(
                          allSetsShown.includes(id)
                            ? allSetsShown.filter((shown) => shown !== id)
                            : [...allSetsShown, id]
                        )
                      }
                    >
                      {allSetsShown.includes(id)
                        ? t("fewerSets")
                        : t("moreSets", { count: group.length - VISIBLE_SETS })}
                    </button>
                  )}
                  <ul className="set-list">
                    {group.map((set, index) => ({ set, index }))
                      .filter(({ index }) => allSetsShown.includes(id) || index >= group.length - VISIBLE_SETS)
                      .map(({ set, index }) => (
                      <li key={set.id} className="set-row">
                        {/* A record gets an orange trophy instead of the green check */}
                        <span className={set.is_record ? "set-check record" : "set-check"} aria-hidden="true">
                          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
                            strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                            <path d={set.is_record ? TROPHY : CHECK} />
                          </svg>
                        </span>
                        {/* Weight 0 means a bodyweight exercise, where "0 kg" would read like a mistake */}
                        <span className="set-pill">
                          {set.weight_kg === 0 ? t("bodyweight") : <><b>{set.weight_kg}</b> {t("kg")}</>}
                        </span>
                        <span className="set-pill"><b>{set.reps}</b> {t("repsShort")}</span>
                        <span className="set-number">{index + 1}</span>
                        <button
                          className="delete-button"
                          onClick={() => startDelete(set)}
                          aria-label={t("deleteSet", { number: index + 1 })}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
                            strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
                  )
                )}
            </div>
          </div>
          {/* The same summary at the bottom on a phone, so it doesn't push the form down. CSS shows one of the two */}
          <div className="week-summary-bottom">
            <WeekSummary workouts={weekWorkouts} />
            <RecordTile record={lastRecord} name={lastRecord ? exerciseName(lastRecord.exercise_id) : ""} />
          </div>
          </div>
        </div>
      )}
      {user && <BottomNav onAdd={goToAdd} />}
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{t("deletedMessage", { exercise: exerciseName(pendingDelete.exercise_id) })}</span>
          <button className="undo-button" onClick={handleUndo}>{t("undo")}</button>
        </div>
      )}
      {/* A new record: a short notice that hides by itself */}
      {newRecord && (
        <div className="record-toast" role="status">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TROPHY} /></svg>
          {t("newRecord", {
            exercise: exerciseName(newRecord.exercise_id),
            details: newRecord.weight_kg === 0
              ? t("bodyweightDetails", { count: newRecord.reps })
              : t("setDetails", { weight: newRecord.weight_kg, count: newRecord.reps }),
          })}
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