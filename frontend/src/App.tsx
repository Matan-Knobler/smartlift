import { useEffect, useState } from 'react'
type WorkoutSet = {
  id: number
  exercise: string
  weight_kg: number
  reps: number
}

const mockSets: WorkoutSet[] = [
  { id: 1, exercise: "Bench Press", weight_kg: 100, reps: 10 },
  { id: 2, exercise: "Squat", weight_kg: 150, reps: 8 },
  { id: 3, exercise: "Deadlift", weight_kg: 200, reps: 5 },
  { id: 4, exercise: "Overhead Press", weight_kg: 60, reps: 12 },
]

function App() {
  const [sets, setSets] = useState<WorkoutSet[]>(mockSets)

    useEffect(() => {
    fetch("http://localhost:8000/sets")
      .then((response) => response.json())
      .then((data) => setSets(data))
  }, [])

  return (
    <div>
      <h1>SmartLift</h1>
      <p>My workout sets</p>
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