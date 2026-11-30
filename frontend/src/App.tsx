import { useEffect, useState } from 'react'

type WorkoutSet = {
  id: number
  exercise: string
  weight_kg: number
  reps: number
}

function App() {
  const [sets, setSets] = useState<WorkoutSet[]>([])
  const [error, setError] = useState<string | null>(null)
  const [exercise, setExercise] = useState("")
  // Number inputs are kept as text: an empty box ("") must stay different from 0
  const [weight, setWeight] = useState("")
  const [reps, setReps] = useState("")

  // Load the sets once, when the screen first appears.
  // The empty [] means "don't run again on re-render", which avoids an endless request loop
  useEffect(() => {
    fetch("http://localhost:8000/sets")
      .then((response) => response.json())
      .then((data) => setSets(data))
      .catch(() => setError("Could not load sets. Is the server running?"))
  }, [])

  function handleAdd() {
    const newSet = {
      exercise: exercise,
      weight_kg: Number(weight),
      reps: Number(reps),
    }
    fetch("http://localhost:8000/sets", {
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
        // A new array (not changing the old one), so React notices and re-renders
        setSets([...sets, createdSet])
        setExercise("")
        setWeight("")
        setReps("")
        setError(null)
      })
      .catch(() => setError("Could not add the set. Check the values."))
  }

  return (
    <div>
      <h1>SmartLift</h1>
      <p>My workout sets</p>
      {error && <p>{error}</p>}
      <input
        value={exercise}
        onChange={(event) => setExercise(event.target.value)}
        placeholder="Exercise"
      />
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
      <button onClick={handleAdd}>Add</button>
      {/* TODO: temporary, shows the input state live. Remove when the form is done */}
      <p>You typed: {exercise}, {weight} kg, {reps} reps</p>
      <ul>
        {sets.map((set) => (
          <li key={set.id}>
            {set.exercise}: {set.weight_kg} kg, {set.reps} reps
          </li>
        ))}
      </ul>
    </div>
  )
}

export default App