import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, matchPath, NavLink, useLocation, useNavigate } from 'react-router'
import { apiFetch } from './shared/api'
import Alternatives from './exercises/Alternatives'
import ExerciseDetails from './exercises/ExerciseDetails'
import ExercisePicker from './exercises/ExercisePicker'
import FullScreen from './shared/FullScreen'
import Greeting from './workout/Greeting'
import { withoutWarmups } from './shared/groupByExercise'
import LoginForm from './account/LoginForm'
import SignUpForm from './account/SignUpForm'
import { useLeaveGuard } from './shared/leaveGuard'
import Logo from './shared/Logo'
import Stepper from './shared/Stepper'
import RestTimer from './workout/RestTimer'
import SwapMore from './workout/SwapMore'
import StillTrainingCheck from './workout/StillTrainingCheck'
import { WeekStrip, WeekSummary, type WorkoutDay } from './history/WeekStrip'
import BottomNav from './shared/BottomNav'
import RecordTile from './workout/RecordTile'
import AccountMenu from './account/AccountMenu'
import WorkoutBar from './workout/WorkoutBar'
import InjuryStrip from './injuries/InjuryStrip'
import ReadinessPicker from './workout/ReadinessPicker'
import LoggedSets from './workout/LoggedSets'
import LastTime from './workout/LastTime'
import ReadyHint from './workout/ReadyHint'
import { needsWeight } from './shared/needsWeight'
import ExerciseNote from './workout/ExerciseNote'
import RepRecordTry from './workout/RepRecordTry'
import RecordToast from './workout/RecordToast'
import { useFoodLog } from './food/useFoodLog'
import { useInjuries } from './injuries/useInjuries'
import { usePlan } from './programs/usePlan'
import { useRecentExercises } from './exercises/useRecentExercises'
import { useRest } from './workout/useRest'
import { useSetQueue, type SavedSet } from './workout/useSetQueue'
import { dayFromKey, startOfWeek } from './shared/time'
import InjuryTag from './injuries/InjuryTag'
import { photoUrl } from './exercises/photos'
import { problemKey } from './shared/problem'
import { MAX_REPS, MAX_WEIGHT_KG, missingInSet } from './shared/setNumbers'
import { readStored, writeStored } from './shared/storage'
import type { PlanItem } from './programs/plan'
import { useBackOnline } from './shared/useBackOnline'
import type { Exercise, Program, ProgramBody, ProgramTemplate, Readiness, User, Workout, WorkoutSet } from './shared/types'
import { usesDumbbells, weightLabel } from './shared/weightLabel'
import { withNewerSets } from './workout/withNewerSets'
import './workout/swap.css'
import './workout/workout.css'

// Its own file, downloaded only by coaches
const CoachHome = lazy(() => import('./coach/CoachHome'))
// Opened once, from a coach's link
const JoinCoach = lazy(() => import('./coach/JoinCoach'))
// A trainee's own view of the link with their coach
const MyCoach = lazy(() => import('./coach/MyCoach'))
// Rarely opened, so it isn't downloaded until it is
const DeleteAccountDialog = lazy(() => import('./account/DeleteAccountDialog'))
const ChangePasswordDialog = lazy(() => import('./account/ChangePasswordDialog'))
const RestSignalDialog = lazy(() => import('./workout/RestSignalDialog'))
// A trainee's training programs: their own, which they edit, and the coach's
const Programs = lazy(() => import('./programs/Programs'))
// The user's own past workouts
const History = lazy(() => import('./history/History'))
// A coach's view of one trainee's workouts
const TraineeScreen = lazy(() => import('./coach/TraineeScreen'))
const DayView = lazy(() => import('./history/DayView'))
// In a swap nothing is in the plan already, so the server refuses everything that loads an injured area
const NOTHING_KEPT: Set<number> = new Set()
const StartChoice = lazy(() => import('./programs/StartChoice'))
const StartTemplate = lazy(() => import('./programs/StartTemplate'))
const PlanCard = lazy(() => import('./workout/PlanCard'))
// Only when an exercise loads an injury
const SwapDialog = lazy(() => import('./workout/SwapDialog'))
const SwapToday = lazy(() => import('./workout/SwapToday'))
// After a workout
const EffortCard = lazy(() => import('./workout/EffortCard'))
const EditSetDialog = lazy(() => import('./workout/EditSetDialog'))
// Right after sign-up, and later from the account menu
const ProfileForm = lazy(() => import('./profile/ProfileForm'))
const Progress = lazy(() => import('./progress/Progress'))
const FoodDay = lazy(() => import('./food/FoodDay'))
const NutritionTarget = lazy(() => import('./food/NutritionTarget'))

// The reason a request failed when the server no longer accepts the login.
// The screen has already gone back to the login form, so no other error message is shown on top
// Set after the first login on this browser
const KNOWN_KEY = "loggedInBefore"
// How long Undo is offered, after deleting a set or ending a workout
const UNDO_MS = 5000
const SESSION_EXPIRED = "sessionExpired"
const LOGIN_CHECK_MS = 60 * 60 * 1000

// The first request of a page that just opened can fail because the phone's network isn't ready yet,
// so it is sent once more before saying there is no connection
const FIRST_RETRY_MS = 1500

function askLogin(): Promise<Response> {
  return apiFetch("/me").catch(async (error: Error) => {
    // TypeError: there was no connection. A request that waited until its timeout isn't sent again
    if (error.name !== "TypeError") throw error
    await new Promise((resume) => setTimeout(resume, FIRST_RETRY_MS))
    return apiFetch("/me")
  })
}

