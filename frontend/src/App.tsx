import { useEffect, useRef, useState } from 'react'

type WorkoutSet = {
  id: number
  exercise: string
  weight_kg: number
  reps: number
}

// Comes from frontend/.env, so the same code works locally and when deployed
const API_URL = import.meta.env.VITE_API_URL

function App() {
  const [sets, setSets] = useState<WorkoutSet[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // The set waiting to be deleted. Kept for a few seconds so the delete can be undone
  const [pendingDelete, setPendingDelete] = useState<WorkoutSet | null>(null)
  // A ref, not state: the timer id is never shown, so changing it shouldn't redraw the screen
  const deleteTimer = useRef<number | null>(null)
  const [exercise, setExercise] = useState("")
  // Number inputs are kept as text: an empty box ("") must stay different from 0
  const [weight, setWeight] = useState("")
  const [reps, setReps] = useState("")

  // Load the sets once, when the screen first appears.
  // The empty [] means "don't run again on re-render", which avoids an endless request loop
  useEffect(() => {
    fetch(`${API_URL}/sets`)
      .then((response) => response.json())
      .then((data) => setSets(data))
      .catch(() => setError("Could not load sets. Is the server running?"))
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
      .catch(() => setError("Could not add the set. Check the values."))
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
      .catch(() => setError("Could not delete the set."))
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
      <h1>SmartLift</h1>
      <p className="subtitle">My workout sets</p>
      {error && <p className="error">{error}</p>}
      <div className="add-form">
        <input
          value={exercise}
          onChange={(event) => setExercise(event.target.value)}
          placeholder="Exercise"
        />
        <div className="add-form-row">
          <input
            type="number"
            value={weight}
            onChange={(event) => setWeight(event.target.value)}
            placeholder="Weight (kg)"
          />
          <input
            type="number"
            value={reps}
            onChange={(event) => setReps(event.target.value)}
            placeholder="Reps"
          />
        </div>
        <button className="primary-button" onClick={handleAdd}>Add set</button>
      </div>
      {loading && <p className="status">Loading...</p>}
      {!loading && !error && sets.length === 0 && (
        <p className="status">No sets yet. Add your first one.</p>
      )}
      <ul className="set-list">
        {/* Hide the pending set without removing it, so Undo puts it back in the same place */}
        {sets
          .filter((set) => set.id !== pendingDelete?.id)
          .map((set) => (
            <li key={set.id} className="set-card">
              <div>
                <div className="set-exercise">{set.exercise}</div>
                <div className="set-details">{set.weight_kg} kg × {set.reps} reps</div>
              </div>
              <button className="delete-button" onClick={() => startDelete(set)}>Delete</button>
            </li>
          ))}
      </ul>
      {/* Shown only while a delete is waiting, so it can still be undone */}
      {pendingDelete && (
        <div className="toast">
          <span>{pendingDelete.exercise} deleted</span>
          <button className="undo-button" onClick={handleUndo}>Undo</button>
        </div>
      )}
    </main>
  )
}

export default App