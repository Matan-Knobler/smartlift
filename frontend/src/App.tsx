import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

type WorkoutSet = {
  id: number
  exercise: string
  weight_kg: number
  reps: number
}

// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

function App() {
  const { t, i18n } = useTranslation()
  const [sets, setSets] = useState<WorkoutSet[]>([])
  const [loading, setLoading] = useState(true)
  // A translation key, not the text itself, so the message follows a language switch
  const [error, setError] = useState<string | null>(null)
  // The set waiting to be deleted. Kept for a few seconds so the delete can be undone
  const [pendingDelete, setPendingDelete] = useState<WorkoutSet | null>(null)
  // A ref, not state: the timer id is never shown, so changing it shouldn't redraw the screen
  const deleteTimer = useRef<number | null>(null)
  const [exercise, setExercise] = useState("")
  // Number inputs are kept as text: an empty box ("") must stay different from 0
  const [weight, setWeight] = useState("")
  const [reps, setReps] = useState("")

  const nextLanguage = i18n.language === "he" ? "en" : "he"

  // Load the sets once, when the screen first appears.
  // The empty [] means "don't run again on re-render", which avoids an endless request loop
  useEffect(() => {
    fetch(`${API_URL}/sets`)
      .then((response) => response.json())
      .then((data) => setSets(data))
      .catch(() => setError("loadError"))
      .finally(() => setLoading(false))
  }, [])

  function handleAdd() {
    const newSet = {
      exercise: exercise,
      weight_kg: Number(weight),
      reps: Number(reps),
    }
    fetch(`${API_URL}/sets`, {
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
        setExercise("")
        setWeight("")
        setReps("")
        setError(null)
      })
      .catch(() => setError("addError"))
  }

  function handleDelete(id: number) {
    fetch(`${API_URL}/sets/${id}`, { method: "DELETE" })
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

  return (
    <main>
      <header className="header">
        <h1>SmartLift</h1>
        {/* Each language is named in itself, so people who can't read the current one still find it */}
        <button className="language-button" onClick={() => i18n.changeLanguage(nextLanguage)}>
          {nextLanguage === "he" ? "עברית" : "English"}
        </button>
      </header>
      <p className="subtitle">{t("subtitle")}</p>
      {error && <p className="error">{t(error)}</p>}
      <div className="add-form">
        <input
          value={exercise}
          onChange={(event) => setExercise(event.target.value)}
          placeholder={t("exercisePlaceholder")}
        />
        <div className="add-form-row">
          <input
            type="number"
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            placeholder={t("weightPlaceholder")}
          />
          <input
            type="number"
            value={reps}
            onChange={(event) => setReps(event.target.value)}
            placeholder={t("repsPlaceholder")}
          />
        </div>
        <button className="primary-button" onClick={handleAdd}>{t("addButton")}</button>
      </div>
      {loading && <p className="status">{t("loading")}</p>}
      {!loading && !error && sets.length === 0 && (
        <p className="status">{t("empty")}</p>
      )}
      <ul className="set-list">
        {/* Hide the pending set without removing it, so Undo puts it back in the same place */}
        {sets
          .filter((set) => set.id !== pendingDelete?.id)
          .map((set) => (
            <li key={set.id} className="set-card">
              <div>
                <div className="set-exercise">{set.exercise}</div>
                <div className="set-details">
                  {t("setDetails", { weight: set.weight_kg, count: set.reps })}
                </div>
              </div>
              <button className="delete-button" onClick={() => startDelete(set)}>
                {t("deleteButton")}
              </button>
            </li>
          ))}
      </ul>
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{t("deletedMessage", { exercise: pendingDelete.exercise })}</span>
          <button className="undo-button" onClick={handleUndo}>{t("undo")}</button>
        </div>
      )}
    </main>
  )
}

export default App