function App() {
  const { t, i18n } = useTranslation()
  const { askBeforeLeaving } = useLeaveGuard()
  const { pathname, state } = useLocation()
  const navigate = useNavigate()
  // The coach's code when the page was opened from their link, /join/K7M4-PX2R. undefined on every other address.
  // It stays only in the address: a saved copy would have to be deleted at the right moment
  const joinCode = matchPath("/join/:code", pathname)?.params.code
  // null means nobody is logged in, so a login or sign-up form is shown
  const [user, setUser] = useState<User | null>(null)
  // This week's workouts, for the day rings at the top and the week summary
  const [weekWorkouts, setWeekWorkouts] = useState<WorkoutDay[]>([])
  // The record just broken, shown for a few seconds as a notice
  const [newRecord, setNewRecord] = useState<SavedSet | null>(null)
  // The same function on every redraw, because RecordToast's timer restarts when it changes
  const closeRecordToast = useCallback(() => setNewRecord(null), [])
  // True until the server answers whether the cookie is still valid, so the
  // login form doesn't flash for someone who is already logged in
  const [checkingLogin, setCheckingLogin] = useState(true)
  // True when the server didn't answer at all (off or unreachable). Not the same as "not logged in",
  // which is an answer, so a logged-in person isn't sent to the landing page just because the server is down
  const [serverDown, setServerDown] = useState(false)
  // Whether someone logged in on this browser before. If not, there is no login to wait for: a first-time
  // visitor goes to the landing page at once, instead of waiting a minute for the free server to wake up
  const [knownHere] = useState(() => readStored(KNOWN_KEY) !== null)
  // Opened from an icon on the home screen. An iPhone gives it the login cookie but an empty storage,
  // so someone who is logged in would look like a first-time visitor
  const [installed] = useState(() => window.matchMedia('(display-mode: standalone)').matches)
  // The landing page sends visitors here with ?auth=signup or ?auth=login. Without it,
  // a logged-out visitor is sent to the landing page (public/welcome). A coach's link opens sign-up by itself
  const [authMode, setAuthMode] = useState(
    () => new URLSearchParams(window.location.search).get("auth") ?? (joinCode === undefined ? null : "signup")
  )
  const [openedOnForm] = useState(authMode !== null)
  // Which form a logged-out visitor sees
  const [showSignUp, setShowSignUp] = useState(authMode === "signup")
  const [sets, setSets] = useState<WorkoutSet[]>([])
  // The workout that is running now, or null when none is
  const [runningWorkout, setWorkout] = useState<Workout | null>(null)
  // The end button was tapped, and for a few seconds it can still be undone. The server isn't told until then
  const [ending, setEnding] = useState(false)
  const endTimer = useRef<number | null>(null)
  // What the screen shows: a workout that is ending already looks over
  const workout = ending ? null : runningWorkout
  // The workout that was just ended here, to ask where there was strength left
  const [askEffort, setAskEffort] = useState<number | null>(null)
  const effortDone = useCallback(() => setAskEffort(null), [])
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  // A translation key, not the text itself, so the message follows a language switch
  const [error, setError] = useState<string | null>(null)
  // The set waiting to be deleted. Kept for a few seconds so the delete can be undone
  const [pendingDelete, setPendingDelete] = useState<WorkoutSet | null>(null)
  // For the day screen, which reads its own data: the sets sent to be deleted, and how many times
  // a saved set was deleted or corrected
  const [deletedIds, setDeletedIds] = useState<number[]>([])
  const [setsVersion, setSetsVersion] = useState(0)
  // The saved set whose numbers are being corrected
  const [editing, setEditing] = useState<WorkoutSet | null>(null)
  // Sets that must not show or fill anything: deleted, or waiting for Undo. The server may still have them
  const hiddenIds = useMemo(() => pendingDelete ? [...deletedIds, pendingDelete.id] : deletedIds, [deletedIds, pendingDelete])
  // A delete that failed, and the page it failed on: the message is gone on the next screen
  const [deleteProblem, setDeleteProblem] = useState<{ key: string; path: string } | null>(null)
  // A ref, not state: the timer id is never shown, so changing it shouldn't redraw the screen
  const deleteTimer = useRef<number | null>(null)
  const shownPath = useRef("")
  // Kept as text like the number inputs: "" means nothing chosen yet
  const [exerciseId, setExerciseId] = useState("")
  // The last set goes for a rep record in this exercise, with this weight
  const [recordTry, setRecordTry] = useState<{ exerciseId: string; weightKg: number } | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  // Number inputs are kept as text: an empty box ("") must stay different from 0
  const [weight, setWeight] = useState("")
  const [reps, setReps] = useState("")
  // Which exercise of the plan is in the form. null when it was chosen freely
  const [place, setPlace] = useState<(PlanItem & { dayId: number | null }) | null>(null)
  // Choosing what to do instead of the exercise in the form: from the suggestions, or from the whole library
  const [swapping, setSwapping] = useState<"options" | "all" | null>(null)
  // The explanation of the exercise in the form is open
  const [explaining, setExplaining] = useState(false)
  // The ready made program that is shown before starting with it
  const [template, setTemplate] = useState<ProgramTemplate | null>(null)
  // The ready programs were opened from the exercise list
  const [readyOpen, setReadyOpen] = useState(false)
  // Asked how to start, and chose exercise by exercise
  const [alone, setAlone] = useState(false)
  // The workout that was just started here. Without a program, its exercise list opens by itself
  const [justStarted, setJustStarted] = useState<number | null>(null)
  // The sets on their way to the server
  const { add: queueSet, idle: setsSent, clear: dropSets } = useSetQueue()
  // True while a start or an end of a workout is on its way to the server
  const [workoutBusy, setWorkoutBusy] = useState(false)
  const { endsAt: restEndsAt, start: startRest, stop: stopRest, adjust: adjustRest } = useRest()

  const [deletingAccount, setDeletingAccount] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [choosingSignal, setChoosingSignal] = useState(false)

  const nextLanguage = i18n.language === "he" ? "en" : "he"
  const landingPage = i18n.language === "en" ? "/welcome/en/" : "/welcome/"

  // Asks the server whether the browser still holds a valid login cookie
  const fetchLogin = useCallback(() => {
    askLogin()
      // 401 is an answer: not logged in. Anything else that failed says nothing about the login
      .then((response) => {
        if (response.status === 401) {
          // Logging out clears the mark of a known browser, so here the login ended by itself. The form says so,
          // instead of the landing page, which would look like the account is gone
          if (knownHere && !openedOnForm) {
            setAuthMode("login")
            setError(SESSION_EXPIRED)
          }
          return null
        }
        if (!response.ok) throw new Error(String(response.status))
        return response.json()
      })
      // The form can be sent before this answer arrives. Then the user who just logged in stays
      .then((data) => setUser((current) => current ?? data))
      .catch(() => setServerDown(true))
      .finally(() => setCheckingLogin(false))
  }, [knownHere, openedOnForm])

  // Once, when the page opens
  useEffect(() => {
    fetchLogin()
  }, [fetchLogin])

  const retryLogin = useCallback(() => {
    setServerDown(false)
    setCheckingLogin(true)
    fetchLogin()
  }, [fetchLogin])
  // Not while a login form is open: asking again hides the form, and what was typed in it would be lost
  useBackOnline(serverDown && user === null && authMode === null, retryLogin)

  // After the first screen is up and the browser is idle, download the trainee's other screens in the background,
  // so opening one later shows it at once instead of "loading". A failed download is ignored: the screen asks again when opened
  useEffect(() => {
    if (user?.role !== "trainee") return
    const preload = () => {
      for (const screen of [() => import('./exercises/MuscleMap'), () => import('./programs/Programs'), () => import('./history/History'), () => import('./progress/Progress'), () => import('./food/FoodDay'), () => import('./profile/ProfileForm')]) {
        screen().catch(() => {})
      }
    }
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(preload, { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(preload, 2000)
    return () => window.clearTimeout(id)
  }, [user?.role])

  // Logged out and not on a form: the landing page is a separate static page, in the current language
  useEffect(() => {
    const loggedOut = (!knownHere && !installed) || (!checkingLogin && !serverDown)
    if (loggedOut && user === null && authMode === null) {
      window.location.replace(landingPage)
    }
  }, [knownHere, installed, checkingLogin, serverDown, user, authMode, landingPage])

  // Remembered for the next visit. Only the fact, not who it was
  useEffect(() => {
    if (user !== null) writeStored(KNOWN_KEY, "1")
  }, [user])

  // useCallback keeps the same function between redraws, so the effect below can list it
  // as a dependency without running again on every redraw. [] = nothing it uses ever changes
  // (state setters and refs stay the same for the whole life of the component)

  // Empties the add-set form and closes what was opened from it
  const clearForm = useCallback(() => {
    setExerciseId("")
    setWeight("")
    setReps("")
    setPlace(null)
    setSwapping(null)
    setPickerOpen(false)
    setExplaining(false)
    setTemplate(null)
    setReadyOpen(false)
    setAlone(false)
  }, [])

  // Clears everything that belongs to the logged-in user, so the next person on this phone starts clean.
  // message: a translation key to show on the login screen, or null for none
  const resetToLoggedOut = useCallback((message: string | null) => {
    if (deleteTimer.current !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
    }
    setAskEffort(null)
    setEditing(null)
    setRecordTry(null)
    setPendingDelete(null)
    setDeleteProblem(null)
    if (endTimer.current !== null) {
      clearTimeout(endTimer.current)
      endTimer.current = null
    }
    setEnding(false)
    setDeletingAccount(false)
    setChangingPassword(false)
    setChoosingSignal(false)
    setNewRecord(null)
    setUser(null)
    setSets([])
    dropSets()
    setWorkout(null)
    setExercises([])
    clearForm()
    stopRest()
    setWeekWorkouts([])
    setError(message)
    // With a message (session expired) the login form stays, so the message can be read
    if (message !== null) {
      setAuthMode("login")
      // They have an account, even if this visit began with the sign-up form
      setShowSignUp(false)
    }
  }, [stopRest, clearForm, dropSets])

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
        // The status tells a screen why it was refused, e.g. "404"
        throw new Error(String(response.status))
      }
      return response
    },
    [resetToLoggedOut]
  )

  // A phone can keep the page open for days without loading it again. So coming back to it asks about the login
  // too, at most once an hour, and never in a workout: a login about to end counts as ended there (see /me)
  const loginCheckedAt = useRef(0)
  const canAskLogin = user !== null && runningWorkout === null
  useEffect(() => {
    if (!canAskLogin) return
    if (loginCheckedAt.current === 0) loginCheckedAt.current = Date.now()
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - loginCheckedAt.current < LOGIN_CHECK_MS) return
      loginCheckedAt.current = Date.now()
      apiFetch("/me")
        .then((response) => {
          if (response.status === 401) resetToLoggedOut(SESSION_EXPIRED)
        })
        // No connection says nothing about the login
        .catch(() => {})
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [canAskLogin, resetToLoggedOut])

  // Sends a request as the logged-in user, and fails on any answer that isn't a success
  const request = useCallback(
    (path: string, options?: RequestInit) => apiFetch(path, options).then(checkResponse),
    [checkResponse]
  )

  const foodLog = useFoodLog(request)
  const clearFoodLog = foodLog.clear
  useEffect(() => {
    // Nothing of this user stays for the next one on this phone
    if (user === null) clearFoodLog()
  }, [user, clearFoodLog])

  // Which exercises the open injuries block, to mark the one that is about to be done
  const injuries = useInjuries(request, user === null ? null : "")
  const loadMarks = injuries.loadMarks
  const libraryInjuries = { marks: injuries.marks, kept: NOTHING_KEPT, loadAlternatives: injuries.loadAlternatives }
  // Goes up when an injury or a swap changes, so the plan of the workout is read again
  const [planVersion, setPlanVersion] = useState(0)
  const injuriesChanged = useCallback(() => {
    loadMarks().catch(() => {})
    setPlanVersion((version) => version + 1)
  }, [loadMarks])

  // Reads a list or object from the server. Checked before reading: an error answer is an object,
  // not a list, and using it as a list crashed the whole page
  const getJson = useCallback(
    (path: string) => request(path).then((response) => response.json()),
    [request]
  )

  // Builds a .catch handler that shows the given message, or that there is no connection when nothing answered,
  // unless the session expired and the login screen already says so
  const showError = useCallback(
    (key: string) => (caught: Error) => {
      if (caught.message !== SESSION_EXPIRED) {
        setError(problemKey(caught, key))
      }
    },
    []
  )

  // The sets this screen shows: the running workout's, the last one, and the last record.
  // Asked again when a set is deleted or becomes a warm-up, because the last record can then be a set that isn't here
  const setsAsked = useRef(0)
  const loadSets = useCallback(() => {
    const asked = ++setsAsked.current
    return getJson("/sets?recent=true").then((fresh: WorkoutSet[]) => {
      // Only the newest answer counts. An older one could bring back a set that was deleted meanwhile
      if (asked === setsAsked.current) setSets((current) => withNewerSets(fresh, current))
    })
  }, [getJson])

  // Asks the server which workout is running. Used after login, and whenever the server
  // may have started one by itself (the first set of a workout starts it)
  // Returns the promise, so the first load can wait for it
  const loadCurrentWorkout = useCallback(() => {
    // With its sets: on another phone, some may already be logged
    return Promise.all([getJson("/workouts/current"), loadSets()])
      .then(([current]) => setWorkout(current))
      .catch(showError("loadError"))
  }, [getJson, loadSets, showError])

  // True when the screen opened without its data, so it offers to try again
  const [loadFailed, setLoadFailed] = useState(false)

  // This week's workouts, from Sunday. Asked again whenever a workout ends, so its day gets its ring
  const loadWeek = useCallback(() => {
    return getJson(`/workouts?since=${encodeURIComponent(startOfWeek())}`)
      .then(setWeekWorkouts)
      .catch(showError("loadError"))
  }, [getJson, showError])

  // Everything the workout screen needs. All four are asked together, and the screen waits for all of them,
  // so it never shows "no workout" or an empty week just because the answer hasn't arrived yet
  const loadAll = useCallback(() => {
    Promise.all([
      loadSets(),
      getJson("/exercises").then(setExercises),
      getJson("/workouts/current").then(setWorkout),
      getJson(`/workouts?since=${encodeURIComponent(startOfWeek())}`).then(setWeekWorkouts),
    ])
      .then(() => setLoadFailed(false))
      .catch((caught: Error) => {
        setLoadFailed(caught.message !== SESSION_EXPIRED)
        showError("loadError")(caught)
      })
      .finally(() => setLoading(false))
  }, [getJson, loadSets, showError])

  // Whenever someone logs in. The other dependency never changes
  useEffect(() => {
    if (user !== null) loadAll()
  }, [user, loadAll])

  const retryLoad = useCallback(() => {
    setError(null)
    setLoadFailed(false)
    setLoading(true)
    loadAll()
  }, [loadAll])

  // The connection is back. A screen that opened empty fills by itself. After anything else the message changes and
  // doesn't just go away: a set may not have been saved, and whoever had the phone in a pocket has to know
  const cameBack = useCallback(() => {
    if (loadFailed) return retryLoad()
    setError((current) => (current === "noConnection" ? "backOnline" : current))
    setDeleteProblem((current) => current && { ...current, key: "backOnline" })
    loadWeek()
  }, [loadFailed, retryLoad, loadWeek])
  useBackOnline(user !== null && (error === "noConnection" || deleteProblem?.key === "noConnection"), cameBack)

  function startWorkout() {
    setWorkoutBusy(true)
    // The last one may still be waiting for Undo. It has to end before another can start
    finishEnding()
      .then(() => apiFetch("/workouts", { method: "POST" }))
      .then((response) => {
        // 409: one is already running, e.g. started on another phone. Show that one
        if (response.status === 409) {
          loadCurrentWorkout()
          return
        }
        return checkResponse(response).json().then((data: Workout) => {
          setWorkout(data)
          setJustStarted(data.id)
        })
      })
      .then(() => setError(null))
      .catch(showError("startError"))
      .finally(() => setWorkoutBusy(false))
  }

  // Marks how the day feels. Choosing the marked option again clears it back to a normal day
  function markReadiness(choice: Readiness) {
    // A weak day is not a day for a record
    setRecordTry(null)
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
        setError(null)
      })
      .catch(showError("readinessError"))
  }

  // The workout is over for good, so the next one starts from an empty form.
  // Not while it can still be undone: Undo brings back the exercise and the numbers
  function closeWorkout() {
    setWorkout(null)
    clearForm()
    loadWeek()
  }

  // Tells the server the workout is over.
  // atLastSet: true when the answer to "Still training?" was "I'm done", so it ends at its last set and not now
  function sendEnd(ended: Workout, atLastSet: boolean) {
    setWorkoutBusy(true)
    const query = atLastSet ? "?at_last_set=true" : ""
    // After the sets still on their way, or the server would start a new workout for them
    return setsSent()
      .then(() => apiFetch(`/workouts/${ended.id}/end${query}`, { method: "POST" }))
      .then((response) => {
        // 409: it already ended, on another phone or by itself after a long break. That is what was wanted
        if (response.status !== 409) checkResponse(response)
        closeWorkout()
        setError(null)
        // Someone who came back to a forgotten workout doesn't remember how it felt
        if (!atLastSet) setAskEffort(ended.id)
      })
      .catch(showError("endError"))
      .finally(() => {
        setEnding(false)
        setWorkoutBusy(false)
      })
  }

  function endWorkout(atLastSet: boolean) {
    if (runningWorkout === null) {
      return
    }
    // No rest to count once the workout is over
    stopRest()
    // The question about the workout before this one is old by now
    setAskEffort(null)
    if (atLastSet) {
      sendEnd(runningWorkout, true)
      return
    }
    // One tap ends it, so there are a few seconds to take it back
    setEnding(true)
    endTimer.current = setTimeout(() => {
      endTimer.current = null
      sendEnd(runningWorkout, false)
    }, UNDO_MS)
  }

  // Stops the countdown and ends the workout now. Does nothing when no end is waiting
  function finishEnding(): Promise<unknown> {
    if (endTimer.current === null || runningWorkout === null) {
      return Promise.resolve()
    }
    clearTimeout(endTimer.current)
    endTimer.current = null
    return sendEnd(runningWorkout, false)
  }

  function undoEnd() {
    if (endTimer.current !== null) {
      clearTimeout(endTimer.current)
      endTimer.current = null
      setEnding(false)
    }
  }

  // Hebrew when we have it, otherwise the English name from the library
  function displayName(exercise: Exercise) {
    return i18n.language === "he" && exercise.name_he ? exercise.name_he : exercise.name
  }

  function exerciseName(id: number) {
    const found = exercises.find((exercise) => exercise.id === id)
    return found === undefined ? "" : displayName(found)
  }

  // Back to an exercise that was already done in this workout, with the numbers of its last set
  function openLogged(set: WorkoutSet) {
    setExerciseId(String(set.exercise_id))
    setWeight(String(set.weight_kg))
    setReps(String(set.reps))
    setPlace(null)
    showAddButton()
  }

  // Another exercise, chosen freely. The numbers of the one before must not stay: they would be saved with one tap.
  // Its own from today, or empty until LastTime brings the ones from last time. Without reps the add button is locked
  function startExercise(id: number) {
    const today = workoutSets.filter((set) => set.exercise_id === id).at(-1)
    setExerciseId(String(id))
    setWeight(today === undefined ? "" : String(today.weight_kg))
    setReps(today === undefined ? "" : String(today.reps))
  }

  // Kept in a ref, for an answer that arrives after something was typed
  const numbersEmpty = useRef(true)
  useEffect(() => { numbersEmpty.current = weight === "" && reps === "" }, [weight, reps])

  // "More weight" was chosen: the + of the weight is marked until the weight moves
  const [raise, setRaise] = useState<{ exerciseId: string; from: string } | null>(null)

  // Both numbers of one real set, and only into an empty form
  const fillFromLastTime = useCallback((last: WorkoutSet[]) => {
    if (!numbersEmpty.current) return
    setWeight(String(last[0].weight_kg))
    setReps(String(last[0].reps))
  }, [])

  function handlePick(exercise: Exercise) {
    // The same one again keeps what was typed
    if (String(exercise.id) !== exerciseId) startExercise(exercise.id)
    setPlace(null)
    closePicker()
  }

  function closePicker() {
    setPickerOpen(false)
    setJustStarted(null)
    setReadyOpen(false)
    setAlone(false)
  }

  // Saves a ready made program as the user's own, and follows its first day in the running workout
  async function startTemplate(body: ProgramBody) {
    if (workout === null) return
    const json = { headers: { "Content-Type": "application/json" } }
    const program: Program = await (await request("/programs", { ...json, method: "POST", body: JSON.stringify(body) })).json()
    // Saved by now. If following it fails, the workout screen offers its days to choose from
    await request(`/workouts/${workout.id}/plan`, {
      ...json, method: "PUT", body: JSON.stringify({ program_day_id: program.days[0].id, marked_done: [] }),
    })
      .then((response) => response.json())
      .then((updated: Workout) => setWorkout(updated))
      .catch(() => {})
    setPlanVersion((version) => version + 1)
    setTemplate(null)
    closePicker()
  }

  const planDay = workout?.program_day_id ?? null

  // Stable, so the program card can list it as a dependency
  const fillForm = useCallback((item: PlanItem, plannedWeight: number | null, plannedReps: number) => {
    setExerciseId(String(item.exercise_id))
    setWeight(plannedWeight === null ? "" : String(plannedWeight))
    setReps(String(plannedReps))
    setPlace({ ...item, dayId: planDay })
  }, [planDay])

  // Another day, or no plan at all, and the exercise in the form is no longer a place in it
  const plannedPlace = place !== null && planDay !== null && place.dayId === planDay ? place : null
  // The exercise in the form, when it loads an injured area
  const mark = exerciseId === "" ? undefined : injuries.marks.get(Number(exerciseId))
  // What has to be replaced until it heals: the planned exercise, also when another one already stands in for it
  const injured = plannedPlace === null ? mark : injuries.marks.get(plannedPlace.planned.exercise_id)

  // For the exercise lists of a workout
  // The same place, only when another exercise stands in for the planned one
  const swappedPlace = plannedPlace !== null && plannedPlace.swap !== null ? plannedPlace : null

  // What the form shows right now, for an answer that arrives after it moved on
  const shownExercise = useRef(exerciseId)
  useEffect(() => { shownExercise.current = exerciseId }, [exerciseId])

  // Shows another exercise in the form, with the weight that was lifted in it last. The planned reps stay
  function showInForm(id: number, plannedWeight: number | null) {
    const lifted = workoutSets.filter((set) => set.exercise_id === id).at(-1)?.weight_kg ?? plannedWeight
    setExerciseId(String(id))
    setWeight(lifted === null ? "" : String(lifted))
    if (lifted !== null) return
    getJson(`/sets/last?exercise_id=${id}`)
      .then((last: WorkoutSet[]) => {
        const found = last.find((set) => !hiddenIds.includes(set.id))?.weight_kg
        // Only into an empty field, so a weight typed while waiting stays
        if (found !== undefined && shownExercise.current === String(id)) setWeight((typed) => (typed === "" ? String(found) : typed))
      })
      // A hint only: without it the field waits for a number
      .catch(() => {})
  }

  // Saves a swap, or takes one back (to: null), and reads the plan again. item is the place in the plan, null for an
  // exercise that was chosen freely. When it fails the form returns to what it was
  function sendSwap(path: string, item: PlanItem | null, to: Exercise | null, kind: PlanItem["swap"]) {
    const before = { exerciseId, weight, reps, place }
    setSwapping(null)
    // From the list of the day it can also be a place that isn't in the form, and then the form stays
    if (item?.position === plannedPlace?.position) {
      // Not from a plan, so there are no planned reps to keep
      if (to !== null && item === null) startExercise(to.id)
      else if (to !== null) showInForm(to.id, null)
      else if (item !== null) showInForm(item.planned.exercise_id, item.planned.weight_kg)
      setPlace((current) => current && { ...current, swap: kind })
    }
    request(path, to === null ? { method: "DELETE" } : {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exercise_id: to.id }),
    })
      .then(() => {
        setError(null)
        setPlanVersion((version) => version + 1)
      })
      .catch((caught: Error) => {
        setExerciseId(before.exerciseId)
        setWeight(before.weight)
        setReps(before.reps)
        setPlace(before.place)
        showError("swapError")(caught)
      })
  }

  // In every plan, until the injury heals
  const injurySwapPath = (id: number) => `/exercises/${id}/swap`
  // In this workout only
  const todaySwapPath = (item: PlanItem) => `/workouts/${workout?.id}/swaps/${item.position}`

  function undoSwap(item: PlanItem) {
    sendSwap(item.swap === "injury" ? injurySwapPath(item.planned.exercise_id) : todaySwapPath(item), item, null, null)
  }

  function swapToday(item: PlanItem, to: Exercise) {
    // Choosing what the plan asks for is the same as going back to it
    if (to.id === item.planned.exercise_id) undoSwap(item)
    else sendSwap(todaySwapPath(item), item, to, "today")
  }

  // From the suggestions or from the whole library, the same choice: until the injury heals
  function swapUntilHealed(blockedId: number, to: Exercise) {
    if (to.id !== blockedId) sendSwap(injurySwapPath(blockedId), plannedPlace, to, "injury")
    // Choosing the exercise itself, which is possible when it only needs care, is going back to it
    else if (swappedPlace !== null) undoSwap(swappedPlace)
    else setSwapping(null)
  }

  const swapPath = plannedPlace === null || workout === null ? null : `/workouts/${workout.id}/swaps/${plannedPlace.position}/options`
  const loadSwapOptions = useCallback((): Promise<number[]> => getJson(swapPath!), [getJson, swapPath])

  const addButton = useRef<HTMLButtonElement>(null)

  // Brings the add button into view, only if it is off screen
  const showAddButton = useCallback(() => {
    // Waits a frame: the list that was tapped closes first, and that moves the button
    requestAnimationFrame(() => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      addButton.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" })
    })
  }, [])

  function handleLogin(loggedInUser: User) {
    // Shows "loading" until the new user's sets arrive
    setLoading(true)
    setUser(loggedInUser)
    setError(null)
    // The ?auth=... came from the landing page and means nothing once logged in.
    // Someone who came from a coach's link stays there, because the address holds the code
    if (joinCode === undefined) {
      navigate("/", { replace: true })
    }
  }

  // A new account goes on to the optional profile. Not from a coach's link: there the link comes first
  function handleSignUp(newUser: User) {
    handleLogin(newUser)
    if (joinCode === undefined) {
      navigate("/profile/setup", { replace: true })
    }
  }

  // Stops the Undo countdown without deleting anything
  function cancelDeleteTimer() {
    if (deleteTimer.current !== null) {
      clearTimeout(deleteTimer.current)
      deleteTimer.current = null
    }
  }

  function handleLogout() {
    // A delete still waiting for Undo is done now, while the login cookie still works
    const waiting = pendingDelete
    cancelDeleteTimer()
    const finishDelete: Promise<unknown> =
      waiting === null ? Promise.resolve() : apiFetch(`/sets/${waiting.id}`, { method: "DELETE" }).then(
        // Either way the Undo message goes: a deleted set can't come back, and one that stayed shows again
        (response) => {
          setPendingDelete(null)
          if (response.ok || response.status === 404) {
            setSets((current) => current.filter((set) => set.id !== waiting.id))
            setDeletedIds((ids) => [...ids, waiting.id])
            setSetsVersion((count) => count + 1)
          }
        },
        (caught) => {
          setPendingDelete(null)
          throw caught
        })
    finishDelete
      .then(setsSent)
      .then(finishEnding)
      .then(() => apiFetch("/logout", { method: "POST" }))
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        // The next person on this browser starts at the landing page
        writeStored(KNOWN_KEY, null)
        // Logged out on purpose: back to the landing page
        setAuthMode(null)
        resetToLoggedOut(null)
      })
      // Without an answer the login is still alive. Looking logged out would be dangerous on a shared computer
      .catch(() => setError("logoutError"))
  }

  // The login form stays open and says the account is gone
  function handleAccountDeleted() {
    writeStored(KNOWN_KEY, null)
    navigate("/", { replace: true })
    resetToLoggedOut("accountDeleted")
  }

  // The exercise in the form
  const chosen = exercises.find((exercise) => String(exercise.id) === exerciseId)
  // Asked when a workout starts, so they are ready before the picker opens
  const recentExercises = useRecentExercises(request, workout === null ? null : String(workout.id))

  // What is still missing before the set can be added, as a translation key
  const addHint = missingInSet(weight, reps, chosen)
  const canAdd = exerciseId !== "" && addHint === null

  // With another weight it is an ordinary set again
  const tryingRecord = recordTry !== null && recordTry.exerciseId === exerciseId && recordTry.weightKg === Number(weight)

  function handleAdd() {
    if (!canAdd || workout === null) {
      return
    }
    const newSet = {
      exercise_id: Number(exerciseId),
      weight_kg: Number(weight),
      reps: Number(reps),
      // Only when it is one: a server from before it refuses a field it doesn't know
      ...(tryingRecord && { record_try: true as const }),
    }
    const temporaryId = queueSet(workout.id, newSet, {
      check: checkResponse,
      onSaved: (createdSet, temporaryId) => {
        // SQLite gives the number of a deleted last set again, and the new set must not be hidden
        setDeletedIds((ids) => ids.filter((id) => id !== createdSet.id))
        // Update from the current list, not from `sets`, which may be an old snapshot.
        // The guess is swapped for the saved set, which has the real id and record flag
        // In place, so the rows don't jump. Added at the end if the list was read again meanwhile
        setSets((current) => {
          const others = current.filter((set) => set.id !== createdSet.id)
          return others.some((set) => set.id === temporaryId)
            ? others.map((set) => (set.id === temporaryId ? createdSet : set))
            : [...others, createdSet]
        })
        // The workout ended by itself, and the server started another for this set, so fetch it to show its timer
        if (createdSet.workout_id !== workout.id) {
          loadCurrentWorkout()
        }
        // Everything stays as it was: the next set is usually the same exercise and weight
        setError(null)
        // A new record or a goal that was reached gets a short notice of its own
        if (createdSet.is_record || createdSet.goal_reached || createdSet.rep_record) {
          setNewRecord(createdSet)
        }
      },
      onFailed: (error, temporaryIds) => {
        // Not saved: the guesses go away, and so does the rest they started
        setSets((current) => current.filter((set) => !temporaryIds.includes(set.id)))
        stopRest()
        showError("addError")(error)
      },
    })
    if (temporaryId === null) {
      return
    }
    // Optimistic: the set shows and the rest timer starts at once, before the server answers.
    // The server still decides everything else (the record flag, the real id)
    const guess: WorkoutSet = {
      ...newSet,
      id: temporaryId,
      workout_id: workout.id,
      created_at: new Date().toISOString(),
      is_record: false,
      warmup: false,
    }
    setSets((current) => [...current, guess])
    setRecordTry(null)
    startRest()
  }

  function handleDelete(deleted: WorkoutSet) {
    setDeletedIds((ids) => [...ids, deleted.id])
    setDeleteProblem(null)
    const gone = () => {
      setSets((current) => current.filter((set) => set.id !== deleted.id))
      setSetsVersion((count) => count + 1)
      setError(null)
      // An old workout can lose its only set, and then its day loses the ring in the week
      loadWeek()
      // Only the records on the screen. The set is deleted even if reading them fails
      loadSets().catch(showError("loadError"))
    }
    request(`/sets/${deleted.id}`, { method: "DELETE" })
      .then(gone)
      .catch(async (caught: Error) => {
        // The answer can be lost after the server already deleted, so ask before saying it failed.
        // 404 is the same news: it was deleted by an earlier try
        const stillThere = caught.message !== "404" && await getJson(`/sets?exercise_id=${deleted.exercise_id}`)
          .then((left: WorkoutSet[]) => left.some((set) => set.id === deleted.id))
          // No answer to this either: better to show a set that may be gone than to hide one that is saved
          .catch(() => true)
        if (!stillThere) return gone()
        // It is still there, so it comes back to the screen
        setDeletedIds((ids) => ids.filter((id) => id !== deleted.id))
        if (caught.message !== SESSION_EXPIRED) setDeleteProblem({ key: problemKey(caught, "deleteError"), path: shownPath.current })
      })
  }

  // A tap on a set that is already saved says it was only a warm-up, and another tap takes it back
  function toggleWarmup(set: WorkoutSet) {
    const mark = (warmup: boolean) =>
      setSets((current) => current.map((one) => (one.id === set.id ? { ...one, warmup } : one)))
    // Shown at once, and put back if saving failed
    mark(!set.warmup)
    request(`/sets/${set.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ warmup: !set.warmup }),
    })
      .then(() => {
        // The mark is saved even if reading the records fails
        loadSets().catch(showError("loadError"))
      })
      .catch((caught: Error) => {
        mark(set.warmup)
        showError("warmupError")(caught)
      })
  }

  // Corrects a saved set. The window that asked shows a failure, and stays open for another try
  function saveEdit(set: WorkoutSet, weightKg: number, reps: number) {
    return request(`/sets/${set.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weight_kg: weightKg, reps }),
    })
      .then((response) => response.json())
      .then((saved: WorkoutSet) => {
        setSets((current) => current.map((one) => (one.id === saved.id ? saved : one)))
        setSetsVersion((count) => count + 1)
        // The records can move to other sets. The numbers are saved even if reading them fails
        loadSets().catch(showError("loadError"))
      })
  }

  function startDelete(set: WorkoutSet) {
    // Only one delete waits at a time, so a new delete finishes the previous one right away
    if (deleteTimer.current !== null && pendingDelete !== null) {
      cancelDeleteTimer()
      handleDelete(pendingDelete)
    }
    setPendingDelete(set)
    // Wait before deleting for real, so there is time to undo.
    // The id is saved so handleUndo can cancel the timer
    deleteTimer.current = setTimeout(() => {
      handleDelete(set)
      setPendingDelete(null)
      deleteTimer.current = null
    }, UNDO_MS)
  }

  // Closing the tab or locking the phone inside the 5 seconds would lose the delete (the timer dies with
  // the page), and the set would come back. keepalive lets the browser finish the request after the page is gone
  useEffect(() => {
    if (pendingDelete === null) {
      return
    }
    const sendDelete = () => {
      apiFetch(`/sets/${pendingDelete.id}`, { method: "DELETE", keepalive: true }).catch(() => {})
    }
    window.addEventListener("pagehide", sendDelete)
    return () => window.removeEventListener("pagehide", sendDelete)
  }, [pendingDelete])

  // The same for a workout that is waiting to end
  useEffect(() => {
    if (!ending || runningWorkout === null) {
      return
    }
    const sendNow = () => {
      if (endTimer.current !== null) {
        apiFetch(`/workouts/${runningWorkout.id}/end`, { method: "POST", keepalive: true }).catch(() => {})
      }
    }
    window.addEventListener("pagehide", sendNow)
    return () => window.removeEventListener("pagehide", sendNow)
  }, [ending, runningWorkout])

  // "Still training": tells the server, which would otherwise end a workout with no new set after 90 minutes.
  // 404: the server already ended it (past 5 hours), so the screen shows it as over too
  function pingWorkout() {
    apiFetch("/workouts/current/ping", { method: "POST" })
      .then((response) => {
        if (response.status === 404) {
          closeWorkout()
          stopRest()
        }
      })
      .catch(() => {})
  }

  function handleUndo() {
    cancelDeleteTimer()
    setPendingDelete(null)
  }

  // Only the running workout's sets. One that is waiting to be deleted is already left out, so the totals
  // change at once. It stays in `sets`, and Undo puts it back in the same place
  const workoutSets = workout === null
    ? []
    : sets.filter((set) => set.workout_id === workout.id && !hiddenIds.includes(set.id))

  // The last thing that happened in the workout: its latest set, or its start if it has none.
  // The same rule the server uses for forgotten workouts
  const lastActivityAt =
    workout === null
      ? 0
      : Math.max(
          new Date(workout.started_at).getTime(),
          ...workoutSets.map((set) => new Date(set.created_at).getTime())
        )

  // What was done in this workout in the exercise that is in the form
  const chosenSets = workoutSets.filter((set) => String(set.exercise_id) === exerciseId)
  // The latest record across all workouts, for the orange tile
  const lastRecord = sets.filter((set) => set.is_record).at(-1) ?? null
  const recordTile = <RecordTile record={lastRecord} name={lastRecord ? exerciseName(lastRecord.exercise_id) : ""} />

  const countedSets = withoutWarmups(workoutSets)
  // Everything lifted in this workout: weight × reps, added up
  const volume = countedSets.reduce((total, set) => total + set.weight_kg * set.reps, 0)

  // A coach lands on their trainees, and their own workouts are one tab away.
  // For a trainee every address but a coach's link is the workout screen
  // Only a coach looks at a trainee. A trainee who types this address gets their own workout screen
  const dayPage = user?.role === "coach" ? matchPath("/trainee/:id/day/:date", pathname) : null
  const traineePage = dayPage ?? (user?.role === "coach" ? matchPath("/trainee/:id", pathname) : null)
  const traineeId = traineePage?.params.id
  const onTrainee = traineeId !== undefined && /^[1-9]\d{0,15}$/.test(traineeId)
  // An address with a day that doesn't exist (2026-02-31, "abc") shows the trainee's list instead
  const dayStart = dayPage === null ? undefined : dayFromKey(dayPage.params.date ?? "")?.getTime()
  const onProfileSetup = user !== null && matchPath("/profile/setup", pathname) !== null
  const onProfile = onProfileSetup || (user !== null && matchPath("/profile", pathname) !== null)
  // /goals: the address from before the screen showed more than goals
  const onProgress = user !== null && (matchPath("/progress", pathname) ?? matchPath("/goals", pathname)) !== null
  const onNutritionTarget = user !== null && matchPath("/nutrition/target", pathname) !== null
  const onNutrition = onNutritionTarget || (user !== null && matchPath("/nutrition", pathname) !== null)
  const onCoachHome = user?.role === "coach" && !onProfile && !onProgress && !onNutrition && pathname !== "/workout" && pathname !== "/programs" && !pathname.startsWith("/history") && !onTrainee && joinCode === undefined
  // Only a trainee has a coach to look at. A coach who types this address lands on their trainees
  const onMyCoach = user?.role === "trainee" && matchPath("/my-coach", pathname) !== null
  // Trainees and coaches both train, so both have their own program
  const onPrograms = user !== null && matchPath("/programs", pathname) !== null
  // Trainees and coaches both train, so both have a history
  const historyDayPage = user !== null ? matchPath("/history/:date", pathname) : null
  if (deleteProblem !== null && deleteProblem.path !== pathname) setDeleteProblem(null)
  useEffect(() => { shownPath.current = pathname }, [pathname])
  const onHistory = historyDayPage !== null || (user !== null && matchPath("/history", pathname) !== null)
  // Like the coach's day screen: a day that doesn't exist shows the list instead
  const historyDayStart = historyDayPage === null ? undefined : dayFromKey(historyDayPage.params.date ?? "")?.getTime()
  const onWorkout = user !== null && !onCoachHome && !onTrainee && !onMyCoach && !onPrograms && !onHistory && !onProfile && !onProgress && !onNutrition && joinCode === undefined

  const plan = usePlan(request, workout, workoutSets, onWorkout, planVersion)
  // Sets done out of the sets planned, for the exercise in the form
  const planned = plannedPlace && plan.items[plannedPlace.position]
  // Every set on the screen has reached the server, so it can answer about the next one
  const setsSaved = workoutSets.every((set) => set.id > 0)
  // Nothing to choose from first, so the start button leads straight to the exercises.
  // Waits for the programs (undefined until then) and for what was done last. null programs: they failed to load,
  // and logging works without them
  const pickFirst = onWorkout && workout !== null && workout.id === justStarted && exerciseId === ""
    && plan.programs !== undefined && !plan.programs?.length && recentExercises !== null
  const noProgram = plan.programs?.length === 0
  // Only someone who has neither a program nor an exercise done before
  const askHow = pickFirst && noProgram && recentExercises.length === 0 && !alone

  const withBottomNav = onWorkout || onHistory || onPrograms || onProgress || onNutrition || onMyCoach || (onProfile && !onProfileSetup)
  // The last button of the bottom menu. Screens without that menu have it at the top
  const accountMenu = user !== null && (
    <AccountMenu email={user.email} role={user.role} inBottomNav={withBottomNav} onLogout={handleLogout}
      onRestSignal={() => setChoosingSignal(true)}
      onChangePassword={() => setChangingPassword(true)}
      onDeleteAccount={() => setDeletingAccount(true)} />
  )

  return (
    // The login and sign-up screen has the landing page's look, the rest keeps the app's
    <main className={user === null && authMode !== null ? "auth-page" : undefined}>
      <header className="header">
        <h1>
          {/* A logged in user: the logo leads to the first screen, like on most sites */}
          {user ? (
            <Link className="logo-link" to="/" onClick={askBeforeLeaving("/")}><Logo /></Link>
          ) : (
            <Logo />
          )}
        </h1>
        {user?.role === "coach" && (
          <nav className="coach-tabs" aria-label={t("coachTabs")}>
            <NavLink to="/" end onClick={askBeforeLeaving("/")}>{t("myTrainees")}</NavLink>
            <NavLink to="/workout" onClick={askBeforeLeaving("/workout")}>{t("myWorkouts")}</NavLink>
          </nav>
        )}
        <div className="header-actions">
          {user ? !withBottomNav && accountMenu : (
            <button className="language-button" onClick={() => i18n.changeLanguage(nextLanguage)}>
              {nextLanguage === "he" ? "עברית" : "English"}
            </button>
          )}
        </div>
      </header>
      {user && deletingAccount && (
        <Suspense fallback={null}>
          <DeleteAccountDialog
            email={user.email}
            role={user.role}
            onDeleted={handleAccountDeleted}
            onSessionExpired={() => resetToLoggedOut(SESSION_EXPIRED)}
            onClose={() => setDeletingAccount(false)}
          />
        </Suspense>
      )}
      {user && choosingSignal && (
        <Suspense fallback={null}>
          <RestSignalDialog onClose={() => setChoosingSignal(false)} />
        </Suspense>
      )}
      {user && changingPassword && (
        <Suspense fallback={null}>
          <ChangePasswordDialog
            email={user.email}
            onSessionExpired={() => resetToLoggedOut(SESSION_EXPIRED)}
            onClose={() => setChangingPassword(false)}
          />
        </Suspense>
      )}
      {serverDown && user === null && (
        <section className="server-down" role="alert">
          <p className="error">{t("serverDown")}</p>
          <button className="primary-button" onClick={retryLogin}>{t("retry")}</button>
        </section>
      )}
      {/* A deleted account and a connection that came back are news, not failures, so they aren't red */}
      {error && (user === null || onWorkout || error === "logoutError") && (
        <p className={error === "accountDeleted" || error === "backOnline" ? "notice" : "error"} role="status">{t(error)}</p>
      )}
      {deleteProblem?.path === pathname && <p className={deleteProblem.key === "backOnline" ? "notice" : "error"} role="alert">{t(deleteProblem.key)}</p>}
      {loadFailed && onWorkout && !loading && (
        <button className="primary-button" onClick={retryLoad}>{t("retry")}</button>
      )}
      {/* On a browser nobody logged in from, the form shows at once and can be filled while the server wakes up */}
      {checkingLogin && (knownHere || (installed && authMode === null)) && <p className="status">{t("loading")}</p>}
      {(!checkingLogin || !knownHere) && user === null && authMode !== null && (
        <section className="auth">
          {joinCode !== undefined && <p className="auth-invite">{t("joinInvite")}</p>}
          {/* Both forms report the same way, so App doesn't care which one was used */}
          {showSignUp ? <SignUpForm onLogin={handleSignUp} /> : <LoginForm onLogin={handleLogin} />}
          <button className="switch-form" onClick={() => setShowSignUp(!showSignUp)}>
            {showSignUp ? t("toLogin") : t("toSignUp")}
          </button>
          <a className="switch-form" href={landingPage}>{t("backToHome")}</a>
        </section>
      )}
      {onCoachHome && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          <CoachHome code={user.coach_code} request={request} onUserChange={setUser} />
        </Suspense>
      )}
      {onTrainee && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          {dayStart === undefined
            ? <TraineeScreen traineeId={Number(traineeId)} exercises={exercises} nameOf={displayName} request={request} />
            : <DayView key={dayStart} path={`/trainees/${traineeId}/workouts`} backTo={`/trainee/${traineeId}`}
                notFoundMessage={t("traineeNotLinked")} dayStart={dayStart} exercises={exercises} nameOf={displayName} request={request}
                onNote={(text, clientId, workoutId, exerciseId) => request(`/trainees/${traineeId}/notes`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ text, workout_id: workoutId, exercise_id: exerciseId, client_id: clientId }),
                })} />}
        </Suspense>
      )}
      {user && joinCode !== undefined && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          <JoinCoach code={joinCode} request={request} />
        </Suspense>
      )}
      {onProfile && user && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          {/* The key starts a fresh form when moving between the two addresses */}
          <ProfileForm key={pathname} request={request} backTo={user.role === "coach" ? "/workout" : "/"}
            onDone={onProfileSetup ? () => navigate("/", { replace: true }) : undefined} />
        </Suspense>
      )}
      {onProgress && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          <Progress request={request} exercises={exercises} nameOf={displayName} version={setsVersion} />
        </Suspense>
      )}
      {onNutrition && user && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          {onNutritionTarget
            ? <NutritionTarget request={request} />
            : <FoodDay request={request} log={foodLog} />}
        </Suspense>
      )}
      {onMyCoach && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          <MyCoach request={request} />
        </Suspense>
      )}
      {onPrograms && user && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          <Programs request={request} exercises={exercises} nameOf={displayName}
            hasCoachNotes={user.role === "trainee"} injuries={libraryInjuries} />
        </Suspense>
      )}
      {onHistory && (
        <Suspense fallback={<p className="status">{t("loading")}</p>}>
          {historyDayStart === undefined
            ? <History request={request} version={setsVersion} />
            : <DayView key={historyDayStart} path="/workouts/history" backTo={state?.backTo ?? "/history"}
                notFoundMessage={t("workoutLoadError")} dayStart={historyDayStart} exercises={exercises} nameOf={displayName} request={request}
                onDelete={startDelete} onEdit={setEditing} version={setsVersion}
                hiddenIds={hiddenIds} />}
        </Suspense>
      )}
      {onWorkout && loading && <p className="status">{t("loading")}</p>}
      {onWorkout && !loading && (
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
            {!workout && <WeekSummary workouts={weekWorkouts} />}
            {!workout && recordTile}
          </div>
          <div className="workout-main">
            {/* Shown after each set until it's closed or the next set is added */}
            {restEndsAt !== null && <RestTimer endsAt={restEndsAt} onAdjust={adjustRest} onClose={stopRest} />}
            {/* Only during a workout, so the first screen is one button and not a form */}
            {workout && (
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
                  <LoggedSets key={`sets-${exerciseId}`} sets={chosenSets} onEdit={setEditing} onDelete={startDelete} onWarmup={toggleWarmup} />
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
                    <button ref={addButton} className="primary-button" onClick={handleAdd} disabled={!canAdd}>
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
            )}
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
            {/* The same summary at the bottom on a phone, so it doesn't push the form down. CSS shows one of the two */}
            {!workout && (
              <div className="week-summary-bottom">
                <WeekSummary workouts={weekWorkouts} />
                {recordTile}
              </div>
            )}
          </div>
        </div>
      )}
      {withBottomNav && <BottomNav workoutPath={user?.role === "coach" ? "/workout" : "/"}>{accountMenu}</BottomNav>}
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{t("deletedMessage", { exercise: exerciseName(pendingDelete.exercise_id) })}</span>
          {/* The delete button just left the screen, so the keyboard and a screen reader move here. The key moves
              them again on the next delete */}
          <button key={pendingDelete.id} autoFocus className="undo-button" onClick={handleUndo}
            onKeyDown={(event) => { if (event.repeat) event.preventDefault() }}>{t("undo")}</button>
        </div>
      )}
      {ending && pendingDelete === null && (
        <div className="toast">
          <span role="status">{t("workoutEnded")}</span>
          <button className="undo-button" onClick={undoEnd}>{t("undo")}</button>
        </div>
      )}
      {newRecord && <RecordToast key={newRecord.id} record={newRecord} exercise={exerciseName(newRecord.exercise_id)} news={newRecord.goal_reached ? "goalReached" : newRecord.is_record ? "newRecord" : "newRepRecord"} onClose={closeRecordToast} />}
      {workout !== null && (
        <StillTrainingCheck lastActivityAt={lastActivityAt} onFinish={() => endWorkout(true)} onContinue={pingWorkout} />
      )}
      {editing !== null && (
        <Suspense fallback={null}>
          <EditSetDialog set={editing} exercise={exercises.find((exercise) => exercise.id === editing.exercise_id)}
            name={exerciseName(editing.exercise_id)} onClose={() => setEditing(null)}
            onSave={(weightKg, reps) => saveEdit(editing, weightKg, reps)} />
        </Suspense>
      )}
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
    </main>
  )
}

export default App
